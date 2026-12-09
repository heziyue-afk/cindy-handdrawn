import { describe, expect, it } from 'vitest';
import {
  DROP1_BASE_R,
  DROP1_MAX_DIST,
  DROP2_BASE_R,
  DROP2_MAX_DIST,
  createLiquidDragState,
  stepLiquidDrag,
} from '../catDragLiquid';

const DT = 1 / 60;

describe('Disney liquid drag physics (catDragLiquid)', () => {
  it('stays completely neutral at rest', () => {
    const st = createLiquidDragState();
    const out = stepLiquidDrag(st, DT, false, 0, 0);
    expect(out.active).toBe(false);
    expect(out.dragDeform[2]).toBe(0);
    expect(out.drop1[2]).toBe(0);
    expect(out.drop2[2]).toBe(0);
    expect(out.drop2Vel[3]).toBe(0);
  });

  it('keeps high surface tension during slow gentle positioning without detaching droplets', () => {
    const st = createLiquidDragState();
    let maxStretch = 0;
    let maxDropR = 0;
    for (let i = 0; i < 45; i++) {
      // ~220 px/s gentle move (4.0 shader units/sec)
      const out = stepLiquidDrag(st, DT, true, 4.0, 0.5);
      maxStretch = Math.max(maxStretch, out.dragDeform[2]);
      maxDropR = Math.max(maxDropR, out.drop1[2], out.drop2[2]);
    }
    expect(maxStretch).toBeGreaterThan(0.01);
    expect(maxStretch).toBeLessThan(0.14);
    expect(maxDropR).toBe(0);
  });

  it('cleanly pinches off primary & secondary droplets with zero sticky blendK in open air', () => {
    const st = createLiquidDragState();
    let sawCleanAirGap1 = false;
    let sawCleanAirGap2 = false;
    let peakDist1 = 0;
    let peakDist2 = 0;

    for (let i = 0; i < 24; i++) {
      // Energetic right-ward fling (~1400 px/s = 25.6 su/s)
      const out = stepLiquidDrag(st, DT, true, 25.6, 2.0);
      const d1 = Math.hypot(out.drop1[0], out.drop1[1]);
      const d2 = Math.hypot(out.drop2[0], out.drop2[1]);
      peakDist1 = Math.max(peakDist1, d1);
      peakDist2 = Math.max(peakDist2, d2);
      // Once clear of the body silhouette, blendK MUST drop strictly to 0 (no taffy/glue bridge!)
      if (out.drop1[2] > 0 && d1 > 0.62 && out.drop1[3] === 0) sawCleanAirGap1 = true;
      if (out.drop2[2] > 0 && d2 > 0.62 && out.drop2[3] === 0) sawCleanAirGap2 = true;
    }

    expect(peakDist1).toBeGreaterThan(0.66);
    expect(peakDist1).toBeLessThanOrEqual(DROP1_MAX_DIST + 1e-6);
    expect(peakDist2).toBeGreaterThan(0.68);
    expect(peakDist2).toBeLessThanOrEqual(DROP2_MAX_DIST + 1e-6);
    expect(sawCleanAirGap1).toBe(true);
    expect(sawCleanAirGap2).toBe(true);
  });

  it('snaps detached droplets back with accelerating Fast-In spacing and fires an impact squash + ripple', () => {
    const st = createLiquidDragState();
    // 1. Fast fling to detach cleanly
    for (let i = 0; i < 12; i++) {
      stepLiquidDrag(st, DT, true, 26.0, 0);
    }
    expect(st.drop1.phase).toBe('out');
    expect(Math.hypot(st.drop1.x, st.drop1.y)).toBeGreaterThan(0.62);

    // 2. Sudden brake / release -> droplet must enter 'snap', accelerate inward, and slam back fast!
    const snapSteps: number[] = [];
    let prevDist = Math.hypot(st.drop1.x, st.drop1.y);
    let minStretchAfterImpact = 0;
    let peakRipple = 0;
    let impactFrame = -1;

    for (let i = 0; i < 45; i++) {
      const out = stepLiquidDrag(st, DT, false, 0, 0);
      if (st.drop1.phase === 'snap') {
        const d = Math.hypot(st.drop1.x, st.drop1.y);
        snapSteps.push(prevDist - d);
        prevDist = d;
      }
      if (out.impactCount > 0 && impactFrame < 0) {
        impactFrame = i;
      }
      if (impactFrame >= 0) {
        minStretchAfterImpact = Math.min(minStretchAfterImpact, out.dragDeform[2]);
        peakRipple = Math.max(peakRipple, Math.abs(out.drop2Vel[3]));
      }
    }

    // Must snap back and impact crisply within ~200ms (12 frames)
    expect(impactFrame).toBeGreaterThanOrEqual(0);
    expect(impactFrame).toBeLessThan(15);
    // Asymmetric Fast-In check: final inward step covers strictly MORE distance than initial snap step!
    expect(snapSteps.length).toBeGreaterThanOrEqual(3);
    expect(snapSteps[snapSteps.length - 1]).toBeGreaterThan(snapSteps[0] * 1.5);
    // Impact transfers real energy into directional squash (< 0) and capillary surface ripple!
    expect(minStretchAfterImpact).toBeLessThan(-0.08);
    expect(peakRipple).toBeGreaterThan(0.01);
  });

  it('strictly respects safe transparent canvas bounds under extreme 360-degree flings and settles cleanly', () => {
    const st = createLiquidDragState();
    let maxReach = 0;
    for (let i = 0; i < 180; i++) {
      const a = i * 0.23;
      const out = stepLiquidDrag(st, DT, true, Math.cos(a) * 90, Math.sin(a) * 90);
      if (out.drop1[2] > 0) {
        const tailReach = out.drop1[2] * (1 + 1.55 * out.drop1Vel[2]);
        maxReach = Math.max(maxReach, Math.hypot(out.drop1[0], out.drop1[1]) + tailReach);
      }
      if (out.drop2[2] > 0) {
        const tailReach = out.drop2[2] * (1 + 1.55 * out.drop2Vel[2]);
        maxReach = Math.max(maxReach, Math.hypot(out.drop2[0], out.drop2[1]) + tailReach);
      }
    }
    // Safe canvas margin at overscan=2.0 is 1.389 su; keep well inside canvas with >=10px margin!
    expect(maxReach).toBeLessThan(1.22);
    expect(DROP1_BASE_R).toBeGreaterThan(DROP2_BASE_R);

    // Release and verify crisp settle within 1.1s (well inside the 1.2s shape re-tighten timer)
    let settled = false;
    for (let i = 0; i < 66; i++) {
      const out = stepLiquidDrag(st, DT, false, 0, 0);
      if (!out.active) {
        settled = true;
        break;
      }
    }
    expect(settled).toBe(true);
  });
});
