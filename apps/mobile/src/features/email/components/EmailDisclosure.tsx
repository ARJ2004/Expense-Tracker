import React from 'react';
import { PermissionExplainer } from '../../../components';
import { errorMessage } from '../../../lib';
import { Screen } from '../../../ui';
import { useConnectGmail, useEmailSync } from '../hooks';
import { EMAIL_DISCLOSURE } from '../labels';

export interface EmailDisclosureProps {
  /** Connected, or the person chose not to. */
  onClose: () => void;
}

/** The full-screen explanation before Google's consent page; its button is the only way there. */
export function EmailDisclosure({ onClose }: EmailDisclosureProps) {
  const connect = useConnectGmail();
  const sync = useEmailSync();
  const allow = () =>
    connect.mutate(undefined, {
      onSuccess: (connected) => {
        if (!connected) return;
        sync.mutate();
        onClose();
      },
    });
  return (
    <Screen scroll={false}>
      <PermissionExplainer
        icon="mail"
        title={EMAIL_DISCLOSURE.title}
        points={EMAIL_DISCLOSURE.points}
        never={EMAIL_DISCLOSURE.never}
        allowLabel="Choose a Gmail account"
        onAllow={allow}
        onDecline={onClose}
        loading={connect.isPending}
        error={connect.isError ? errorMessage(connect.error) : connect.data === false ? 'Email stays off. You can connect it any time.' : null}
        onBack={onClose}
      />
    </Screen>
  );
}
