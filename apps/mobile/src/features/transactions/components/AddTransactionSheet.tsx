import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { Category, Direction, TransactionDetail } from '@et/api-client';
import { formatINR, formatISTRelative, toPaise } from '@et/domain';
import { AmountEntry, AmountKeypad, CategoryPicker, isPositiveAmount } from '../../../components';
import { errorMessage, showSnackbar } from '../../../lib';
import { space } from '../../../theme';
import { BottomSheet, Button, Chip, SegmentedControl, Text } from '../../../ui';
import { accountName, useAccounts } from '../../accounts';
import { useCategories } from '../../categories';
import { useAddSheet } from '../add-sheet';
import { useCreateTransaction, useDeleteTransaction, useRecentCategoryIds, useUpdateTransaction } from '../hooks';
import { pickWhen } from '../pick-when';
import { AccountPicker } from './AccountPicker';
import { CategoryStrip } from './CategoryStrip';
import { DetailChip } from './DetailChip';
import { FieldRow } from './FieldRow';

const DIRECTIONS = [
  { value: 'debit', label: 'Spent' },
  { value: 'credit', label: 'Received' },
] as const;

/** Recently picked categories first, then the rest in their usual order. */
function orderCategories(all: readonly Category[], recentIds: readonly string[]): Category[] {
  const rank = new Map(recentIds.map((id, i) => [id, i]));
  return [...all].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
}

export interface AddTransactionSheetProps {
  /** The snackbar's View: opens the saved transaction. */
  onView: (txn: TransactionDetail) => void;
  /** "Import a statement": the sheet closes and Imports opens. */
  onImport: () => void;
}

type Typing = 'merchant' | 'note' | null;

/**
 * Add / Edit transaction, sized to fit one screen: Spent or Received, the amount, four recent
 * categories, the details as chips, and the keypad right above Save. Typing a payee or note swaps
 * the keypad for that field, so two keyboards never share the sheet. Saving closes the sheet and
 * shows a snackbar (Undo · View) instead of opening another screen.
 */
