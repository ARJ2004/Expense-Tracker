import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button } from '../../../ui';
import { smsCaptureAvailable } from '../../sms';
import { OnboardingFrame } from '../components/OnboardingFrame';
import { SourceOption } from '../components/SourceOption';
import { useOnboardingDraft } from '../draft';
import type { OnboardingParamList } from '../OnboardingNavigator';

type Props = NativeStackScreenProps<OnboardingParamList, 'Source'>;

/** Step 1: how spends will arrive. Bank SMS leads where the phone can read it. */
export function SourceStep({ navigation }: Props) {
  const { source, setSource } = useOnboardingDraft();
  const sms = smsCaptureAvailable();

  return (
    <OnboardingFrame
      step={1}
      title="How should your spends come in?"
      subtitle="Pick one to start. You can add the others any time in Data sources."
      footer={<Button block label="Continue" disabled={!source} onPress={() => navigation.navigate('Accounts')} />}
    >
      {sms && (
        <SourceOption
          title="Read bank SMS"
          badge="Recommended"
          description="UPI and card spends appear on their own. Only messages from banks are read, on this phone."
          selected={source === 'sms'}
          onPress={() => setSource('sms')}
        />
      )}
      <SourceOption
        title="Import a statement"
        description="Upload a CSV, Excel or PDF statement from your bank. Good for past months."
        selected={source === 'statement'}
        onPress={() => setSource('statement')}
      />
      <SourceOption
        title="Add by hand"
        description="Type in spends and income as they happen, for cash and anything else."
        selected={source === 'manual'}
        onPress={() => setSource('manual')}
      />
    </OnboardingFrame>
  );
}
