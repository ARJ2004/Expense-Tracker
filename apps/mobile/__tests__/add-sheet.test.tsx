import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const FOOD = { id: '00000000-0000-7000-8000-000000000001', name: 'Food & Dining', icon: 'food', color: 'chart2', isExpense: true, system: true };
const SALARY = { id: '00000000-0000-7000-8000-000000000009', name: 'Income', icon: 'income', color: 'chart1', isExpense: false, system: true };
const posts: Array<Record<string, unknown>> = [];
const deletes: string[] = [];
let failNext = false;

(globalThis as { fetch: unknown }).fetch = jest.fn(async (req: Request) => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const path = new URL(req.url).pathname;
  if (path === '/v1/categories') return json(200, { items: [FOOD, SALARY] });
  if (path === '/v1/accounts') return json(200, { items: [] });
  if (path === '/v1/transactions/recent-categories') return json(200, { ids: [] });
  if (path === '/v1/transactions' && req.method === 'POST') {
    const body = await req.json();
    posts.push(body);
    if (failNext) {
      failNext = false;
      throw new TypeError('Network request failed');
    }
    return json(201, { id: 't1', ...body, type: 'expense', merchantName: body.merchantName ?? null, note: null, categorySource: 'user', userEdited: false, category: FOOD, account: null, sources: [] });
  }
  if (path.startsWith('/v1/transactions/') && req.method === 'DELETE') {
    deletes.push(path.split('/').at(-1)!);
    return new Response(null, { status: 204 });
  }
  return json(404, { error: { code: 'NOT_FOUND', message: path } });
});

// Required after the fetch mock so openapi-fetch picks it up.
const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query');
const { AddTransactionSheet, useAddSheet } = require('../src/features/transactions') as typeof import('../src/features/transactions');
const { ThemeProvider } = require('../src/theme') as typeof import('../src/theme');
const { useSnackbar } = require('../src/lib') as typeof import('../src/lib');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

async function renderSheet(onSaved = jest.fn()) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } })}>
        <ThemeProvider>
          <AddTransactionSheet onView={onSaved} onImport={jest.fn()} />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  return onSaved;
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name: name === 'Save' ? /^Save/ : name }));

beforeEach(() => {
  posts.length = 0;
  deletes.length = 0;
  useSnackbar.setState({ current: null });
});

it('saves a ₹486.50 spend in paise with the picked category, then offers Undo and View', async () => {
  await act(async () => useAddSheet.getState().openNew());
  const onView = await renderSheet();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.getByRole('radio', { name: 'Spent' })).toBeTruthy();
  for (const k of ['4', '8', '6', 'Decimal point']) await press(k);
  expect(screen.getByRole('button', { name: 'Save ₹486' })).toBeTruthy();
  await press('5');
  await fireEvent.press(screen.getByRole('radio', { name: 'Food & Dining' }));
  await press('Add paid to');
  // The payee field replaces the keypad while typing; Done brings the keypad back.
  expect(screen.queryByRole('button', { name: '4' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Paid to'), 'Swiggy');
  await press('Done');
  expect(screen.getByRole('button', { name: 'Paid to, Swiggy' })).toBeTruthy();
  await press('Save ₹486.50');
  await waitFor(() => expect(useAddSheet.getState().visible).toBe(false));
  expect(posts[0]).toMatchObject({ amountPaise: 48_650, direction: 'debit', categoryId: FOOD.id, merchantName: 'Swiggy' });
  expect(posts[0]?.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);

  const snack = useSnackbar.getState().current!;
  expect(snack.message).toBe('₹486.50 · Food & Dining added');
  await act(async () => snack.secondary!.onPress());
  expect(onView).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
  await act(async () => snack.action!.onPress());
  await waitFor(() => expect(deletes).toEqual(['t1']));
});

it('retries a failed save with the same clientRequestId', async () => {
  await act(async () => useAddSheet.getState().openNew());
  await renderSheet();
  await press('7');
  failNext = true;
  await press('Save');
  await screen.findByText("Can't reach Altus. Check your connection.");
  await press('Save');
  await waitFor(() => expect(posts).toHaveLength(2));
  expect(posts[1]?.clientRequestId).toBe(posts[0]?.clientRequestId);
});

it('starts a new request id each time the sheet opens', async () => {
  await act(async () => useAddSheet.getState().openNew());
  const first = useAddSheet.getState().clientRequestId;
  await act(async () => useAddSheet.getState().openNew());
  expect(useAddSheet.getState().clientRequestId).not.toBe(first);
});

it('offers spend categories for Spent and the rest for Received', async () => {
  await act(async () => useAddSheet.getState().openNew());
  await renderSheet();
  expect(await screen.findByRole('radio', { name: 'Food & Dining' })).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Income' })).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Food & Dining' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Received' }));
  // The spend category it no longer shows is dropped, so it can't be saved unseen.
  expect(useAddSheet.getState().categoryId).toBeNull();
  expect(screen.getByRole('radio', { name: 'Income' })).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Food & Dining' })).toBeNull();
});
