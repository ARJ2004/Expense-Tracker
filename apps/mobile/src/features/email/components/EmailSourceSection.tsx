import React from 'react';
import { errorMessage } from '../../../lib';
import { Button, Card, ListRow, ProgressBar, SectionLabel, Text } from '../../../ui';
import { lastSyncLabel } from '../../sms/labels';
import { emailCaptureAvailable, openMailAlertSettings, turnOffEmail, useConnectGmail, useEmailSync, useMailAlertAccess } from '../hooks';
import { mailCoverageLabel, mailProgressLabel, mailSummary } from '../labels';
import { useEmailCapture } from '../store';

export interface EmailSourceSectionProps {
  /** "42 transactions", from the source counts the screen already loads. */
  transactions: string;
  /** Shows the full-screen disclosure, the only way to Google's consent page. */
  onTurnOn: () => void;
}

/** "Bank email" on Data sources: connect Gmail, see what it read, allow new mail alerts, turn it off. */
export function EmailSourceSection({ transactions, onTurnOn }: EmailSourceSectionProps) {
  const address = useEmailCapture((s) => s.address);
  const needsReconnect = useEmailCapture((s) => s.needsReconnect);
  const lastSyncMs = useEmailCapture((s) => s.lastSyncMs);
  const progress = useEmailCapture((s) => s.progress);
  const access = useMailAlertAccess();
  const sync = useEmailSync();
  const reconnect = useConnectGmail();

  if (!emailCaptureAvailable()) return null;

  if (!address) {
    return (
      <>
        <SectionLabel label="Bank email" />
        <Card>
          <Text variant="secondary" tone="muted">
            Off. Connect Gmail to add payments your bank emails you about, including small ones it sends no SMS for.
          </Text>
          <Button block label="Connect Gmail" onPress={onTurnOn} />
        </Card>
      </>
    );
  }

  const error = reconnect.error ?? (needsReconnect ? null : sync.error);
  return (
    <>
      <SectionLabel label="Bank email" />
      <Card>
        <Text variant="heading">{needsReconnect ? 'Connect Gmail again' : 'Reading bank emails'}</Text>
        <Text variant="secondary" tone="muted">
          {needsReconnect ? `Google stopped giving access to ${address}. Nothing is lost: Altus carries on from where it was.` : `${address} · ${lastSyncLabel(lastSyncMs)}.`}
        </Text>
        {progress && (
          <>
            <ProgressBar value={progress.total > 0 ? progress.read / progress.total : 0} accessibilityLabel="Reading your bank emails" />
            <Text variant="secondary" accessibilityLiveRegion="polite">
              {mailProgressLabel(progress)}
            </Text>
          </>
        )}
        {sync.isSuccess && !progress && !needsReconnect && (
          <Text variant="secondary" accessibilityLiveRegion="polite">
            {mailSummary(sync.data)}
          </Text>
        )}
        {__DEV__ && sync.isSuccess && !progress && (
          <Text variant="secondary" tone="muted">
            {mailCoverageLabel(sync.data)}
          </Text>
        )}
        {error && (
          <Text variant="secondary" tone="spend" accessibilityLiveRegion="polite">
            {errorMessage(error)}
          </Text>
        )}
        {needsReconnect ? (
          <Button
            block
            label="Connect again"
            loading={reconnect.isPending}
            onPress={() => reconnect.mutate(undefined, { onSuccess: (connected) => connected && sync.mutate() })}
          />
        ) : (
          <Button block variant="secondary" label="Check email now" loading={sync.isPending} onPress={() => sync.mutate()} />
        )}
      </Card>

      {!access && !needsReconnect && (
        <Card>
          <Text variant="heading">Add payments as the email arrives</Text>
          <Text variant="secondary" tone="muted">
            Right now Altus checks when you open it. Allow notification access and a new bank email in Gmail will wake it. It looks only at
            who a Gmail notification is from, and ignores every other app.
          </Text>
          <Text variant="secondary" tone="muted">
            If Android says the setting is restricted: open Settings → Apps → Altus, tap the three dots, choose “Allow restricted settings”,
            then come back.
          </Text>
          <Button block variant="secondary" label="Allow notification access" onPress={openMailAlertSettings} />
        </Card>
      )}

      <Card padding="rows">
        <ListRow label="Transactions" value={transactions} />
        <ListRow label="New mail alerts" value={access ? 'On' : 'Off'} valueTone={access ? 'accent' : 'muted'} onPress={openMailAlertSettings} />
        <ListRow label="Disconnect Gmail" tone="danger" onPress={() => void turnOffEmail()} last />
      </Card>
      {access && (
        <Text variant="secondary" tone="muted">
          Gmail shows no notification for mail it files under Updates. To hear about bank mail at once, open it in Gmail and move it to
          Primary. Otherwise Altus still checks every few hours.
        </Text>
      )}
    </>
  );
}
