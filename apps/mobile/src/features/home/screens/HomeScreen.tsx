import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { istMonthKey, monthLabel, shiftMonth } from '@et/domain';
import { HeroCard } from '../../../components';
import { errorMessage, type MainStackParamList } from '../../../lib';
import { Button, Card, EmptyState, IconButton, Screen, Text } from '../../../ui';
import { space } from '../../../theme';
import { AllowanceCard, useBudgets } from '../../budgets';
import { GoalsOnHome } from '../../goals';
import { useNotifications } from '../../notifications';
import { useRewards } from '../../rewards';
import { useSession } from '../../auth';
import { useSmsCapture } from '../../sms';
import { RecentTransactions, useOpenAddSheet, useReviewSummary } from '../../transactions';
import { MonthSwitcher } from '../components/MonthSwitcher';
import { ProfileButton } from '../components/ProfileButton';
import { ReviewCard } from '../components/ReviewCard';
import { WhereItWent } from '../components/WhereItWent';
import { useDashboardSummary } from '../hooks';
import { heroFigures } from '../summary';

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Home (mockup 03): the month pill, the month's hero card, "To review", today's allowance,
 * "Where it went", your goals and Recent. The bell opens the inbox, the avatar Settings.
 */
export function HomeScreen() {
  const now = new Date();
  const current = istMonthKey(now);
  const [month, setMonth] = useState(current);
  const navigation = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const openAdd = useOpenAddSheet();
  const summary = useDashboardSummary(month);
  const budgets = useBudgets();
  const rewards = useRewards();
  const inbox = useNotifications();
  const review = useReviewSummary();
  const newSenders = useSmsCapture((st) => Object.keys(st.held).length);
  const user = useSession((st) => st.user);
  const year = Number(current.slice(0, 4));
  const name = monthLabel(month, year);
  const isCurrent = month === current;
  const data = summary.data;
  const empty = data !== undefined && !data.hasAnyTransactions;

  return (
    <Screen
      eyebrow={greeting(now.getHours())}
      title="Your money"
      headerAction={
        <View style={styles.header}>
          <IconButton
            icon="bell"
            variant="outlined"
            badge={inbox.data?.unreadCount || undefined}
            accessibilityLabel={inbox.data?.unreadCount ? `Notifications, ${inbox.data.unreadCount} new` : 'Notifications'}
            onPress={() => navigation.navigate('Notifications')}
          />
          <ProfileButton name={user?.name} email={user?.email} onPress={() => navigation.navigate('Settings')} />
        </View>
      }
      withTabBar
    >
      {!empty && (
        <MonthSwitcher
          label={monthLabel(month, 0)}
          previousLabel={monthLabel(shiftMonth(month, -1), year)}
          nextLabel={monthLabel(shiftMonth(month, 1), year)}
          onPrevious={() => setMonth((m) => shiftMonth(m, -1))}
          onNext={isCurrent ? undefined : () => setMonth((m) => shiftMonth(m, 1))}
          backLabel={isCurrent ? undefined : `Back to ${monthLabel(current, year).slice(0, 3)}`}
          onBack={() => setMonth(current)}
        />
      )}
      {empty && (
        <EmptyState
          title="No transactions yet"
          message="Import a bank statement or add one by hand to see where your money goes."
          actions={[{ label: 'Import a statement', onPress: () => navigation.navigate('Imports') }, { label: 'Add manually', onPress: openAdd }]}
        />
      )}
      {summary.isError && !data && (
        <Card>
          <Text variant="bodyStrong">Couldn't load {name}</Text>
          <Text variant="secondary" tone="muted">
            {errorMessage(summary.error)}
          </Text>
          <Button variant="secondary" label="Try again" onPress={() => summary.refetch()} />
        </Card>
      )}
      {data && !empty && (
        <>
          <HeroCard {...heroFigures(data, isCurrent, name)} />
          {isCurrent && (
            <ReviewCard needsCategory={review.data?.needsCategoryCount ?? 0} newSenders={newSenders} onReview={() => navigation.navigate('Review')} />
          )}
          {isCurrent && budgets.data && (
            <AllowanceCard
              allowance={budgets.data.allowance}
              streak={rewards.data?.streak.current ?? 0}
              onOpen={() => navigation.navigate('Budgets')}
              onSetUp={() => navigation.navigate('Budgets')}
            />
          )}
          <WhereItWent items={data.byCategory} monthName={name} onSeeAll={() => navigation.navigate('CategorySpend', { month })} />
        </>
      )}
      {isCurrent && (
        <GoalsOnHome
          onOpen={(id) => navigation.navigate('GoalDetail', { id })}
          onSeeAll={() => navigation.navigate('Goals')}
          onNew={() => navigation.navigate('GoalForm')}
        />
      )}
      {!isCurrent && !empty && (
        <Text variant="secondary" tone="muted" style={styles.hint}>
          Today's allowance and your goals show on the current month.
        </Text>
      )}
      <RecentTransactions onOpen={(id) => navigation.navigate('TransactionDetail', { id })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  hint: { textAlign: 'center' },
});
