import React, { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SNACKBAR_MS, useSnackbar } from '../lib';
import { space } from '../theme';
import { Snackbar } from '../ui';

/** Clears the floating tab bar (68 high, space.md above the inset) with a small gap. */
const ABOVE_TAB_BAR = 68 + space.md + space.sm;

/** Draws the current snackbar over every signed-in screen and times it out. */
export function SnackbarHost() {
  const current = useSnackbar((s) => s.current);
  const dismiss = useSnackbar((s) => s.dismiss);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => dismiss(current.id, true), SNACKBAR_MS);
    return () => clearTimeout(timer);
  }, [current, dismiss]);

  if (!current) return null;
  const wrap = (a?: { label: string; onPress: () => void }) =>
    a && {
      label: a.label,
      onPress: () => {
        dismiss(current.id);
        a.onPress();
      },
    };
  return <Snackbar message={current.message} action={wrap(current.action)} secondary={wrap(current.secondary)} bottom={insets.bottom + ABOVE_TAB_BAR} />;
}
