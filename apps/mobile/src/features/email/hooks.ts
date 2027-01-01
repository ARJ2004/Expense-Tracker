import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import MailAlerts from '../../native/NativeMailAlerts';
import { invalidateLedger } from '../../lib';
import { connectGmail, disconnectGmail } from './google';
import { runEmailSync } from './run';
import { mirrorLiveMail, useEmailCapture } from './store';

/** App open syncs at most this often (the notification listener covers the rest). */
const FOREGROUND_EVERY_MS = 5 * 60_000;

/** Email capture needs Android and a build that declares the notification listener (not Play builds yet). */
export function emailCaptureAvailable(): boolean {
  return Platform.OS === 'android' && !!MailAlerts && MailAlerts.isDeclared();
}

/** Opens Google's account picker, and keeps the chosen mailbox. Resolves false if the person backed out. */
export function useConnectGmail() {
  return useMutation({
    mutationFn: async (): Promise<boolean> => {
      const address = await connectGmail();
      if (!address) return false;
      useEmailCapture.getState().connect(address);
      return true;
    },
  });
}

/** Reads new bank mail on the phone and sends its payments; the ledger and Home are stale afterwards. */
export function useEmailSync() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: runEmailSync,
    onSettled: () => invalidateLedger(queryClient),
  });
}

/** Turn off: stops at once on this phone, then gives the access back to Google. */
export async function turnOffEmail(): Promise<void> {
  const { address, reset } = useEmailCapture.getState();
  reset();
  if (address) await disconnectGmail(address);
}

/** Whether Android lets Altus see notifications, checked again each time the app comes back from settings. */
export function useMailAlertAccess(): boolean {
  const [access, setAccess] = useState(() => MailAlerts?.hasAccess() ?? false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAccess(MailAlerts?.hasAccess() ?? false);
    });
    return () => sub.remove();
  }, []);
  return access;
}

export function openMailAlertSettings(): void {
  MailAlerts?.openAccessSettings();
}

/**
 * While a mailbox is connected: keeps the native listener's copy of the setting current and syncs
 * whenever the app comes to the front. Mount once, in the signed-in app.
 */
export function useEmailForegroundSync() {
  const queryClient = useQueryClient();
  const address = useEmailCapture((s) => s.address);
  useEffect(() => {
    // The store, not this render's value: a claim or Turn off in the same commit has already run.
    const on = emailCaptureAvailable() && useEmailCapture.getState().address !== null;
    mirrorLiveMail(on);
    if (!on) return;
    const sync = () => {
      const { lastSyncMs, needsReconnect } = useEmailCapture.getState();
      if (needsReconnect || Date.now() - (lastSyncMs ?? 0) < FOREGROUND_EVERY_MS) return;
      runEmailSync()
        .then((r) => (r.found > 0 ? invalidateLedger(queryClient) : undefined))
        .catch(() => undefined);
    };
    sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => sub.remove();
  }, [address, queryClient]);
}
