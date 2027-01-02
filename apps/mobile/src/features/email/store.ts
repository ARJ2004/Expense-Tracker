import { createMMKV } from 'react-native-mmkv';
import { create } from 'zustand';
import MailAlerts from '../../native/NativeMailAlerts';
import { useSession } from '../auth';
import type { SyncProgress } from '../sms/store';

/** Device-only email capture state. Never synced, and it holds no mail: only where the sync got to. */
const storage = createMMKV({ id: 'email-capture' });
const OWNER = 'ownerUserId';
const ADDRESS = 'address';
const WATERMARK = 'watermarkMs';
const LAST_SYNC = 'lastSyncMs';
const RECENT = 'recentIds';
const RECONNECT = 'needsReconnect';
/** Enough to cover every bank mail inside the overlap each sync re-lists (see sync.ts). */
const RECENT_MAX = 300;

/**
 * How banks name themselves as a sender, for the notification listener. Wide on purpose: a ring for
 * nothing costs one small request, and the mail's address and authentication decide what is read.
 */
export const BANK_SENDER_NAMES = [String.raw`bank|card|hdfc|icici|sbi|axis|kotak|idfc|indus|rbl|dcb|svc|hsbc|express|insta ?alert|transaction|alerts?\b`];

/** Tells the native notification listener whether to wake a sync (it can't read this store). */
export function mirrorLiveMail(enabled: boolean): void {
  MailAlerts?.setLiveCapture(enabled, BANK_SENDER_NAMES);
}

interface EmailCaptureState {
  /** The connected Gmail address; null when email capture is off. */
  address: string | null;
  /** Google no longer gives access without asking (removed by the person, or expired). */
  needsReconnect: boolean;
  /** When Gmail received the newest mail already handled. */
  watermarkMs: number | null;
  lastSyncMs: number | null;
  /** Gmail ids of mail handled lately, so the overlap isn't downloaded again. */
  recentIds: string[];
  /** A sync reading many mails (the first 90 days): how far it is. Not stored. */
  progress: SyncProgress | null;
  /** Bumped by every connect and reset: a sync started under an older one stops. Not stored. */
  generation: number;
  connect: (address: string) => void;
  setNeedsReconnect: (needsReconnect: boolean) => void;
  setProgress: (progress: SyncProgress | null) => void;
  setHandled: (watermarkMs: number, ids: readonly string[]) => void;
  setLastSync: (ms: number) => void;
  /** As for SMS: the mailbox belongs to whoever connected it; another user starts with it off. */
  claim: (userId: string) => void;
  /** Turn off: forgets the address and progress. Connecting again re-reads, and the API skips repeats. */
  reset: () => void;
}

function readIds(): string[] {
  try {
    const ids: unknown = JSON.parse(storage.getString(RECENT) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

const OFF = { address: null, needsReconnect: false, watermarkMs: null, lastSyncMs: null, recentIds: [] as string[], progress: null };

function forget(): void {
  for (const key of [ADDRESS, WATERMARK, LAST_SYNC, RECENT, RECONNECT]) storage.remove(key);
}

export const useEmailCapture = create<EmailCaptureState>((set, get) => ({
  address: storage.getString(ADDRESS) ?? null,
  needsReconnect: storage.getBoolean(RECONNECT) ?? false,
  watermarkMs: storage.getNumber(WATERMARK) ?? null,
  lastSyncMs: storage.getNumber(LAST_SYNC) ?? null,
  recentIds: readIds(),
  progress: null,
  generation: 0,
  connect: (address) => {
    // Reconnecting the same mailbox carries on; a different one starts from its own first 90 days.
    if (address !== get().address) {
      forget();
      set(OFF);
    }
    storage.set(ADDRESS, address);
    storage.set(RECONNECT, false);
    mirrorLiveMail(true);
    set({ address, needsReconnect: false, generation: get().generation + 1 });
  },
  setNeedsReconnect: (needsReconnect) => {
    storage.set(RECONNECT, needsReconnect);
    set({ needsReconnect });
  },
  setProgress: (progress) => set({ progress }),
  setHandled: (ms, ids) => {
    const watermarkMs = Math.max(ms, get().watermarkMs ?? 0);
    const recentIds = [...get().recentIds, ...ids].slice(-RECENT_MAX);
    storage.set(WATERMARK, watermarkMs);
    storage.set(RECENT, JSON.stringify(recentIds));
    set({ watermarkMs, recentIds });
  },
  setLastSync: (ms) => {
    storage.set(LAST_SYNC, ms);
    set({ lastSyncMs: ms });
  },
  claim: (userId) => {
    if (storage.getString(OWNER) === userId) return;
    get().reset();
    storage.set(OWNER, userId);
  },
  reset: () => {
    forget();
    mirrorLiveMail(false);
    set({ ...OFF, generation: get().generation + 1 });
  },
}));

/** True while a sync started at `generation` may keep going: still connected, and nothing reset it since. */
export function mailSyncStillAllowed(generation: number): boolean {
  const s = useEmailCapture.getState();
  return s.address !== null && s.generation === generation;
}

// As in the SMS store: claim the moment someone signs in, before any screen or sync can run.
useSession.subscribe((state, prev) => {
  const id = state.user?.id;
  if (id && id !== prev.user?.id) useEmailCapture.getState().claim(id);
});
