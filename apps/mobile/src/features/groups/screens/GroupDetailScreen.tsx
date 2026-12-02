import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { GroupActivity, GroupDetail } from '@et/api-client';
import { istDateKey } from '@et/domain';
import { HeroCard } from '../../../components';
import { errorMessage, type MainStackParamList } from '../../../lib';
import { BottomSheet, Button, Card, Chip, IconButton, SectionLabel, Screen, Text, TopBar } from '../../../ui';
import { space } from '../../../theme';
import { InviteCard } from '../components/InviteCard';
import { PersonRow } from '../components/PersonRow';
import { SettleUpSheet, type SettleUpDraft } from '../components/SettleUpSheet';
import { useDeletePayment, useGroup, useGroupActivity } from '../hooks';
import { activityLine, balanceWords, byDay, dayLabel, memberName, memberTone, rupees } from '../labels';

type Props = NativeStackScreenProps<MainStackParamList, 'GroupDetail'>;

const signed = (paise: number) => (paise > 0 ? `+${rupees(paise).slice(1)}` : paise < 0 ? `−${rupees(paise).slice(1)}` : '0');

/**
 * One group: my balance with Add expense and Settle up side by side, everyone's balance as a row
 * of chips, then the activity. Settle up opens the suggested payment (or a choice of them) filled
 * in; tapping a balance chip settles with that person; tapping an expense edits it.
 */
export function GroupDetailScreen({ navigation, route }: Props) {
  const { id } = route.params;
  const group = useGroup(id, { live: true });
  const [settle, setSettle] = useState<SettleUpDraft | null>(null);
  const [choosing, setChoosing] = useState(false);
  const g = group.data;

  if (!g) {
    return (
      <Screen>
        <TopBar onBack={navigation.goBack} />
        {group.isError && (
          <Text variant="secondary" tone="spend">
            {errorMessage(group.error)}
          </Text>
        )}
      </Screen>
    );
  }

  const heroLabel = g.settled ? 'All settled up' : g.myNetPaise > 0 ? 'You are owed' : g.myNetPaise < 0 ? 'You owe' : 'You are settled up';
  const self = g.members.find((m) => m.isSelf);
  const others = g.members.find((m) => !m.isSelf);
  const recordPayment = () => others && self && setSettle({ fromId: others.id, toId: self.id, amountPaise: 0 });
  // My own suggested payment first: it's the one the user most likely came to settle.
  const mine = g.transfers.filter((t) => t.fromId === g.myMemberId || t.toId === g.myMemberId);
  const settleUp = () => {
    if (g.transfers.length === 1) setSettle(g.transfers[0]!);
    else if (g.transfers.length > 1) setChoosing(true);
    else recordPayment();
  };
  const notJoined = g.members.some((m) => !m.joined);

  return (
    <Screen>
      <TopBar
        title={`${g.emoji ? `${g.emoji} ` : ''}${g.name}`}
        onBack={navigation.goBack}
        action={<IconButton icon="edit" accessibilityLabel="Edit group" onPress={() => navigation.navigate('GroupForm', { id })} />}
      />
      <HeroCard
        label={heroLabel}
        paise={Math.abs(g.myNetPaise)}
        headline={g.settled ? (g.totalSpentPaise > 0 ? 'Everyone is square' : 'No expenses yet') : undefined}
        pill={g.settled && g.totalSpentPaise > 0 ? 'Settled up' : `${g.members.length} members`}
        stats={[
          { label: 'Total spent', paise: g.totalSpentPaise },
          { label: 'My share', paise: g.mySharePaise },
        ]}
      />
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button block label="Add expense" onPress={() => navigation.navigate('GroupExpenseForm', { groupId: id })} />
        </View>
        <View style={styles.action}>
          <Button block variant="secondary" label="Settle up" disabled={!others} onPress={settleUp} />
        </View>
      </View>
      <Text variant="secondary" tone="muted">
        Group expenses aren’t added to your spending.
      </Text>

      <SectionLabel label="Balances" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.chips} accessibilityLabel="Balances">
        {g.balances.map((b) => {
          const m = g.members.find((x) => x.id === b.memberId);
          const words = balanceWords(b.netPaise);
          const transfer = g.transfers.find((t) => t.fromId === b.memberId || t.toId === b.memberId);
          return (
            <Chip
              key={b.memberId}
              label={b.netPaise === 0 ? `${memberName(m)} · settled` : `${memberName(m)} ${signed(b.netPaise)}`}
              accessibilityLabel={`${memberName(m)}, ${words.words}${m && !m.joined ? ', not joined yet' : ''}`}
              asButton
              onPress={transfer ? () => setSettle(transfer) : undefined}
            />
          );
        })}
      </ScrollView>

      <Activity group={g} onEdit={(expenseId) => navigation.navigate('GroupExpenseForm', { groupId: id, expenseId })} />
      <Button variant="text" label="See who changed what" onPress={() => navigation.navigate('GroupHistory', { id })} />
      {notJoined && <InviteCard group={g} />}

      <BottomSheet visible={choosing} onClose={() => setChoosing(false)} title="Settle up">
        <Card padding="rows">
          {[...mine, ...g.transfers.filter((t) => !mine.includes(t))].map((t, i) => {
            const from = g.members.find((m) => m.id === t.fromId);
            const to = g.members.find((m) => m.id === t.toId);
            const verb = from?.isSelf ? 'pay' : 'pays';
            return (
              <PersonRow
                key={`${t.fromId}-${t.toId}`}
                name={memberName(from)}
                tone={memberTone(g.members, t.fromId)}
                title={`${memberName(from)} ${verb} ${memberName(to)}`}
                amount={rupees(t.amountPaise)}
                onPress={() => {
                  setChoosing(false);
                  setSettle(t);
                }}
                accessibilityLabel={`${memberName(from)} ${verb} ${memberName(to)} ${rupees(t.amountPaise)}. Record this payment`}
                last={i === g.transfers.length - 1}
              />
            );
          })}
        </Card>
        {self && others && (
          <Button
            variant="text"
            label="Record a different payment"
            onPress={() => {
              setChoosing(false);
              recordPayment();
            }}
          />
        )}
      </BottomSheet>
      <SettleUpSheet group={g} draft={settle} onClose={() => setSettle(null)} />
    </Screen>
  );
}

