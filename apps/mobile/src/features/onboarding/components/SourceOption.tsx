import React from 'react';
import { Pressable } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { space } from '../../../theme';
import { Card, Tag, Text } from '../../../ui';

export interface SourceOptionProps {
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
  /** A small tag beside the title, e.g. "Recommended". */
  badge?: string;
}

/** A choosable card on onboarding step 1. */
export function SourceOption({ title, description, selected, onPress, badge }: SourceOptionProps) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected, checked: selected }} onPress={onPress}>
      <Card selected={selected}>
        <View style={styles.head}>
          <Text variant="bodyStrong">{title}</Text>
          {badge && <Tag label={badge} tone="success" />}
        </View>
        <Text variant="secondary" tone="muted">
          {description}
        </Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
