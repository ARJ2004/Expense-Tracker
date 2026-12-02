import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AccountsStep } from './screens/AccountsStep';
import { IncomeStep } from './screens/IncomeStep';
import { SourceStep } from './screens/SourceStep';

/** Source first (it decides what the rest needs), then accounts, then income; each skippable. */
export type OnboardingParamList = {
  Source: undefined;
  Accounts: undefined;
  Income: undefined;
};

const Stack = createNativeStackNavigator<OnboardingParamList>();

export function OnboardingNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Source" component={SourceStep} />
      <Stack.Screen name="Accounts" component={AccountsStep} />
      <Stack.Screen name="Income" component={IncomeStep} />
    </Stack.Navigator>
  );
}
