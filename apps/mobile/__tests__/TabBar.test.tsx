import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootTabs } from '../src/navigation/RootTabs';
import { ThemeProvider } from '../src/theme';

jest.mock('../src/features/settings/hooks', () => ({
  useHealth: () => ({ isPending: false, isError: false, data: { version: '0.0.1' } }),
  useExportLedger: () => ({ isPending: false, mutate: jest.fn() }),
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function renderTabs() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <NavigationContainer>
            <RootTabs />
          </NavigationContainer>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

describe('RootTabs', () => {
  it('labels every tab and marks Home as selected first', async () => {
    await renderTabs();
    for (const name of ['Home', 'Transactions', 'Plan', 'Groups']) {
      expect(await screen.findByRole('tab', { name })).toBeTruthy();
    }
    // Each tab shows a caption under its icon; Transactions reads "Activity".
    for (const caption of ['Home', 'Activity', 'Plan', 'Groups']) expect(screen.getByText(caption)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add transaction' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Home' }).props.accessibilityState).toEqual({ selected: true });
  });

  it('switches to Plan, which links to budgets and the streak', async () => {
    await renderTabs();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Plan' }));
    expect(await screen.findByRole('header', { name: 'Plan' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Budgets/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Streak and badges/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Plan' }).props.accessibilityState).toEqual({ selected: true });
  });
});
