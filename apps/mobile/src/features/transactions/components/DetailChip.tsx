import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { radius, space, touchTarget, useTheme } from '../../../theme';
import { Text } from '../../../ui';

export interface DetailChipProps {
  label: string;
  /** Read out instead of the label, e.g. "Account, HDFC ·· 4821". */
  accessibilityLabel: string;
  onPress: () => void;
  /** Dashed outline for a detail not filled in yet ("+ Note"). */
  empty?: boolean;
}

/** A tappable pill holding one detail of the Add sheet (account, when, paid to, note). Feature-local. */
export function DetailChip({ label, accessibilityLabel, onPress, empty = false }: DetailChipProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={[styles.chip, empty && styles.empty, { borderColor: colors.border, backgroundColor: colors.surface }]}
    >
      <Text variant="secondary" tone={empty ? 'muted' : 'default'} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  empty: { borderStyle: 'dashed' },
  chip: { minHeight: touchTarget - space.xs, maxWidth: 180, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center' },
});
