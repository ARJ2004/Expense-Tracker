import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { formatINR } from '@et/domain';
import type { MainStackParamList } from '../../../lib';
import { Card, ListRow, Screen } from '../../../ui';
import { AllowanceCard, useBudgets } from '../../budgets';
import { GoalsOnHome } from '../../goals';
import { useRewards } from '../../rewards';

const rupees = (paise: number) => formatINR(paise, { decimals: 'auto' });

/**
 * The Plan tab: today's allowance, budgets, goals and the streak in one place, instead of three
 * rows deep in Settings. Each block opens its own full screen.
 */
export function PlanScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const budgets = useBudgets();
  const rewards = useRewards();
  const streak = rewards.data?.streak.current ?? 0;
  const items = budgets.data?.items ?? [];

  return (
    <Screen title="Plan" withTabBar>
      {budgets.data && (
        <AllowanceCard
          allowance={budgets.data.allowance}
          streak={streak}
          onOpen={() => navigation.navigate('Budgets')}
          onSetUp={() => navigation.navigate('Budgets')}
        />
      )}
      <Card padding="rows">
        <ListRow
          label="Budgets"
          value={
            budgets.data
              ? items.length > 0
                ? `${rupees(budgets.data.totalSpentPaise)} of ${rupees(budgets.data.totalBudgetPaise)}`
                : 'Set up'
              : undefined
          }
          onPress={() => navigation.navigate('Budgets')}
        />
        <ListRow
          label="Streak and badges"
          value={rewards.data ? (streak > 0 ? `${streak}-day streak` : 'Start today') : undefined}
          onPress={() => navigation.navigate('Rewards')}
          last
        />
      </Card>
      <GoalsOnHome
        onOpen={(id) => navigation.navigate('GoalDetail', { id })}
        onSeeAll={() => navigation.navigate('Goals')}
        onNew={() => navigation.navigate('GoalForm')}
      />
    </Screen>
  );
}
