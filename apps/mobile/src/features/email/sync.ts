import type { CapturedTxn, IngestBatchResult } from '@et/api-client';
import { emailMessageKey, parseBankEmail } from '@et/parsers';
import { capturedFrom, FIRST_SYNC_DAYS, sendable, sendChunk } from '../sms/sync';
import type { GmailMessage } from './gmail';

/** Mails handled, and then remembered as handled, at a time. */
export const MAIL_PAGE = 30;
/** Mails downloaded at once. */
const PARALLEL = 6;
/**
 * Each sync lists from a little before where the last one ended, because mails can share a second and
 * Gmail's list isn't strictly in order. Those already handled are skipped by id.
 */
export const OVERLAP_MS = 10 * 60_000;

export interface MailSyncDeps {
  /** Ids of bank mail since then, oldest first. */
  list(sinceMs: number): Promise<string[]>;
  /** One mail, or null if it has gone. */
  read(id: string): Promise<GmailMessage | null>;
  send(items: CapturedTxn[]): Promise<IngestBatchResult>;
  watermark(): number | null;
  recentIds(): readonly string[];
  /** These mails are done: the newest arrived at `watermarkMs`. */
  setHandled(watermarkMs: number, ids: readonly string[]): void;
  /** False once the sync must stop (turned off, another user signed in); checked before each read and send. */
  active(): boolean;
  onProgress?(read: number, total: number): void;
  now?: () => number;
}

export interface MailSyncResult extends IngestBatchResult {
  /** Bank mails read. */
  read: number;
  /** Of those, payments found (the rest were statements, offers, codes). */
  found: number;
}

/** One bank mail as the API receives it: parsed fields and a fingerprint, never the subject or the text. */
export function toCapturedEmail(mail: GmailMessage): CapturedTxn | null {
  const txn = parseBankEmail(mail);
  return txn ? capturedFrom('email', emailMessageKey(mail.messageId), txn) : null;
}

async function readAll(deps: MailSyncDeps, ids: readonly string[]): Promise<GmailMessage[]> {
  const mails: GmailMessage[] = [];
  for (let i = 0; i < ids.length; i += PARALLEL) {
    const batch = await Promise.all(ids.slice(i, i + PARALLEL).map((id) => deps.read(id)));
    mails.push(...batch.filter((m): m is GmailMessage => m !== null));
  }
  return mails;
}

/**
 * Reads new bank mail oldest first, parses it on the phone and sends the payments. A page of mails is
 * marked handled only once the API has its payments, so a failure part-way resumes at that page, and
 * the API's messageKey check makes any re-sent row a no-op.
 */
export async function syncMail(deps: MailSyncDeps): Promise<MailSyncResult> {
  const now = deps.now?.() ?? Date.now();
  const total: MailSyncResult = { read: 0, found: 0, created: 0, merged: 0, skipped: 0, rejected: 0 };
  if (!deps.active()) return total;
  const from = deps.watermark();
  const handled = new Set(deps.recentIds());
  const ids = (await deps.list(from === null ? now - FIRST_SYNC_DAYS * 86_400_000 : from - OVERLAP_MS)).filter((id) => !handled.has(id));
  deps.onProgress?.(0, ids.length);

  for (let i = 0; i < ids.length; i += MAIL_PAGE) {
    if (!deps.active()) return total;
    const page = ids.slice(i, i + MAIL_PAGE);
    const mails = await readAll(deps, page);
    const items: CapturedTxn[] = [];
    for (const mail of mails) {
      const parsed = toCapturedEmail(mail);
      if (!parsed) continue;
      total.found++;
      const item = sendable(parsed, now);
      if (item) items.push(item);
      else total.rejected++;
    }
    if (!deps.active()) return total;
    if (items.length > 0) {
      const result = await sendChunk(deps, items);
      total.created += result.created;
      total.merged += result.merged;
      total.skipped += result.skipped;
      total.rejected += result.rejected;
    }
    if (!deps.active()) return total;
    total.read += mails.length;
    const newest = Math.max(deps.watermark() ?? 0, ...mails.map((m) => m.receivedAt.getTime()));
    // Zero only when the very first page had all been deleted: nothing to remember yet.
    if (newest > 0) deps.setHandled(newest, page);
    deps.onProgress?.(Math.min(i + MAIL_PAGE, ids.length), ids.length);
  }
  return total;
}
