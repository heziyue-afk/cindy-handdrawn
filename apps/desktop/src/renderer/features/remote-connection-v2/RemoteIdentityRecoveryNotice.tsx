import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useRemoteConnectionV2 } from './useRemoteConnectionV2';

export function RemoteIdentityRecoveryNotice() {
  const { t } = useTranslation();
  const state = useRemoteConnectionV2();
  let message: string;
  if (state.localCredentialsUnreadable || (state.enabled && state.identityRefusedReason === 'identity-unreadable')) {
    message = state.onlyEncrypted
      ? 'settings.remoteControl.v2.unreadableCredentials.cardHintOnlyEncrypted'
      : 'settings.remoteControl.v2.unreadableCredentials.cardHint';
  } else if (state.enabled && state.identityRefused) {
    message = state.identityRefusedReason === 'reenrollment-approval'
      ? 'settings.remoteControl.v2.refusedNeedsApproval'
      : 'settings.remoteControl.v2.refused';
  } else if (state.removed && !state.enabled) {
    message = 'settings.remoteControl.v2.removedOff';
  } else {
    return null;
  }

  return (
    <div className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
      <p>{t(message)}</p>
      <Link className="underline" to="/settings?tab=remote-control">{t('ccAgent.remoteSession.openRemoteSettings')}</Link>
    </div>
  );
}
