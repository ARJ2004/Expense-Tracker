import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { formatINR, formatISTDateTime } from '@et/domain';
import { AmountText, CategoryPicker, MerchantAvatar, SourceList } from '../../../components';
import { ApiError, errorMessage, showSnackbar, type MainStackParamList } from '../../../lib';
import { space, useTheme } from '../../../theme';
import { Button, Card, EmptyState, ListRow, Screen, Text, TopBar } from '../../../ui';
import { accountName } from '../../accounts';
import { useCategories } from '../../categories';
import { useAddSheet } from '../add-sheet';
import { useDeleteTransaction, useRecategorize, useRestoreTransaction, useTransaction, useUpdateTransaction } from '../hooks';
import { pickWhen } from '../pick-when';
import { AccountPicker } from '../components/AccountPicker';

type Props = NativeStackScreenProps<MainStackParamList, 'TransactionDetail'>;

/** Shown only when the type says more than Spent / Received does. */
const OTHER_TYPES: Record<string, string | undefined> = {
  refund: 'Refund',
  transfer: 'Transfer',
  atm_withdrawal: 'ATM withdrawal',
  cash_deposit: 'Cash deposit',
};

/**
 * Transaction detail: who and how much, then one row per fact, each opening its own picker
 * (category, account, date) or the edit sheet (payee, amount, note). Delete is immediate, with Undo.
 */
export function TransactionDetailScreen({ route, navigation }: Props) {
  const { colors } = useTheme();
  const { id } = route.params;
  const txn = useTransaction(id);
  const categories = useCategories();
  const recategorize = useRecategorize();
  const remove = useDeleteTransaction();
  const openEdit = useAddSheet((s) => s.openEdit);
  const [picking, setPicking] = useState(false);
  const [applyToAll, setApplyToAll] = useState(true);
  const [pickingAccount, setPickingAccount] = useState(false);
  const update = useUpdateTransaction();
  const restore = useRestoreTransaction();

  if (txn.isPending) {
    return (
      <Screen>
        <TopBar title="Transaction" onBack={navigation.goBack} />
        <ActivityIndicator color={colors.accent} accessibilityLabel="Loading" />
      </Screen>
    );
  }
  if (txn.isError) {
    const gone = txn.error instanceof ApiError && txn.error.code === 'NOT_FOUND';
    return (
      <Screen>
        <TopBar title="Transaction" onBack={navigation.goBack} />
        <EmptyState
          title={gone ? 'This transaction is gone' : "Couldn't load this transaction"}
          message={gone ? 'It was deleted.' : errorMessage(txn.error)}
          actions={[{ label: gone ? 'Back' : 'Try again', onPress: gone ? navigation.goBack : () => txn.refetch() }]}
        />
      </Screen>
    );
  }

  const t = txn.data;
  const title = t.merchantName ?? t.category.name;
  const spent = t.direction === 'debit';
  const needsCategory = spent && t.categorySource === 'default';
  const patch = (body: { accountId?: string | null; occurredAt?: string }) =>
    update.mutate({ id, body }, { onError: (e) => showSnackbar({ message: `Not saved: ${errorMessage(e)}` }) });
  const deleteNow = () =>
    remove.mutate(id, {
      onSuccess: () => {
        navigation.goBack();
        showSnackbar({
          message: `${title} deleted`,
          action: { label: 'Undo', onPress: () => restore.mutate(id, { onError: (e) => showSnackbar({ message: `Not undone: ${errorMessage(e)}` }) }) },
        });
      },
      onError: (e) => showSnackbar({ message: `Not deleted: ${errorMessage(e)}` }),
    });

  return (
    <Screen>
      <TopBar title={spent ? 'Spent' : 'Received'} onBack={navigation.goBack} />
      <View style={styles.hero}>
        <MerchantAvatar name={title} size="lg" />
        <Text variant="heading">{title}</Text>
        <AmountText paise={t.amountPaise} direction={t.direction} variant="hero" decimals="always" />
      </View>
      <Card padding="rows">
        <ListRow
          variant="detail"
          label="Category"
          value={needsCategory ? 'Other · pick one' : t.category.name}
          valueTone={needsCategory ? 'accent' : undefined}
          onPress={() => setPicking(true)}
        />
        <ListRow variant="detail" label="Account" value={t.account ? accountName(t.account) : 'No account'} onPress={() => setPickingAccount(true)} />
        <ListRow variant="detail" label="Date" value={formatISTDateTime(new Date(t.occurredAt))} onPress={() => pickWhen(t.occurredAt, (occurredAt) => patch({ occurredAt }))} />
        <ListRow variant="detail" label={spent ? 'Paid to' : 'Received from'} value={t.merchantName ?? 'Add'} valueTone={t.merchantName ? undefined : 'accent'} onPress={() => openEdit(t)} />
        <ListRow variant="detail" label="Amount" value={formatINR(t.amountPaise, { symbol: false })} onPress={() => openEdit(t)} />
        {OTHER_TYPES[t.type] && <ListRow variant="detail" label="Type" value={OTHER_TYPES[t.type]} />}
        <ListRow variant="detail" label="Note" value={t.note ?? 'Add a note'} valueTone={t.note ? undefined : 'accent'} onPress={() => openEdit(t)} last />
      </Card>
      <SourceList sources={t.sources} />
      {recategorize.error && (
        <Text variant="secondary" tone="spend">
          {errorMessage(recategorize.error)}
        </Text>
      )}
      {recategorize.data && recategorize.data.updatedCount > 0 && (
        <Text variant="secondary" tone="muted" accessibilityLiveRegion="polite">
          {`Also moved ${recategorize.data.updatedCount} other ${title} ${recategorize.data.updatedCount === 1 ? 'transaction' : 'transactions'}.`}
        </Text>
      )}
      <Button variant="text" label={remove.isPending ? 'Deleting…' : 'Delete transaction'} disabled={remove.isPending} onPress={deleteNow} />
      <CategoryPicker
        visible={picking}
        categories={categories.data ?? []}
        value={t.category.id}
        onClose={() => setPicking(false)}
        applyToAll={t.merchantName ? { merchant: t.merchantName, value: applyToAll, onChange: setApplyToAll } : undefined}
        onSelect={(categoryId) => {
          setPicking(false);
          const applyToMerchant = Boolean(t.merchantName) && applyToAll;
          // Same category still counts with "apply to all": it fixes the merchant's other rows.
          if (categoryId !== t.category.id || applyToMerchant || needsCategory) recategorize.mutate({ id, categoryId, applyToMerchant });
        }}
      />
      <AccountPicker visible={pickingAccount} value={t.account?.id ?? null} onSelect={(accountId) => patch({ accountId })} onClose={() => setPickingAccount(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.xs, paddingTop: space.md, paddingBottom: space.xs },
});
