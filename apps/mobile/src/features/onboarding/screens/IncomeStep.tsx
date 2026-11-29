import React from 'react';
import { StyleSheet } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AmountField } from '../../../components';
import { errorMessage } from '../../../lib';
import { space } from '../../../theme';
import { Button, ChipGroup, Text } from '../../../ui';
import { OnboardingFrame } from '../components/OnboardingFrame';
import { useOnboardingDraft } from '../draft';
import { useCompleteOnboarding } from '../hooks';
import { FREQUENCY_OPTIONS } from '../labels';
import type { OnboardingParamList } from '../OnboardingNavigator';

type Props = NativeStackScreenProps<OnboardingParamList, 'Income'>;

/** Step 3: monthly income and pay frequency, both skippable; either button finishes onboarding. */
export function IncomeStep({ navigation }: Props) {
  const { incomeDigits, frequency, setIncome, setFrequency, skipIncome } = useOnboardingDraft();
  const complete = useCompleteOnboarding();

  return (
    <OnboardingFrame
      step={3}
      title="What do you earn each month?"
      subtitle="Optional. It sets your daily allowance: what you can spend today and stay on track. You can change it later."
      onBack={navigation.goBack}
      footer={
        <>
          {complete.error && (
            <Text variant="secondary" tone="spend" accessibilityLiveRegion="polite">
              {errorMessage(complete.error)}
            </Text>
          )}
          <Button block label="Finish setup" disabled={incomeDigits === ''} loading={complete.isPending} onPress={() => complete.mutate()} />
          <Button
            variant="text"
            label="Skip and finish"
            disabled={complete.isPending}
            onPress={() => {
              skipIncome();
              complete.mutate();
            }}
          />
        </>
      }
    >
      <AmountField accessibilityLabel="Monthly income in rupees" value={incomeDigits} onChange={setIncome} />
      <Text variant="bodyStrong" style={styles.question}>
        How often are you paid?
      </Text>
      <ChipGroup accessibilityLabel="Pay frequency" options={FREQUENCY_OPTIONS} value={frequency} onChange={setFrequency} />
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  question: { marginTop: space.xs },
});
