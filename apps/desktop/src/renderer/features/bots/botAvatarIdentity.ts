export const CINDY_AVATAR_SCHEME_PREFIX = 'cindy://avatar/';

/** Built-in live WebGL2 2D SDF Cindy Black Cat avatar sentinels (persisted in `BotProfile.avatar`). */
export const LIVE_BLACK_CAT_AVATAR = 'cindy://avatar/live/blackcat';
export const LIVE_PINK_CAT_AVATAR = 'cindy://avatar/live/blackcat-pink';

export type LiveCatAccent = 'red' | 'pink';

export function resolveLiveCatAccent(value: string | null | undefined): LiveCatAccent | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === LIVE_BLACK_CAT_AVATAR) return 'red';
  if (normalized === LIVE_PINK_CAT_AVATAR) return 'pink';
  return null;
}

export function isLivePinkCatAvatar(value: string | null | undefined): boolean {
  return resolveLiveCatAccent(value) === 'pink';
}

export function isLiveBlackCatAvatar(value: string | null | undefined): boolean {
  return resolveLiveCatAccent(value) !== null;
}

export function isCindyAvatarSentinel(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  return value.trim().toLowerCase().startsWith(CINDY_AVATAR_SCHEME_PREFIX);
}
