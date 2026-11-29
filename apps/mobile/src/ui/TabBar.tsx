import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Route name → icon. The route named "Add" renders as the raised centre button. */
const ICONS: Record<string, IconName> = {
  Home: 'home',
  Transactions: 'list',
  Add: 'plus',
  Plan: 'plan',
  Groups: 'people',
};

/**
 * Floating pill tab bar from the locked mockups: navy in light mode, white in dark mode. Each tab
 * shows its icon over a short label (options.tabBarLabel, else the route name).
 */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { bottom: insets.bottom + space.md, backgroundColor: colors.navBar, borderColor: colors.navBorder }]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const isAdd = route.name === 'Add';
        const options = descriptors[route.key]?.options;
        const label = options?.tabBarAccessibilityLabel ?? route.name;
        const caption = typeof options?.tabBarLabel === 'string' ? options.tabBarLabel : route.name;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
        };
        const tint = isAdd ? colors.addFg : focused ? colors.navActive : colors.navInactive;
        return (
          <Pressable
            key={route.key}
            accessibilityRole={isAdd ? 'button' : 'tab'}
            accessibilityLabel={label}
            accessibilityState={isAdd ? undefined : { selected: focused }}
            onPress={onPress}
            style={[
              isAdd ? styles.add : styles.tab,
              isAdd && { backgroundColor: colors.addBg },
              focused && !isAdd && { backgroundColor: colors.navActiveBg },
            ]}
          >
            <Icon name={ICONS[route.name] ?? 'home'} color={tint} size={isAdd ? 22 : 20} strokeWidth={isAdd ? 2.2 : 1.8} />
            {!isAdd && (
              <Text variant="label" style={{ color: tint }} numberOfLines={1} importantForAccessibility="no">
                {caption}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    height: 68,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tab: { minWidth: 56, height: 52, paddingHorizontal: space.xxs, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', gap: 1 },
  add: { width: 52, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
