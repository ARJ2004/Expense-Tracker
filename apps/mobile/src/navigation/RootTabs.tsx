import React, { useEffect } from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAccounts } from '../features/accounts';
import { GroupsScreen } from '../features/groups';
import { HomeScreen } from '../features/home';
import { useLandingTab } from '../features/onboarding';
import { PlanScreen } from '../features/plan';
import { TransactionsScreen, useOpenAddSheet } from '../features/transactions';
import type { MainStackParamList, MainTabParamList } from '../lib';
import { TabBar } from '../ui';

const Tab = createBottomTabNavigator<MainTabParamList>();

/** The Add tab never navigates; pressing it opens the Add transaction sheet. */
function AddPlaceholder() {
  return <View />;
}

/** Groups pushes its screens on the main stack, over the tabs. */
function GroupsTab() {
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  return <GroupsScreen navigation={navigation} />;
}

function renderTabBar(props: BottomTabBarProps) {
  return <TabBar {...props} />;
}

/**
 * Home · Activity · Add · Plan · Groups. Settings opens from the avatar on Home, and statements
 * are imported from the Add sheet or Data sources.
 */
export function RootTabs() {
  const openAdd = useOpenAddSheet();
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  // Keeps the accounts list cached so the Add sheet can pre-select one.
  useAccounts();
  // Right after onboarding, the source the user picked opens over Home.
  useEffect(() => {
    const landing = useLandingTab.getState().take();
    if (landing === 'Imports') navigation.navigate('Imports');
    if (landing === 'DataSources') navigation.navigate('DataSources', { explainSms: true });
  }, [navigation]);
  return (
    <Tab.Navigator initialRouteName="Home" screenOptions={{ headerShown: false }} tabBar={renderTabBar}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Transactions" component={TransactionsScreen} options={{ tabBarLabel: 'Activity', tabBarAccessibilityLabel: 'Transactions' }} />
      <Tab.Screen
        name="Add"
        component={AddPlaceholder}
        options={{ tabBarAccessibilityLabel: 'Add transaction' }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            openAdd();
          },
        }}
      />
      <Tab.Screen name="Plan" component={PlanScreen} />
      <Tab.Screen name="Groups" component={GroupsTab} />
    </Tab.Navigator>
  );
}
