import { AppRegistry } from 'react-native';
import { invalidateLedger, queryClient, secureStore } from '../../lib';
import { runFreshEmailSync } from './run';
import { useEmailCapture } from './store';

/** The Android service's task name (EmailSyncTaskService.TASK). */
const TASK = 'AltusEmailSync';
/** The notification can beat Gmail's own index by a moment: look again after this if nothing is there. */
const RETRY_MS = [0, 5_000];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * What the task does when Gmail shows a bank's notification, app open or not. Nothing when no mailbox
 * is connected, Google wants the person first, or nobody is signed in; never throws (the next
 * notification or app open tries again).
 */
export async function onBankMail(): Promise<void> {
  const { address, needsReconnect } = useEmailCapture.getState();
  if (!address || needsReconnect) return;
  if (!(await secureStore.getRefreshToken())) return;
  for (const delay of RETRY_MS) {
    if (delay > 0) await wait(delay);
    try {
      const result = await runFreshEmailSync();
      if (result.read > 0) {
        await invalidateLedger(queryClient);
        return;
      }
    } catch {
      return;
    }
  }
}

/** Registers the headless task; call once from index.js, before the app component. */
export function registerEmailTask(): void {
  AppRegistry.registerHeadlessTask(TASK, () => onBankMail);
}
