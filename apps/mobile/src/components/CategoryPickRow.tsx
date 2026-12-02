import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatINR } from '@et/domain';
import { space } from '../theme';
import { Chip, Text } from '../ui';

export interface CategoryPickRowProps {
  /** Merchant, else the bank's narration. */
  title: string;
  /** e.g. "12 Nov · Spent". */
  subtitle: string;
  /** Shown as a spend (with a minus). */
  amountPaise: number;
  /** One-tap choices, usually the user's recent categories. */
  quick: readonly { id: string; name: string }[];
  /** The category already chosen for this row, if any. */
  chosen: { id: string; name: string } | null;
  onChoose: (categoryId: string) => void;
  /** Opens the full category picker. */
  onMore: () => void;
}

/**
 * One spend waiting for a category: what and how much, then quick chips and "Other…". A choice
 * made through Other… replaces that chip's label. Used by Import review and the To review queue.
 */
export function CategoryPickRow({ title, subtitle, amountPaise, quick, chosen, onChoose, onMore }: CategoryPickRowProps) {
  const other = chosen && !quick.some((c) => c.id === chosen.id) ? chosen : null;
  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <View style={styles.text}>
          <Text variant="body" numberOfLines={1}>
            {title}
          </Text>
          <Text variant="secondary" tone="muted">
            {subtitle}
          </Text>
        </View>
        <Text variant="mono">{formatINR(-amountPaise, { symbol: false })}</Text>
      </View>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`Category for ${title}`}>
        {quick.map((c) => (
          <Chip key={c.id} label={c.name} selected={chosen?.id === c.id} onPress={() => onChoose(c.id)} />
        ))}
        <Chip label={other ? other.name : 'Other…'} selected={!!other} onPress={onMore} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.xs, paddingVertical: space.sm },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  text: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
