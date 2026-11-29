import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Category } from '@et/api-client';
import { CategoryIcon } from '../../../components';
import { radius, space, touchTarget, useTheme } from '../../../theme';
import { Icon, Text } from '../../../ui';

export interface CategoryStripProps {
  /** Recent categories first; the first four are shown. */
  categories: readonly Category[];
  value: string | null;
  onChange: (id: string) => void;
  /** Opens the full picker. */
  onMore: () => void;
}

const SHOWN = 4;

/**
 * Four large category buttons and More, in one row (Add sheet). A category picked through More
 * takes the first slot so the choice stays visible. Feature-local: only the Add sheet uses it.
 */
export function CategoryStrip({ categories, value, onChange, onMore }: CategoryStripProps) {
  const { colors } = useTheme();
  const picked = categories.find((c) => c.id === value);
  const top = categories.slice(0, SHOWN);
  const shown = picked && !top.includes(picked) ? [picked, ...top.slice(0, SHOWN - 1)] : top;
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Category">
      {shown.map((c) => {
        const on = c.id === value;
        return (
          <Pressable
            key={c.id}
            accessibilityRole="radio"
            accessibilityLabel={c.name}
            accessibilityState={{ selected: on, checked: on }}
            onPress={() => onChange(c.id)}
            style={styles.item}
          >
            <View style={[styles.disc, { backgroundColor: on ? colors.chipOnBg : colors.track }]}>
              <CategoryIcon icon={c.icon} tint={on ? colors.chipOnFg : colors.text} size={20} />
            </View>
            <Text variant="label" tone={on ? 'default' : 'muted'} numberOfLines={2} style={styles.name} importantForAccessibility="no">
              {c.name}
            </Text>
          </Pressable>
        );
      })}
      <Pressable accessibilityRole="button" accessibilityLabel="More categories" onPress={onMore} style={styles.item}>
        <View style={[styles.disc, styles.outlined, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="other" color={colors.text} size={20} />
        </View>
        <Text variant="label" tone="muted" importantForAccessibility="no">
          More
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.xs },
  item: { flex: 1, alignItems: 'center', gap: space.xxs, minHeight: touchTarget },
  outlined: { borderWidth: 1 },
  name: { textAlign: 'center' },
  disc: { width: touchTarget, height: touchTarget, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
