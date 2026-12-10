/**
 * Pure pose helpers shared by every live black cat (sidebar, header, desktop).
 *
 * Kept free of DOM/WebGL so the gesture ladder, gaze mapping and listening orientation can be
 * unit tested and stay byte-for-byte identical between the sidebar cat and the desktop cat.
 */

/** A press that moves less than this (CSS px) is a tap; more turns into a drag. */
export const CAT_TAP_SLOP_PX = 10;
/** A press held longer than this (ms) is not a tap. */
export const CAT_TAP_MAX_MS = 320;
/** Taps closer together than this (ms) chain into double / triple taps. */
export const CAT_MULTI_TAP_MS = 650;

export type CatTapAction = 'poke' | 'spinBounce' | 'spinDizzy';

export function isCatTap(distancePx: number, durationMs: number): boolean {
  return distancePx < CAT_TAP_SLOP_PX && durationMs < CAT_TAP_MAX_MS;
}

/** Whether a press has travelled far enough to become a drag. */
export function exceedsCatTapSlop(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= CAT_TAP_SLOP_PX;
}

/**
 * The sidebar multi-tap ladder: one tap pokes, a second within 650ms spins and bounces, a third
 * spins until dizzy (and starts the ladder over).
 */
export function registerCatTap(history: readonly number[], now: number): { action: CatTapAction; history: number[] } {
  const next = history.filter((ts) => now - ts < CAT_MULTI_TAP_MS);
  next.push(now);
  if (next.length >= 3) return { action: 'spinDizzy', history: [] };
  if (next.length === 2) return { action: 'spinBounce', history: next };
  return { action: 'poke', history: next };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Maps a pointer offset from the cat centre (screen px, y down) to a gaze target on the head
 * sphere (x right, y up). Direction is exact in every heading, diagonals included; the strength
 * eases in with distance so a cursor resting on the cat does not make it go cross-eyed.
 */
export function gazeFromScreenOffset(dx: number, dy: number, reach = 170): { x: number; y: number; strength: number } {
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist < 0.5) return { x: 0, y: 0, strength: 0 };
  const strength = clamp(1 - Math.exp(-dist / Math.max(1, reach)), 0, 0.96);
  return { x: (dx / dist) * strength, y: (-dy / dist) * strength, strength };
}

/** Unit direction from the cat centre toward an input source (x right, y up). */
export function listenDirection(
  cat: { x: number; y: number },
  source: { x: number; y: number },
): { x: number; y: number } | null {
  const dx = source.x - cat.x;
  const dy = cat.y - source.y;
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < 1) return null;
  return { x: dx / len, y: dy / len };
}

/**
 * Unit direction from a screen-space offset (source - cat, screen DIP, y down) into shader space
 * (x right, y up). Matches `gazeFromScreenOffset` sign conventions in all four quadrants.
 */
export function listenDirectionFromScreenOffset(
  dx: number,
  dy: number,
): { x: number; y: number } | null {
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < 1) return null;
  return { x: dx / len, y: -dy / len };
}

export type CatListenPose = {
  /** -1 = left ear is the big listening ear, +1 = right ear, 0 = both ears forward. */
  earSide: number;
  tilt: number;
  posX: number;
  lookX: number;
  lookY: number;
  earAsym: number;
};

/** The classic sidebar listening pose (sound arrives from the right). */
export const DEFAULT_LISTEN_POSE: CatListenPose = {
  earSide: 1,
  tilt: 0.29,
  posX: 0.022,
  lookX: 0.3,
  lookY: 0.1,
  earAsym: 0.28,
};

/**
 * Turns the head, eyes and ears toward the input in any quadrant.
 * Sideways sound cocks the head and perks that side's ear toward the source (`tilt < 0` &
 * `earSide < 0` leans/perks left; `tilt > 0` & `earSide > 0` leans/perks right); vertical sound
 * keeps the head level, perks both ears and looks straight up or down without vertical bias.
 */
export function listenPoseFromDirection(dir: { x: number; y: number } | null | undefined): CatListenPose {
  if (!dir || !Number.isFinite(dir.x) || !Number.isFinite(dir.y)) return DEFAULT_LISTEN_POSE;
  const len = Math.hypot(dir.x, dir.y);
  if (len < 1e-3) return DEFAULT_LISTEN_POSE;
  const x = dir.x / len;
  const y = dir.y / len;
  const earSide = clamp(x * 2.2, -1, 1);
  return {
    earSide,
    tilt: 0.29 * earSide,
    posX: 0.022 * earSide,
    lookX: clamp(x * 0.66, -0.66, 0.66),
    lookY: clamp(y * 0.68, -0.68, 0.68),
    earAsym: 0.28 * earSide,
  };
}
