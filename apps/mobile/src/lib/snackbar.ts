import { create } from 'zustand';

export interface SnackbarAction {
  label: string;
  onPress: () => void;
}

export interface SnackbarMessage {
  message: string;
  /** The main action, e.g. Undo. */
  action?: SnackbarAction;
  /** A quieter second action, e.g. View. */
  secondary?: SnackbarAction;
  /** Runs once the snackbar leaves without its action being pressed. */
  onTimeout?: () => void;
}

interface SnackbarState {
  current: (SnackbarMessage & { id: number }) | null;
  show: (message: SnackbarMessage) => void;
  /** Hides the snackbar; `timedOut` runs its onTimeout. */
  dismiss: (id: number, timedOut?: boolean) => void;
}

/** How long a snackbar stays up, long enough to reach Undo. */
export const SNACKBAR_MS = 5000;

let nextId = 1;

/**
 * One snackbar at a time, shown above the tab bar on any screen: "₹240 added · Undo · View".
 * Replaces confirmation dialogs for actions that can be undone.
 */
export const useSnackbar = create<SnackbarState>((set, get) => ({
  current: null,
  show: (message) => {
    const previous = get().current;
    set({ current: { ...message, id: nextId++ } });
    // A new message replaces the old one, which then counts as timed out.
    previous?.onTimeout?.();
  },
  dismiss: (id, timedOut = false) => {
    const current = get().current;
    if (!current || current.id !== id) return;
    set({ current: null });
    if (timedOut) current.onTimeout?.();
  },
}));

/** Shorthand for features: `showSnackbar({ message, action })`. */
export const showSnackbar = (message: SnackbarMessage) => useSnackbar.getState().show(message);
