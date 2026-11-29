import { create } from 'zustand';
import type { IncomeFrequency } from '@et/api-client';

export type FirstSource = 'sms' | 'statement' | 'manual';

interface OnboardingDraft {
  /** Whole rupees as typed; "" when skipped. */
  incomeDigits: string;
  frequency: IncomeFrequency | null;
  source: FirstSource | null;
  setIncome: (digits: string) => void;
  setFrequency: (frequency: IncomeFrequency) => void;
  setSource: (source: FirstSource) => void;
  skipIncome: () => void;
  reset: () => void;
}

const empty = { incomeDigits: '', frequency: null, source: null } as const;

/** Answers kept across the three steps until onboarding is finished. */
export const useOnboardingDraft = create<OnboardingDraft>((set) => ({
  ...empty,
  setIncome: (incomeDigits) => set({ incomeDigits }),
  setFrequency: (frequency) => set({ frequency }),
  setSource: (source) => set({ source }),
  skipIncome: () => set({ incomeDigits: '', frequency: null }),
  reset: () => set(empty),
}));

/** Where the app opens right after onboarding. */
export type Landing = 'Home' | 'Imports' | 'DataSources';

/**
 * Where the app opens right after onboarding: Imports for "Import a statement", Data sources
 * (with the SMS disclosure) for "Read bank SMS", else Home. Read once by the tabs.
 */
export const useLandingTab = create<{ tab: Landing; take: () => Landing; set: (tab: Landing) => void }>((set, get) => ({
  tab: 'Home',
  take: () => {
    const { tab } = get();
    set({ tab: 'Home' });
    return tab;
  },
  set: (tab) => set({ tab }),
}));