export function AddTransactionSheet({ onView, onImport }: AddTransactionSheetProps) {
  const draft = useAddSheet();
  const categories = useCategories();
  const recent = useRecentCategoryIds();
  const accounts = useAccounts();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const saving = create.isPending || update.isPending;
  const error = create.error ?? update.error;
  const [pickingAccount, setPickingAccount] = useState(false);
  const [pickingCategory, setPickingCategory] = useState(false);
  const [typing, setTyping] = useState<Typing>(null);

  const ordered = useMemo(() => orderCategories(categories.data ?? [], recent.data ?? []), [categories.data, recent.data]);
  // Shortcuts follow the direction: spend categories for Spent, the rest for Received. More shows all.
  const shortcuts = useMemo(() => ordered.filter((c) => c.isExpense === (draft.direction === 'debit')), [ordered, draft.direction]);
  const account = accounts.data?.find((a) => a.id === draft.accountId);
  const valid = isPositiveAmount(draft.amount);
  const payeeLabel = draft.direction === 'credit' ? 'Received from' : 'Paid to';

  // A spend category can't stay picked on money received (or the reverse): it would save unseen.
  const switchDirection = (direction: Direction) => {
    const picked = categories.data?.find((c) => c.id === draft.categoryId);
    const fits = !picked || picked.isExpense === (direction === 'debit');
    draft.set(fits ? { direction } : { direction, categoryId: null });
  };

  const close = () => {
    setTyping(null);
    draft.close();
  };

  const save = () => {
    const common = {
      amountPaise: toPaise(draft.amount),
      direction: draft.direction,
      occurredAt: draft.occurredAt,
      ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
    };
    if (draft.editId) {
      update.mutate(
        { id: draft.editId, body: { ...common, accountId: draft.accountId, merchantName: draft.merchantName, note: draft.note } },
        {
          onSuccess: () => {
            close();
            showSnackbar({ message: 'Changes saved' });
          },
        },
      );
      return;
    }
    create.mutate(
      {
        ...common,
        clientRequestId: draft.clientRequestId,
        ...(draft.accountId ? { accountId: draft.accountId } : {}),
        ...(draft.merchantName.trim() ? { merchantName: draft.merchantName } : {}),
        ...(draft.note.trim() ? { note: draft.note } : {}),
      },
      {
        onSuccess: (txn) => {
          close();
          showSnackbar({
            message: `${formatINR(txn.amountPaise, { decimals: 'auto' })} · ${txn.category.name} added`,
            action: { label: 'Undo', onPress: () => remove.mutate(txn.id, { onError: (e) => showSnackbar({ message: `Not undone: ${errorMessage(e)}` }) }) },
            secondary: { label: 'View', onPress: () => onView(txn) },
          });
        },
      },
    );
  };

  // "486." is mid-typing: label it as 486 rather than parsing the dangling point.
  const amountLabel = valid ? formatINR(toPaise(draft.amount.replace(/\.$/, '')), { decimals: 'auto' }) : '';

  return (
    <BottomSheet visible={draft.visible} onClose={close} title={draft.editId ? 'Edit transaction' : 'Add transaction'} height="tall">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} style={styles.scroll}>
        {!draft.editId && (
          <View style={styles.modes} accessibilityRole="radiogroup" accessibilityLabel="How to add">
            <Chip label="By hand" selected />
            <Chip
              asButton
              label="Import a statement"
              onPress={() => {
                close();
                onImport();
              }}
            />
          </View>
        )}
        <SegmentedControl accessibilityLabel="Spent or received" options={DIRECTIONS} value={draft.direction} onChange={switchDirection} />
        <AmountEntry value={draft.amount} />
        <CategoryStrip categories={shortcuts} value={draft.categoryId} onChange={(categoryId) => draft.set({ categoryId })} onMore={() => setPickingCategory(true)} />
        <View style={styles.chips}>
          <DetailChip
            label={account ? accountName(account) : 'No account'}
            accessibilityLabel={`Account, ${account ? accountName(account) : 'none'}`}
            onPress={() => setPickingAccount(true)}
          />
          <DetailChip
            label={formatISTRelative(new Date(draft.occurredAt))}
            accessibilityLabel={`When, ${formatISTRelative(new Date(draft.occurredAt))}`}
            onPress={() => pickWhen(draft.occurredAt, (occurredAt) => draft.set({ occurredAt }))}
          />
          <DetailChip
            label={draft.merchantName.trim() || `+ ${payeeLabel}`}
            accessibilityLabel={draft.merchantName.trim() ? `${payeeLabel}, ${draft.merchantName}` : `Add ${payeeLabel.toLowerCase()}`}
            empty={!draft.merchantName.trim()}
            onPress={() => setTyping('merchant')}
          />
          <DetailChip
            label={draft.note.trim() || '+ Note'}
            accessibilityLabel={draft.note.trim() ? `Note, ${draft.note}` : 'Add a note'}
            empty={!draft.note.trim()}
            onPress={() => setTyping('note')}
          />
        </View>
        {typing === 'merchant' && (
          <FieldRow label={payeeLabel} placeholder="Optional" value={draft.merchantName} onChangeText={(merchantName) => draft.set({ merchantName })} maxLength={80} autoFocus last />
        )}
        {typing === 'note' && (
          <FieldRow label="Note" placeholder="Optional" value={draft.note} onChangeText={(note) => draft.set({ note })} maxLength={200} autoFocus last />
        )}
        {typing ? (
          <Button variant="secondary" label="Done" onPress={() => setTyping(null)} />
        ) : (
          <AmountKeypad value={draft.amount} onChange={(amount) => draft.set({ amount })} />
        )}
      </ScrollView>
      {error && (
        <Text variant="secondary" tone="spend" accessibilityLiveRegion="polite">
          {errorMessage(error)}
        </Text>
      )}
      <Button block label={amountLabel ? `Save ${amountLabel}` : 'Save'} disabled={!valid} loading={saving} onPress={save} />
      <AccountPicker visible={pickingAccount} value={draft.accountId} onSelect={(accountId) => draft.set({ accountId })} onClose={() => setPickingAccount(false)} />
      <CategoryPicker
        visible={pickingCategory}
        categories={categories.data ?? []}
        value={draft.categoryId}
        onSelect={(categoryId) => {
          draft.set({ categoryId });
          setPickingCategory(false);
        }}
        onClose={() => setPickingCategory(false)}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: space.sm },
  modes: { flexDirection: 'row', gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
