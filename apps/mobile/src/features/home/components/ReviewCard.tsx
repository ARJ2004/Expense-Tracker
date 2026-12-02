import React from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '../../../theme';
import { Button, Card, Text } from '../../../ui';

export interface ReviewCardProps {
  /** Spends still in Other. */
  needsCategory: number;
  /** Bank SMS senders waiting for "Yes, my bank". */
  newSenders: number;
  onReview: () => void;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Home's "To review": what needs the user, grouped by reason. Hidden when there's nothing. */
export function ReviewCard({ needsCategory, newSenders, onReview }: ReviewCardProps) {
  const total = needsCategory + newSenders;
  if (total === 0) return null;
  return (
    <Card>
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header">
          {total} to review
        </Text>
        <Text variant="secondary" tone="muted">
          {total <= 10 ? 'about a minute' : 'a few minutes'}
        </Text>
      </View>
      {needsCategory > 0 && <Text variant="body">{plural(needsCategory, 'spend needs a category', 'spends need a category')}</Text>}
      {newSenders > 0 && <Text variant="body">{plural(newSenders, 'SMS sender to confirm', 'SMS senders to confirm')}</Text>}
      <Button block label={`Review ${total === 1 ? 'it' : `all ${total}`}`} onPress={onReview} />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
});
