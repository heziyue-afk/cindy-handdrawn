import { Tip } from '@/components/ui/tooltip';
import { useCompanionLiveCatPreference } from '@/hooks/useCompanionLiveCatPreference';
import { useStableTranslation as useTranslation } from '@/hooks/useStableTranslation';
import { BotAvatar } from './BotAvatar';
import { resolveLiveCatAccent } from './botAvatarIdentity';
import type { TaskBotIdentity } from './botFollowScopes';
import { CindyCatPawMark } from './CindyCatPawMark';

export { useSessionFollowers } from './botFollowScopes';

/**
 * 普通任务行上的创建者／跟进者：优先显示创建者的 14px 头像，归档后仍保留。
 * 动态黑猫伙伴在普通对话列表里只显示静态极简猫爪标记，避免一竖排动态猫头造成视觉噪音。
 * 悬停区分创建与跟进关系。没有伙伴归属时不占位。
 * 行组件用 `useSessionFollowers(session)` 取伙伴列表,自己决定要不要为标记让位。
 */
export function BotFollowMark({ followers }: { followers: readonly TaskBotIdentity[] }) {
  const { t, i18n } = useTranslation();
  const { enabled: liveCatAllEnabled } = useCompanionLiveCatPreference();
  const first = followers[0];
  if (!first) return null;
  const formatter = new Intl.ListFormat(i18n.language, { style: 'long', type: 'conjunction' });
  const creators = followers.filter(bot => bot.taskRelation === 'created');
  const owners = followers.filter(bot => bot.taskRelation === 'owned');
  const responsible = followers.filter(bot => !bot.taskRelation);
  const label = [
    owners.length ? t('bots.workbench.ownedMark', { names: formatter.format(owners.map(bot => bot.name)) }) : '',
    creators.length ? t('bots.workbench.createdMark', { names: formatter.format(creators.map(bot => bot.name)) }) : '',
    responsible.length ? t('bots.workbench.followingMark', { names: formatter.format(responsible.map(bot => bot.name)) }) : '',
  ].filter(Boolean).join('\n');
  const liveAccent = resolveLiveCatAccent(first.avatar);
  const showPawMark = liveAccent !== null || liveCatAllEnabled;
  return (
    <Tip text={label}>
      <span role="img" aria-label={label} className="inline-flex shrink-0 items-center justify-center" data-testid="bot-follow-mark">
        {showPawMark ? (
          <CindyCatPawMark
            size={14}
            accent={liveAccent ?? 'red'}
            className={liveAccent === 'pink' ? undefined : 'text-[var(--text-primary)] opacity-80'}
          />
        ) : (
          <BotAvatar bot={first} size="xs" className="h-3.5 w-3.5 text-10" />
        )}
      </span>
    </Tip>
  );
}
