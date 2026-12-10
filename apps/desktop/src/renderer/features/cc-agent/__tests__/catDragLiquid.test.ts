import { describe, expect, it } from 'vitest';
import {
  DETACH1_SPEED,
  DROP1_BASE_R,
  DROP1_MAX_DIST,
  DROP2_BASE_R,
  DROP2_MAX_DIST,
  LIQUID_ONSET_SPEED,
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
    expect(out.dragDeform[3]).toBe(0);
    expect(out.carryShear).toBe(0);
    expect(out.drop1[2]).toBe(0);
    expect(out.drop2[2]).toBe(0);
    expect(out.drop2Vel[3]).toBe(0);
  });

  it('keeps a pure round plush silhouette with zero waterdrop taper or droplets during slow & medium-low carry', () => {
    for (const speedSu of [3.5, 8.0, 12.0]) {
      const st = createLiquidDragState();
      let maxAbsStretch = 0;
      let maxTaper = 0;
      let maxDropR = 0;
      let peakTilt = 0;
      let peakShear = 0;
      let minCollarSwing = 0;
      let minLeadX = 0;

      // Everyday carry to the right (up to ~655 px/s, well below LIQUID_ONSET_SPEED)
      for (let i = 0; i < 45; i++) {
        const out = stepLiquidDrag(st, DT, true, speedSu, 0.4);
        maxAbsStretch = Math.max(maxAbsStretch, Math.abs(out.dragDeform[2]));
        maxTaper = Math.max(maxTaper, out.dragDeform[3]);
        maxDropR = Math.max(maxDropR, out.drop1[2], out.drop2[2]);
        peakTilt = Math.max(peakTilt, out.bodyTilt);
        peakShear = Math.max(peakShear, out.carryShear);
        minCollarSwing = Math.min(minCollarSwing, out.collarSwing);
        minLeadX = Math.min(minLeadX, out.bodyLeadX);
      }

      // Strictly ZERO waterdrop stretch, ZERO teardrop taper, ZERO detached droplets
      expect(maxAbsStretch).toBe(0);
      expect(maxTaper).toBe(0);
      expect(maxDropR).toBe(0);

      // Disney Weight & Pendulum Follow-Through: moving right tilts top right (>0) and trails belly/collar left!
      expect(peakTilt).toBeGreaterThan(0.03);
      expect(peakTilt).toBeLessThan(0.18);
      expect(peakShear).toBeGreaterThan(0.02);
      expect(minCollarSwing).toBeLessThan(-0.01);
      expect(minLeadX).toBeLessThan(-0.005);

      // Gentle release: soft plush vertical cushion & clean settle, STILL zero waterdrop stretch/taper/droplets!
      let minLiftScaleY = 0;
      let maxLiftScaleX = 0;
      let settled = false;
      for (let i = 0; i < 70; i++) {
        const out = stepLiquidDrag(st, DT, false, 0, 0);
        expect(out.dragDeform[2]).toBe(0);
        expect(out.dragDeform[3]).toBe(0);
        expect(out.drop1[2]).toBe(0);
        expect(out.drop2[2]).toBe(0);
        minLiftScaleY = Math.min(minLiftScaleY, out.liftScaleY);
        maxLiftScaleX = Math.max(maxLiftScaleX, out.liftScaleX);
        if (!out.active) {
          settled = true;
          break;
        }
      }
      expect(minLiftScaleY).toBeLessThan(-0.01);
      expect(maxLiftScaleX).toBeGreaterThan(0.01);
      expect(settled).toBe(true);
    }
  });

  it('mirrors pendulum carry signs cleanly between left and right drags', () => {
    const stR = createLiquidDragState();
    const stL = createLiquidDragState();
    let outR = stepLiquidDrag(stR, DT, true, 7.5, 0);
    let outL = stepLiquidDrag(stL, DT, true, -7.5, 0);
    for (let i = 0; i < 30; i++) {
      outR = stepLiquidDrag(stR, DT, true, 7.5, 0);
      outL = stepLiquidDrag(stL, DT, true, -7.5, 0);
    }
    expect(outR.bodyTilt).toBeGreaterThan(0.06);
    expect(outL.bodyTilt).toBeCloseTo(-outR.bodyTilt, 5);
    expect(outR.carryShear).toBeGreaterThan(0.04);
    expect(outL.carryShear).toBeCloseTo(-outR.carryShear, 5);
    expect(outR.collarSwing).toBeLessThan(-0.01);
    expect(outL.collarSwing).toBeCloseTo(-outR.collarSwing, 5);
  });

  it('transitions smoothly without jumps from soft carry into high-speed liquid streamline', () => {
    const st = createLiquidDragState();
    let prevStretch = 0;
    let prevTaper = 0;
    let prevShear = 0;
    let maxStretchJump = 0;
    let maxTaperJump = 0;
    let maxShearJump = 0;
    let stretchBelowOnset = 0;
    let stretchAtHighSpeed = 0;
    let shearAtHighSpeed = 0;

    // Smoothly accelerate across the Tier 1 -> Tier 2 boundary (0 -> 24 su/s over 60 frames)
    for (let i = 1; i <= 60; i++) {
      const spd = (i / 60) * 24.0;
      const out = stepLiquidDrag(st, DT, true, spd, 0);
      if (spd < LIQUID_ONSET_SPEED - 0.5) {
        stretchBelowOnset = Math.max(stretchBelowOnset, Math.abs(out.dragDeform[2]));
      }
      if (i > 1 && st.totalImpacts === 0) {
        maxStretchJump = Math.max(maxStretchJump, Math.abs(out.dragDeform[2] - prevStretch));
        maxTaperJump = Math.max(maxTaperJump, Math.abs(out.dragDeform[3] - prevTaper));
        maxShearJump = Math.max(maxShearJump, Math.abs(out.carryShear - prevShear));
      }
      prevStretch = out.dragDeform[2];
      prevTaper = out.dragDeform[3];
      prevShear = out.carryShear;
      if (i === 60) {
        stretchAtHighSpeed = out.dragDeform[2];
        shearAtHighSpeed = Math.abs(out.carryShear);
      }
    }

    expect(stretchBelowOnset).toBe(0);
    expect(stretchAtHighSpeed).toBeGreaterThan(0.14);
    expect(shearAtHighSpeed).toBeLessThan(0.005);
    expect(maxStretchJump).toBeLessThan(0.025);
    expect(maxTaperJump).toBeLessThan(0.06);
    expect(maxShearJump).toBeLessThan(0.02);
    expect(DETACH1_SPEED).toBeGreaterThan(LIQUID_ONSET_SPEED);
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
