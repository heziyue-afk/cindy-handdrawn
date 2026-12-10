import { useEffect, useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { WINDOW_NO_DRAG_STYLE } from '@/components/layout/windowDrag';
import { ChromeIconButton } from '@/components/title-bar/ChromeIconButton';
import { useCompanionLiveCatPreference } from '@/hooks/useCompanionLiveCatPreference';
import {
  useRightSidebarHost,
  type RightSidebarHostBridge,
} from '@/features/right-sidebar/lib/rightSidebarHostContext';
import { useRegisterContentHeader } from '../feature-context';
import { BotAddToGroupMenu } from './BotAddToGroupMenu';
import { BotAvatar } from './BotAvatar';
import { isLiveBlackCatAvatar } from './botAvatarIdentity';
import { companionPresenceKey, useIsCompanionVisibleInSidebar } from './companionSidebarVisibility';
import { miniKey, useMiniHeaderCat } from '../cc-agent/sidebar/miniRowStatus';
import { useCompanionLiveCatState } from './useCompanionLiveCatState';
import { BotChatContentActions } from './BotChatContentActions';
import { BotGlanceButton } from './BotGlancePopover';
import { preloadBotSettingsDrawer } from './botRoutePreload';
import { useBotProfiles } from './botStore';
import { useCompanionCloud } from './companionCloudStore';
import { useRemoteBots } from './useRemoteBots';

export interface BotChatIdentity {
  id: string;
  templateId?: string;
  deviceId?: string;
  deviceName?: string;
  sessionId?: string | null;
  name: string;
  avatar?: string | null;
  avatarColor?: string | null;
  canonicalChat?: boolean;
}

function useOpenBotSettings() {
  const navigate = useNavigate();
  const location = useLocation();
  return () => {
    const search = new URLSearchParams(location.search);
    search.set('settings', '1');
    navigate(`${location.pathname}?${search.toString()}`);
  };
}

function BotSessionActions({
  bot,
  rightSidebarHost,
}: {
  bot: BotChatIdentity;
  rightSidebarHost?: RightSidebarHostBridge | null;
}) {
  const { t } = useTranslation();
  const openSettings = useOpenBotSettings();
  const cloud = useCompanionCloud();
  const homeKnown =
    cloud.enabled &&
    cloud.actors.some((actor) => actor.externalId === bot.id && !!actor.homeDeviceId);
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1 text-[hsl(var(--titlebar-icon))]">
      {bot.canonicalChat && !bot.deviceId ? <BotAddToGroupMenu botId={bot.id} /> : null}
      {bot.sessionId ? (
        <BotGlanceButton bot={bot} cloudHome={homeKnown} rightSidebarHost={rightSidebarHost} />
      ) : null}
      <ChromeIconButton
        tooltip={t('bots.settings')}
        onClick={openSettings}
        onMouseEnter={preloadBotSettingsDrawer}
        onFocus={preloadBotSettingsDrawer}
        aria-label={t('bots.settings')}
        className="shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        style={WINDOW_NO_DRAG_STYLE}
      >
        <Settings2 size={15} aria-hidden />
      </ChromeIconButton>
    </div>
  );
}

