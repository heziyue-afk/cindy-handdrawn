import { TEAMMATE_AVATAR } from '@cindy/maker-shared/teammate-status';
import { rewriteToRemoteMediaOrigin } from '@/../shared/remoteMediaUrl';
import { useEffect, useRef, useState } from 'react';

import cindyPresetAvatar from '@/assets/bot-presets/cindy.png';
import dashPresetAvatar from '../../../../resources/legacy-teammate-avatars/dash.png';
import liziPresetAvatar from '../../../../resources/legacy-teammate-avatars/lizi.png';
import { cn } from '@/lib/utils';
import { isManagedBotAvatarUrl, isSingleBotAvatarGrapheme } from '../../../shared/botAvatarValue';
import {
  BOT_AVATAR_HUES,
  botAvatarHueForSeed,
  botAvatarInitial,
  normalizeBotAvatarHue,
  type BotAvatarHue,
} from '../../../shared/botAvatarHue';
import {
  CINDY_AVATAR_SCHEME_PREFIX,
  LIVE_BLACK_CAT_AVATAR,
  LIVE_PINK_CAT_AVATAR,
  isCindyAvatarSentinel,
  isLiveBlackCatAvatar,
  isLivePinkCatAvatar,
  resolveLiveCatAccent,
  type LiveCatAccent,
} from './botAvatarIdentity';
import { useCachedCompanionAvatar, type CompanionAvatarSource } from './companionAvatarCache';
import { miniKey, useMiniHeaderCat } from '../cc-agent/sidebar/miniRowStatus';
import { useDesktopCatAway } from './desktopCatHome';
import type { CompanionCatState } from './companionCatState';
import { useReportSidebarCompanionVisibility } from './companionSidebarVisibility';
import { useIsDarkMode } from '@/components/markdown/useIsDarkMode';
import { CindyCatSdfPet, CindyCatStaticSvg } from '@/features/cc-agent/CindyCatSdfPet';
import { useCompanionLiveCatPreference } from '@/hooks/useCompanionLiveCatPreference';

export {
  CINDY_AVATAR_SCHEME_PREFIX,
  LIVE_BLACK_CAT_AVATAR,
  LIVE_PINK_CAT_AVATAR,
  isCindyAvatarSentinel,
  isLiveBlackCatAvatar,
  isLivePinkCatAvatar,
  resolveLiveCatAccent,
  type LiveCatAccent,
};
export { BOT_AVATAR_HUES, botAvatarHueForSeed, botAvatarInitial, normalizeBotAvatarHue, type BotAvatarHue };

const HUE_TOKENS: Record<BotAvatarHue, string> = {
  red: 'var(--bot-avatar-red-bg)',
  orange: 'var(--bot-avatar-orange-bg)',
  amber: 'var(--bot-avatar-amber-bg)',
  green: 'var(--bot-avatar-green-bg)',
  teal: 'var(--bot-avatar-teal-bg)',
  blue: 'var(--bot-avatar-blue-bg)',
  violet: 'var(--bot-avatar-violet-bg)',
  pink: 'var(--bot-avatar-pink-bg)',
  graphite: 'var(--bot-avatar-graphite-bg)',
};

const BUNDLED_AVATAR_BY_SENTINEL: Readonly<Record<string, string>> = {
  'cindy://avatar/preset/cindy': cindyPresetAvatar,
  'cindy://avatar/preset/dash': dashPresetAvatar,
  'cindy://avatar/preset/lizi': liziPresetAvatar,
};

const GLYPH_FONT_SIZE = 'clamp(10px, 1em, 55cqmin)';

const SIZE_CLASSES = {
  xs: 'h-5 w-5 text-11',
  sm: 'h-7 w-7 text-14',
  md: 'h-10 w-10 text-20',
  row: 'h-11 w-11 text-20',
  strip: 'h-9 w-9 text-18',
  lg: 'h-14 w-14 text-28',
  xl: 'h-16 w-16 text-28',
} as const;

export type BotAvatarSize = keyof typeof SIZE_CLASSES;

