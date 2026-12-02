import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, space, touchTarget, useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface SnackbarProps {
  message: string;
  /** The main action (Undo), drawn in the highlight colour. */
  action?: { label: string; onPress: () => void };
  /** A quieter second action (View). */
  secondary?: { label: string; onPress: () => void };
  /** Distance from the bottom of the screen, so it clears the tab bar. */
  bottom: number;
}

/** Navy bar with a tick, the message and up to two text actions. Announced politely to screen readers. */
export function Snackbar({ message, action, secondary, bottom }: SnackbarProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[styles.bar, { bottom, backgroundColor: colors.hero, borderColor: colors.heroBorder }]}
    >
      <Icon name="check" color={colors.highlight} size={18} strokeWidth={2.2} />
      <Text variant="secondary" style={[styles.message, { color: colors.heroText }]} numberOfLines={2}>
        {message}
      </Text>
      {secondary && (
        <Pressable accessibilityRole="button" accessibilityLabel={secondary.label} onPress={secondary.onPress} style={styles.action} hitSlop={4}>
          <Text variant="bodyStrong" style={{ color: colors.heroMuted }}>
            {secondary.label}
          </Text>
        </Pressable>
      )}
      {action && (
        <Pressable accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} style={styles.action} hitSlop={4}>
          <Text variant="bodyStrong" style={{ color: colors.highlight }}>
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingLeft: space.md,
    paddingRight: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  message: { flex: 1, paddingVertical: space.sm },
  action: { minHeight: touchTarget, minWidth: touchTarget, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center' },
});