export function BotSessionContentHeader({
  bot,
  showActions = true,
  rightSidebarHost,
}: {
  bot: BotChatIdentity;
  showActions?: boolean;
  rightSidebarHost?: RightSidebarHostBridge | null;
}) {
  const { t } = useTranslation();
  const openSettings = useOpenBotSettings();
  const localProfiles = useBotProfiles();
  const remoteBots = useRemoteBots();
  // Always overlay live roster identity (avatar/name/color) onto the route prop so the
  // header stays 100% in sync with the sidebar immediately after avatar edits or reconnects.
  const effectiveBot = useMemo<BotChatIdentity>(() => {
    const live = bot.deviceId
      ? remoteBots.find((candidate) => candidate.id === bot.id && candidate.deviceId === bot.deviceId)
      : localProfiles.find((candidate) => candidate.id === bot.id);
    if (!live) return bot;
    return {
      ...bot,
      name: live.name || bot.name,
      avatar: live.avatar !== undefined ? live.avatar : bot.avatar,
      avatarColor: live.avatarColor !== undefined ? live.avatarColor : bot.avatarColor,
    };
  }, [bot, localProfiles, remoteBots]);

  const liveCatState = useCompanionLiveCatState(effectiveBot);
  useMiniHeaderCat(effectiveBot.sessionId,effectiveBot.deviceId,liveCatState,effectiveBot.name);
  const { enabled: liveCatAllEnabled } = useCompanionLiveCatPreference();
  const isLiveCat = isLiveBlackCatAvatar(effectiveBot.avatar) || liveCatAllEnabled;
  const presenceKey = isLiveCat ? companionPresenceKey(effectiveBot.id, effectiveBot.deviceId) : undefined;
  const visibleInSidebar = useIsCompanionVisibleInSidebar(presenceKey);
  const showHeaderAvatar = !isLiveCat || !visibleInSidebar;

  // Smoothly glide the live cat into the header from the left when the sidebar collapses
  // or scrolls past the companion row, and unmount its WebGL2 canvas after collapsing back
  // so only ONE live black cat ever exists on screen at a time.
  const [headerCatMounted, setHeaderCatMounted] = useState(showHeaderAvatar);
  useEffect(() => {
    if (!isLiveCat) {
      setHeaderCatMounted(true);
      return;
    }
    if (showHeaderAvatar) {
      setHeaderCatMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setHeaderCatMounted(false), 210);
    return () => window.clearTimeout(timer);
  }, [isLiveCat, showHeaderAvatar]);

  return (
    <div
      data-testid="bot-session-content-header"
      className="flex h-full w-full min-w-0 items-center gap-1 pr-2"
    >
      {isLiveCat ? (
        <span
          data-testid="header-live-cat-slot"
          data-visible={showHeaderAvatar ? 'true' : 'false'}
          aria-hidden={!showHeaderAvatar || undefined}
          className={cn(
            'flex h-9 shrink-0 items-center overflow-hidden transition-[width,opacity,transform,padding] duration-[var(--motion-base,200ms)] ease-[var(--motion-ease-out)] motion-reduce:transition-none',
            showHeaderAvatar
              ? 'w-[36px] translate-x-0 scale-100 pl-1 opacity-100'
              : 'pointer-events-none w-0 -translate-x-3 scale-75 pl-0 opacity-0',
          )}
          style={WINDOW_NO_DRAG_STYLE}
        >
          {headerCatMounted ? (
            <BotAvatar bot={effectiveBot} size="sm" liveState={liveCatState} livePriority="high" interactive miniCatKey={effectiveBot.sessionId ? miniKey(effectiveBot.sessionId, effectiveBot.deviceId) : null} />
          ) : null}
        </span>
      ) : (
        <span className="flex shrink-0 items-center pl-1" style={WINDOW_NO_DRAG_STYLE}>
          <BotAvatar bot={effectiveBot} size="sm" liveState={liveCatState} livePriority="high" interactive miniCatKey={effectiveBot.sessionId ? miniKey(effectiveBot.sessionId, effectiveBot.deviceId) : null} />
        </span>
      )}
      <button
        type="button"
        onClick={openSettings}
        onMouseEnter={preloadBotSettingsDrawer}
        onFocus={preloadBotSettingsDrawer}
        title={effectiveBot.deviceName || t('bots.settings')}
        className="flex min-w-0 items-center gap-2 rounded-full px-2 py-1 text-13 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
        style={WINDOW_NO_DRAG_STYLE}
      >
        <span className="min-w-0 truncate">{effectiveBot.name}</span>
      </button>
      {showActions && <BotSessionActions bot={effectiveBot} rightSidebarHost={rightSidebarHost} />}
    </div>
  );
}

export function BotSessionContentHeaderRegistration(props: { bot: BotChatIdentity }) {
  const { bot } = props;
  const rightSidebarHost = useRightSidebarHost();
  const actionsInContent = window.electronAPI?.platform === 'win32';
  useRegisterContentHeader(useMemo(
    () => (
      <BotSessionContentHeader
        bot={bot}
        showActions={!actionsInContent}
        rightSidebarHost={rightSidebarHost}
      />
    ),
    [bot, actionsInContent, rightSidebarHost],
  ));
  return actionsInContent ? (
    <BotChatContentActions>
      <BotSessionActions bot={bot} rightSidebarHost={rightSidebarHost} />
    </BotChatContentActions>
  ) : null;
}