export interface BotAvatarAssignment {
  hue: BotAvatarHue;
  emoji: string;
}

export function botAvatarAssignment(seed: string): BotAvatarAssignment {
  return { hue: botAvatarHueForSeed(seed), emoji: '' };
}

export function botAvatarHueToken(value: string | null | undefined): string {
  return HUE_TOKENS[normalizeBotAvatarHue(value)];
}

const LIVE_CAT_SIZE_PX: Record<BotAvatarSize, number> = {
  xs: 24,
  sm: 30,
  strip: 38,
  md: 44,
  row: 44,
  lg: 56,
  xl: 64,
};

export interface BotAvatarProps {
  miniSessionId?: string | null;
  /** Identity of this live cat for the desktop-cat hand-off when no `miniSessionId` is given. */
  miniCatKey?: string | null;
  bot: { avatarUrl?: string | null; deviceId?: string; name: string; avatar?: string | null; avatarColor?: string | null };
  size?: BotAvatarSize;
  className?: string;
  /** When provided, supplies the companion's live state to the SDF Cindy Black Cat (when active). */
  liveState?: CompanionCatState;
  /** Allow click/double-click/triple-click/drag tricks directly on the live cat avatar. */
  interactive?: boolean;
  /** Slot priority when many live black cat instances are mounted concurrently. */
  livePriority?: 'high' | 'normal';
  /** When set on a sidebar avatar, reports viewport/collapse visibility so the chat header avoids rendering a duplicate live cat. */
  sidebarPresenceKey?: string;
}

