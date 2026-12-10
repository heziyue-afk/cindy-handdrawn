import { generalSettings } from '@/components/settings/GeneralSettings.settings-search';
import { useHideBackgroundSilentTurns } from '@/hooks/useHideBackgroundSilentTurns';
import { additionalSettings } from '@/components/settings/AdditionalSettings.settings-search';
import { useSettingDefinition } from '@/components/settings/useSettingDefinition';
import { useBotTranslation } from './botPronounContext';
import { SettingsCard, SettingsRow, SettingsSection } from '@/components/ui/settings-rows';
import { Switch } from '@/components/ui/switch';
import { useBotReplyTargetPreference } from './useBotReplyTargetPreference';

export function BotsGlobalSettingsSection() {
  const { t } = useBotTranslation();
  const replySetting = useSettingDefinition(additionalSettings.botReplyTarget, t);
  const replyTarget = useBotReplyTargetPreference();
  const silentTurnSetting = useSettingDefinition(generalSettings.hideBackgroundSilentTurns, t);
  const silentTurns = useHideBackgroundSilentTurns();

  return (
    <SettingsSection title={t('bots.globalSettings.title')}>
      <SettingsCard>
        <SettingsRow
          {...replySetting.anchorProps}
          title={replySetting.title}
          hint={replySetting.description}
          trailing={
            <Switch {...replySetting.controlProps}
              aria-label={replySetting.title}
              className="shrink-0"
              checked={replyTarget.enabled}
              onCheckedChange={(value) => replyTarget.setEnabled(value === true)}
            />
          }
        />
        <SettingsRow
          {...silentTurnSetting.anchorProps}
          title={silentTurnSetting.title}
          trailing={
            <Switch {...silentTurnSetting.controlProps}
              aria-label={silentTurnSetting.title}
              className="shrink-0"
              checked={silentTurns.enabled}
              onCheckedChange={silentTurns.setEnabled}
            />
          }
        />
      </SettingsCard>
    </SettingsSection>
  );
}
