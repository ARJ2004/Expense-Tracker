import type { CapturedTxn, IngestBatchResult } from '@et/api-client';
import { api, ApiError, toApiError } from '../../lib';
import { listBankMail, readMail, TokenRefused } from './gmail';
import { forgetToken, gmailToken, ReconnectNeeded } from './google';
import { mailSyncStillAllowed, useEmailCapture } from './store';
import { syncMail, type MailSyncResult } from './sync';

/** A sync with more new mails than this shows progress (the first 90 days, a long gap). */
const PROGRESS_FROM = 30;
const NOTHING: MailSyncResult = { read: 0, found: 0, created: 0, merged: 0, skipped: 0, rejected: 0 };

let serverTakesEmail = false;

/**
 * An API from before email capture would count every row as rejected, and the sync would then pass
 * over those mails for good. So the first send checks that the API lists email as a source.
 */
async function requireEmailSupport(found: number): Promise<void> {
  if (serverTakesEmail) return;
  const { data, error } = await api.GET('/v1/ingest/sources');
  if (!data) throw toApiError(error);
  serverTakesEmail = data.items.some((s) => s.kind === 'email');
  if (!serverTakesEmail) {
    // Debug builds say what was read, so Gmail and the reader can be tried on a phone before the API is deployed.
    const read = __DEV__ ? ` Gmail works: ${found} payment${found === 1 ? '' : 's'} read so far.` : '';
    throw new ApiError('EMAIL_NOT_SUPPORTED', `Altus's server needs an update before it can add bank emails. Nothing is lost: they will be read after it.${read}`);
  }
}

async function sendBatch(items: CapturedTxn[]): Promise<IngestBatchResult> {
  await requireEmailSupport(items.length);
  const { data, error } = await api.POST('/v1/ingest/batch', { body: { items } });
  if (!data) throw toApiError(error);
  return data;
}

let running: Promise<MailSyncResult> | null = null;

/** Reads new bank mail and sends its payments. One sync at a time: everyone shares the run in progress. */
export function runEmailSync(): Promise<MailSyncResult> {
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

/** A run that starts now, after any in progress: that one may have listed the mailbox before the new mail came. */
export async function runFreshEmailSync(): Promise<MailSyncResult> {
  if (running) await running.catch(() => undefined);
  return runEmailSync();
}

async function run(): Promise<MailSyncResult> {
  const { address, generation } = useEmailCapture.getState();
  if (!address) return NOTHING;
  const store = useEmailCapture.getState();
  const active = () => mailSyncStillAllowed(generation);

  let token = await tokenFor(address, active);
  let renewal: Promise<void> | null = null;
  const renew = async (refused: string) => {
    await forgetToken(refused);
    token = await tokenFor(address, active);
  };
  /** One new token per run: an hour-old one is refused once, a second refusal means the access is gone. */
  const withToken = async <T>(call: (token: string) => Promise<T>): Promise<T> => {
    const used = token;
    try {
      return await call(used);
    } catch (e) {
      if (!(e instanceof TokenRefused)) throw e;
      // Several mails are read at once: the first to be refused renews it for all of them.
      renewal ??= renew(used);
      await renewal;
      try {
        return await call(token);
      } catch (again) {
        throw again instanceof TokenRefused ? reconnect(active) : again;
      }
    }
  };

  try {
    const result = await syncMail({
      active,
      list: (sinceMs) => withToken((t) => listBankMail(t, sinceMs)),
      read: (id) => withToken((t) => readMail(t, id)),
      send: sendBatch,
      watermark: () => useEmailCapture.getState().watermarkMs,
      recentIds: () => useEmailCapture.getState().recentIds,
      setHandled: store.setHandled,
      onProgress: (read, total) => store.setProgress(total >= PROGRESS_FROM ? { read, total } : null),
    });
    if (active()) {
      store.setLastSync(Date.now());
      if (useEmailCapture.getState().needsReconnect) store.setNeedsReconnect(false);
    }
    return result;
  } finally {
    store.setProgress(null);
  }
}

async function tokenFor(address: string, active: () => boolean): Promise<string> {
  try {
    return await gmailToken(address);
  } catch (e) {
    throw e instanceof ReconnectNeeded ? reconnect(active) : e;
  }
}

/** Marks the mailbox as needing the person, so Data sources and Settings can say so. */
function reconnect(active: () => boolean): ApiError {
  if (active()) useEmailCapture.getState().setNeedsReconnect(true);
  return new ReconnectNeeded();
}
