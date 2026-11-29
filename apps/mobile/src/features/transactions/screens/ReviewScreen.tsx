import React, { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TransactionSummary } from '@et/api-client';
import { formatISTRelative, SYSTEM_CATEGORIES } from '@et/domain';
import { CategoryPicker, CategoryPickRow } from '../../../components';
import { errorMessage, showSnackbar, type MainStackParamList } from '../../../lib';
import { useTheme } from '../../../theme';
import { Button, Card, EmptyState, ListRow, Screen, Text, TopBar } from '../../../ui';
import { useCategories } from '../../categories';
import { useSmsCapture } from '../../sms';
import { useLedger, useRecategorize, useRecentCategoryIds } from '../hooks';

type Props = NativeStackScreenProps<MainStackParamList, 'Review'>;

const QUICK = 3;
const DEFAULT_QUICK = ['shopping', 'food_dining', 'groceries'].map((key) => SYSTEM_CATEGORIES.find((c) => c.key === key)!.id);
const FILTERS = { needsCategory: true } as const;

/**
 * Home's "To review": every spend still in Other, one tap each, plus SMS from senders Altus
 * doesn't know yet. A pick also teaches the merchant, so its next spends land on their own.
 */
export function ReviewScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const ledger = useLedger(FILTERS);
  const categories = useCategories();
  const recentIds = useRecentCategoryIds();
  const recategorize = useRecategorize();
  const heldSenders = useSmsCapture((s) => Object.keys(s.held).length);
  const [pickingFor, setPickingFor] = useState<TransactionSummary | null>(null);

  const rows = useMemo(() => ledger.data?.pages.flatMap((p) => p.items) ?? [], [ledger.data]);
  const quick = useMemo(() => {
    const ids = [...(recentIds.data ?? []), ...DEFAULT_QUICK].filter((id, i, all) => all.indexOf(id) === i).slice(0, QUICK);
    return ids.map((id) => categories.data?.find((c) => c.id === id)).filter((c) => c !== undefined);
  }, [recentIds.data, categories.data]);

  const choose = (row: TransactionSummary, categoryId: string) =>
    recategorize.mutate(
      { id: row.id, categoryId, applyToMerchant: Boolean(row.merchantName) },
      { onError: (e) => showSnackbar({ message: `Not saved: ${errorMessage(e)}` }) },
    );

  const empty = !ledger.isPending && rows.length === 0 && heldSenders === 0;

  return (
    <Screen>
      <TopBar title="To review" onBack={navigation.goBack} />
      {heldSenders > 0 && (
        <Card padding="rows">
          <ListRow
            label={heldSenders === 1 ? 'SMS from a new sender' : `SMS from ${heldSenders} new senders`}
            value="Confirm"
            valueTone="accent"
            onPress={() => navigation.navigate('DataSources')}
            last
          />
        </Card>
      )}
      {ledger.isPending && <ActivityIndicator color={colors.accent} accessibilityLabel="Loading" />}
      {ledger.isError && <EmptyState title="Couldn't load these" message={errorMessage(ledger.error)} actions={[{ label: 'Try again', onPress: () => ledger.refetch() }]} />}
      {empty && <EmptyState title="All sorted" message="Every spend has a category. New ones that need you will show up here." actions={[{ label: 'Back', onPress: navigation.goBack }]} />}
      {rows.length > 0 && (
        <>
          <Text variant="secondary" tone="muted">
            Pick a category for each. Altus remembers it for the merchant.
          </Text>
          <View>
            {rows.map((row) => (
              <CategoryPickRow
                key={row.id}
                title={row.merchantName ?? 'Unknown merchant'}
                subtitle={formatISTRelative(new Date(row.occurredAt))}
                amountPaise={row.amountPaise}
                quick={quick}
                chosen={null}
                onChoose={(cid) => choose(row, cid)}
                onMore={() => setPickingFor(row)}
              />
            ))}
          </View>
          {ledger.hasNextPage && <Button variant="text" label="Show more" loading={ledger.isFetchingNextPage} onPress={() => ledger.fetchNextPage()} />}
        </>
      )}
      <CategoryPicker
        visible={pickingFor !== null}
        categories={categories.data ?? []}
        value={null}
        onSelect={(cid) => {
          if (pickingFor) choose(pickingFor, cid);
          setPickingFor(null);
        }}
        onClose={() => setPickingFor(null)}
      />
    </Screen>
  );
}
