import { describe, expect, it } from 'vitest';
import {
  CAT_MULTI_TAP_MS,
  CAT_TAP_SLOP_PX,
  DEFAULT_LISTEN_POSE,
  exceedsCatTapSlop,
  gazeFromScreenOffset,
  isCatTap,
  listenDirection,
  listenPoseFromDirection,
  registerCatTap,
} from '../catPose3d';

describe('cat tap ladder (shared by sidebar and desktop cats)', () => {
  it('pokes once, spins on a double tap and gets dizzy on a triple tap', () => {
    let history: number[] = [];
    const one = registerCatTap(history, 1000);
    expect(one.action).toBe('poke');
    history = one.history;
    const two = registerCatTap(history, 1200);
    expect(two.action).toBe('spinBounce');
    history = two.history;
    const three = registerCatTap(history, 1400);
    expect(three.action).toBe('spinDizzy');
    expect(three.history).toEqual([]);
  });

  it('starts over after the multi-tap window', () => {
    const first = registerCatTap([], 0);
    expect(registerCatTap(first.history, CAT_MULTI_TAP_MS + 1).action).toBe('poke');
  });

  it('separates taps from drags with the sidebar thresholds', () => {
    expect(isCatTap(CAT_TAP_SLOP_PX - 1, 200)).toBe(true);
    expect(isCatTap(CAT_TAP_SLOP_PX, 200)).toBe(false);
    expect(isCatTap(2, 400)).toBe(false);
    expect(exceedsCatTapSlop(6, 6)).toBe(false);
    expect(exceedsCatTapSlop(8, 7)).toBe(true);
  });
});

describe('gazeFromScreenOffset', () => {
  it('looks in the exact heading of the cursor, diagonals included (y up)', () => {
    const right = gazeFromScreenOffset(400, 0);
    expect(right.x).toBeGreaterThan(0.8);
    expect(right.y).toBeCloseTo(0, 6);
    const up = gazeFromScreenOffset(0, -400);
    expect(up.y).toBeGreaterThan(0.8);
    const downLeft = gazeFromScreenOffset(-300, 300);
    expect(downLeft.x).toBeLessThan(0);
    expect(downLeft.y).toBeLessThan(0);
    expect(Math.abs(downLeft.x)).toBeCloseTo(Math.abs(downLeft.y), 6);
  });

  it('eases in near the cat and never exceeds the sphere', () => {
    expect(gazeFromScreenOffset(0, 0).strength).toBe(0);
    const near = gazeFromScreenOffset(20, 0);
    const far = gazeFromScreenOffset(2000, 0);
    expect(near.strength).toBeLessThan(0.2);
    expect(far.strength).toBeLessThanOrEqual(0.96);
    expect(Math.hypot(far.x, far.y)).toBeLessThanOrEqual(0.96 + 1e-9);
  });
});

describe('listening orientation', () => {
  it('points from the cat toward the input in window coordinates', () => {
    const dir = listenDirection({ x: 100, y: 40 }, { x: 60, y: 140 })!;
    expect(dir.x).toBeLessThan(0);
    expect(dir.y).toBeLessThan(0);
    expect(Math.hypot(dir.x, dir.y)).toBeCloseTo(1, 6);
    expect(listenDirection({ x: 1, y: 1 }, { x: 1, y: 1 })).toBeNull();
  });

  it('keeps the classic right-ear pose without a direction', () => {
    expect(listenPoseFromDirection(null)).toEqual(DEFAULT_LISTEN_POSE);
  });

  it('cocks the head and the big ear toward a sideways input, mirrored left/right', () => {
    const left = listenPoseFromDirection({ x: -1, y: 0 });
    const right = listenPoseFromDirection({ x: 1, y: 0 });
    expect(left.earSide).toBe(-1);
    expect(right.earSide).toBe(1);
    expect(left.tilt).toBeCloseTo(-right.tilt, 6);
    expect(left.lookX).toBeLessThan(0);
    expect(right.lookX).toBeGreaterThan(0);
  });

  it('keeps the head level and looks down for an input straight below', () => {
    const below = listenPoseFromDirection({ x: 0, y: -1 });
    expect(Math.abs(below.earSide)).toBeLessThan(1e-9);
    expect(Math.abs(below.tilt)).toBeLessThan(1e-9);
    expect(below.lookY).toBeLessThan(-0.4);
  });
});
