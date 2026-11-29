import React from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, touchTarget, useTheme } from '../../../theme';
import { Chip, IconButton, Text } from '../../../ui';

export interface MonthSwitcherProps {
  /** The month shown, e.g. "October 2026". */
  label: string;
  /** Read out on the arrows, e.g. "September". */
  previousLabel: string;
  nextLabel: string;
  onPrevious: () => void;
  /** Omit on the current month: there is no future to show. */
  onNext?: () => void;
  /** Shown away from the current month, e.g. "Back to Nov". */
  backLabel?: string;
  onBack?: () => void;
}

/** Home's month pill: ‹ October 2026 ›, plus a way straight back to this month. */
export function MonthSwitcher({ label, previousLabel, nextLabel, onPrevious, onNext, backLabel, onBack }: MonthSwitcherProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <IconButton icon="back" accessibilityLabel={`Show ${previousLabel}`} onPress={onPrevious} />
        <Text variant="bodyStrong" accessibilityRole="header" style={styles.label}>
          {label}
        </Text>
        {onNext ? <IconButton icon="chevron" accessibilityLabel={`Show ${nextLabel}`} onPress={onNext} /> : <View style={styles.spacer} />}
      </View>
      {backLabel && onBack && <Chip asButton label={backLabel} onPress={onBack} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.xs },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, borderWidth: 1 },
  label: { paddingHorizontal: space.xxs },
  spacer: { width: touchTarget },
});