function Activity({ group, onEdit }: { group: GroupDetail; onEdit: (expenseId: string) => void }) {
  const activity = useGroupActivity(group.id, { live: true });
  const removePayment = useDeletePayment(group.id);
  const today = istDateKey(new Date());
  const items = activity.data?.pages.flatMap((p) => p.items) ?? [];

  const openPayment = (item: GroupActivity) => {
    const line = activityLine(item, group.members);
    Alert.alert(line.title, `${rupees(item.amountPaise)} on ${dayLabel(item.day, today)}`, [
      { text: 'Close', style: 'cancel' },
      { text: 'Delete payment', style: 'destructive', onPress: () => removePayment.mutate(item.id, { onError: (e) => Alert.alert('Not deleted', errorMessage(e)) }) },
    ]);
  };

  return (
    <>
      <SectionLabel label="Activity" />
      {activity.isError && (
        <Text variant="secondary" tone="spend">
          {errorMessage(activity.error)}
        </Text>
      )}
      {activity.data && items.length === 0 && (
        <Text variant="secondary" tone="muted">
          No expenses yet. Tap Add expense to log the first one.
        </Text>
      )}
      {byDay(items).map(({ day, items: rows }) => (
        <View key={day}>
          <Text variant="label" tone="muted">
            {dayLabel(day, today).toUpperCase()}
          </Text>
          {rows.map((item) => {
            const line = activityLine(item, group.members);
            const avatarId = item.kind === 'expense' ? item.paidById : item.fromId;
            const who = group.members.find((m) => m.id === avatarId);
            return (
              <PersonRow
                key={item.id}
                name={memberName(who)}
                tone={memberTone(group.members, avatarId ?? '')}
                emoji={item.kind === 'payment' ? '↔' : undefined}
                title={line.title}
                subtitle={line.subtitle}
                layout="stacked"
                caption={line.caption}
                amount={line.paise > 0 ? rupees(line.paise) : undefined}
                amountTone={line.tone}
                divider={false}
                onPress={() => (item.kind === 'expense' ? onEdit(item.id) : openPayment(item))}
              />
            );
          })}
        </View>
      ))}
      {activity.hasNextPage && <Button variant="text" label="Show more" loading={activity.isFetchingNextPage} onPress={() => activity.fetchNextPage()} />}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  strip: { flexGrow: 0, marginHorizontal: -space.lg },
  chips: { gap: space.xs, paddingHorizontal: space.lg, alignItems: 'center' },
});