export function BotAvatar({ bot, size = 'md', className, liveState, interactive, livePriority, sidebarPresenceKey, miniSessionId, miniCatKey }: BotAvatarProps) {
  useMiniHeaderCat(liveState ? miniSessionId : null, bot.deviceId, liveState ?? 'idle', bot.name);
  const deskKey = liveState === undefined ? null : miniCatKey ?? (miniSessionId ? miniKey(miniSessionId, bot.deviceId) : null);
  const onDesktop = useDesktopCatAway(deskKey);
  const { enabled: liveCatAllEnabled } = useCompanionLiveCatPreference();
  const isDark = useIsDarkMode();
  const rootRef = useRef<HTMLSpanElement>(null);
  const emoji = (bot.avatar ?? '').trim();
  const liveAccent = resolveLiveCatAccent(emoji);
  const isLiveCatAvatar = liveAccent !== null;
  const resolvedAccent: LiveCatAccent = liveAccent ?? 'red';
  // Only mount animated WebGL2 <CindyCatSdfPet> on real companion live surfaces that pass `liveState`
  // (sidebar companion rows, top chat header, glance popover). Incidental avatars without `liveState`
  // (e.g. message bubbles, filter dropdowns, profile headers) render the lightweight static black-cat SVG
  // with zero WebGL2 contexts so the sidebar/header live cats never face slot contention or visual noise.
  const renderAnimatedLiveCat = liveState !== undefined && (isLiveCatAvatar || liveCatAllEnabled);
  const renderStaticCat = !renderAnimatedLiveCat && isLiveCatAvatar;
  useReportSidebarCompanionVisibility(renderAnimatedLiveCat ? sidebarPresenceKey : undefined, rootRef);
  const bundledArtwork = BUNDLED_AVATAR_BY_SENTINEL[emoji.toLowerCase()] ?? null;
  const publicArtwork = [bot.avatarUrl, emoji].find((value) => value?.startsWith('https://')) ?? null;
  const remoteManaged = !publicArtwork && !bundledArtwork && !!bot.deviceId && isManagedBotAvatarUrl(emoji);
  const cacheSource: CompanionAvatarSource | null = publicArtwork ? { avatar: publicArtwork, deviceId: null }
    : remoteManaged ? { avatar: emoji, deviceId: bot.deviceId! } : null;
  const cached = useCachedCompanionAvatar(cacheSource);
  const original = publicArtwork ?? bundledArtwork ?? (isManagedBotAvatarUrl(emoji) ? rewriteToRemoteMediaOrigin(emoji, bot.deviceId ? { kind: 'device', deviceId: bot.deviceId } : undefined) : null);
  const waiting = cached === undefined;
  const candidates = waiting ? [] : [...new Set([cached, original].filter((value): value is string => !!value))];
  const candidateKey = candidates.join('\n');
  const [failed, setFailed] = useState<readonly string[]>([]);
  useEffect(() => setFailed([]), [candidateKey]);

  if (renderAnimatedLiveCat) {
    const resolvedState: CompanionCatState = liveState;
    return (
      <span
        ref={rootRef}
        aria-hidden={interactive ? undefined : true}
        data-companion-live-cat={resolvedState}
        data-companion-cat-accent={resolvedAccent}
        data-companion-cat-interactive={interactive ? 'true' : undefined}
        data-mini-cat-key={deskKey ?? undefined}
        data-on-desktop={onDesktop ? 'true' : undefined}
        draggable={false}
        onDragStart={
          interactive
            ? (e) => {
                e.preventDefault();
                e.stopPropagation();
              }
            : undefined
        }
        className={cn(
          'inline-flex shrink-0 select-none items-center justify-center overflow-visible leading-none',
          SIZE_CLASSES[size],
          className,
        )}
        style={{
          ...((size === 'row' || size === 'strip') ? { width: TEAMMATE_AVATAR[size], height: TEAMMATE_AVATAR[size] } : {}),
          // The same cat is out on the desktop: keep its slot (no layout shift) but do not draw it.
          // Hiding is instant (the desktop cat already covers it); returning fades in underneath.
          opacity: onDesktop ? 0 : 1,
          transition: onDesktop ? 'none' : 'opacity var(--motion-fast) var(--motion-ease-out)',
          pointerEvents: onDesktop ? 'none' : undefined,
        }}
      >
        <CindyCatSdfPet
          mode="companion"
          companionState={resolvedState}
          accent={resolvedAccent}
          size={LIVE_CAT_SIZE_PX[size]}
          interactive={interactive}
          priority={livePriority}
        />
      </span>
    );
  }

  if (renderStaticCat) {
    return (
      <span
        aria-hidden
        data-companion-static-cat="true"
        data-companion-cat-accent={resolvedAccent}
        className={cn(
          'inline-flex shrink-0 select-none items-center justify-center overflow-visible leading-none',
          SIZE_CLASSES[size],
          className,
        )}
        style={(size === 'row' || size === 'strip') ? { width: TEAMMATE_AVATAR[size], height: TEAMMATE_AVATAR[size] } : undefined}
      >
        <CindyCatStaticSvg size={LIVE_CAT_SIZE_PX[size]} isDark={isDark} accent={resolvedAccent} />
      </span>
    );
  }

  const visibleArtwork = candidates.find((candidate) => !failed.includes(candidate)) ?? null;
  const glyph = !visibleArtwork && isSingleBotAvatarGrapheme(emoji) ? emoji : '';
  const fallbackInitial = botAvatarInitial(bot.name);
  const initial = waiting ? '' : fallbackInitial;
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full',
        SIZE_CLASSES[size],
        className,
      )}
      style={{ backgroundColor: botAvatarHueToken(bot.avatarColor), containerType: 'size',
        ...((size === 'row' || size === 'strip') ? { width: TEAMMATE_AVATAR[size], height: TEAMMATE_AVATAR[size] } : {}) }}
    >
      {visibleArtwork ? (
        <img
          referrerPolicy="no-referrer"
          src={visibleArtwork}
          alt=""
          draggable={false}
          data-share-avatar-fallback={fallbackInitial || undefined}
          onError={() => setFailed((previous) => [...previous, visibleArtwork])}
          className="pointer-events-none h-full w-full select-none rounded-full object-cover"
        />
      ) : glyph ? (
        <span className="leading-none" style={{ fontSize: GLYPH_FONT_SIZE }}>{glyph}</span>
      ) : (
        <span className="font-medium leading-none text-[var(--text-primary)]" style={{ fontSize: GLYPH_FONT_SIZE }}>{initial}</span>
      )}
    </span>
  );
}
