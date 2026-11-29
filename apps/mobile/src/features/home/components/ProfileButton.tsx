import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { radius, touchTarget, useTheme } from '../../../theme';
import { Text } from '../../../ui';
import { initials } from '../../settings';

export interface ProfileButtonProps {
  name?: string | null;
  email?: string;
  onPress: () => void;
}

/** The user's initials in a navy disc beside the bell; opens Settings. */
export function ProfileButton({ name, email, onPress }: ProfileButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Profile and settings"
      onPress={onPress}
      style={[styles.disc, { backgroundColor: colors.primaryBg }]}
    >
      <Text variant="label" style={{ color: colors.primaryFg }}>
        {initials(name, email)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  disc: { width: touchTarget, height: touchTarget, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
