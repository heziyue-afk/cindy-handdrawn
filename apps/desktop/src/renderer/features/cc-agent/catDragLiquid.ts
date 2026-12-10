/**
 * Disney-principle liquid ink drag physics for the desktop black cat.
 *
 * Pure TypeScript + fixed-substep integration (zero DOM / WebGL dependencies) so every
 * detachment, snap-back acceleration curve, volume-conserving squash/stretch, impact ripple,
 * and safe-boundary invariant can be unit tested deterministically at any frame rate.
 *
 * Principles implemented:
 * 1. Squash & Stretch + Volume Conservation: velocity-aligned hydrodynamic teardrop elongation
 *    with perpendicular compression, plus symmetric directional impact squash on stops/hits.
 * 2. Timing & Spacing (Slow-Out Apex -> Accelerating Fast-In Snap-Back): crisp Plateau-Rayleigh
 *    pinch-off (dynamic k(gap) -> 0 cleanly in open air) followed by nonlinear whip-in return.
 * 3. Follow Through, Overlapping Action & Secondary Action: body leads -> ears sweep -> eyes
 *    anticipate direction -> collar lags softly -> staggered 2nd micro-drop & impact splash wave.
 */

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export type DropletPhase = 'idle' | 'out' | 'snap';

export interface SatelliteDroplet {
  phase: DropletPhase;
  /** Position relative to cat centre in shader units (x right, y up). */
  x: number;
  y: number;
  /** Velocity in shader units / sec (relative to cat centre). */
  vx: number;
  vy: number;
  /** Target rest radius of this droplet when airborne. */
  baseR: number;
  /** Current rendered radius (0 when idle). */
  radius: number;
  /** Dynamic SDF smooth-union radius k (strictly 0 while flying freely in open air). */
  blendK: number;
  /** Velocity-aligned orientation unit vector (+ = leading dome, - = trailing point). */
  dirX: number;
  dirY: number;
  /** Aerodynamic teardrop streak elongation [0..1]. */
  elongation: number;
  /** Brief pinch-off meniscus highlight [0..1]. */
  meniscus: number;
  /** Seconds spent in current phase. */
  age: number;
  /** Cooldown remaining (s) before this droplet can detach again. */
  cooldown: number;
  /** Maximum flight duration (s) before automatic snap-back triggers. */
  maxFlight: number;
  /** Hard outer radial limit (shader units) to guarantee zero clipping. */
  maxDist: number;
  /** Peak distance achieved in the current flight (used to detect apex / return). */
  peakDist: number;
  /** Whether the droplet has cleared the neck and entered free air. */
  cleared: boolean;
}

export interface LiquidDragOutput {
  /** Whether any liquid deformation or airborne droplet is currently active. */
  active: boolean;
  /** u_dragDeform: [axisX, axisY, signedStretch, taperAmt] */
  dragDeform: readonly [number, number, number, number];
  /** u_drop1: [x, y, radius, blendK] */
  drop1: readonly [number, number, number, number];
  /** u_drop1Vel: [dirX, dirY, elongation, meniscus] */
  drop1Vel: readonly [number, number, number, number];
  /** u_drop2: [x, y, radius, blendK] */
  drop2: readonly [number, number, number, number];
  /** u_drop2Vel: [dirX, dirY, elongation, rippleAmp] */
  drop2Vel: readonly [number, number, number, number];
  /** u_dragSecondary: [rippleDirX, rippleDirY, collarLagX, collarLagY] */
  dragSecondary: readonly [number, number, number, number];
  /** Subtle body centre lead offset (shader units). */
  bodyLeadX: number;
  bodyLeadY: number;
  /** Subtle scruff-lift vertical buoyancy & landing settle scale delta. */
  liftScaleX: number;
  liftScaleY: number;
  liftPosY: number;
  /** Gentle aerodynamic / weighted-pendulum head roll (radians; >0 leans top right, bottom left). */
  bodyTilt: number;
  /** Soft plush pendulum shear during slow/medium-low carry (0 at high speed; >0 trails bottom left). */
  carryShear: number;
  /** Anticipatory gaze bias toward travel direction. */
  gazeBiasX: number;
  gazeBiasY: number;
  /** Eye excitement scale boost during high-speed fling. */
  eyeBoost: number;
  /** Aerodynamic wind-swept ear impulses (fed into ear spring). */
  earWindX: number;
  earWindY: number;
  /** Collar rotation sway (radians). */
  collarSwing: number;
  /** Impact events fired during the most recent step (for telemetry / tests). */
  impactCount: number;
}

export interface LiquidDragState {
  dragging: boolean;
  /** Smoothed cat travel velocity in shader units / sec (x right, y up). */
  velX: number;
  velY: number;
  /** Previous frame velocity for acceleration / jerk detection. */
  prevVelX: number;
  prevVelY: number;
  /** Last reliable travel unit direction. */
  axisX: number;
  axisY: number;
  /** Snappy elastic body stretch/squash spring (positive = streamline stretch, negative = impact squash). */
  stretch: number;
  stretchVel: number;
  /** Streamline teardrop taper envelope [0..1]. */
  taper: number;
  /** Directional squash override (active right after high-speed droplet slam or hard stop). */
  impactAxisX: number;
  impactAxisY: number;
  impactWeight: number;
  /** Underdamped scruff-lift / release-settle spring. */
  lift: number;
  liftVel: number;
  /** Weighted soft-plush pendulum lag spring for slow/medium-low carry (x > 0 = moving right, belly lags left). */
  swayX: number;
  swayY: number;
  swayVX: number;
  swayVY: number;
  /** Capillary surface-tension impact wave (decaying high-frequency oscillation). */
  rippleEnergy: number;
  rippleAge: number;
  rippleDirX: number;
  rippleDirY: number;
  /** Soft phase-lagging collar inertia spring. */
  collarX: number;
  collarY: number;
  collarVX: number;
  collarVY: number;
  /** Alternating lateral arc bias for secondary micro-drop. */
  arcSign: number;
  /** Primary and secondary satellite ink droplets. */
  drop1: SatelliteDroplet;
  drop2: SatelliteDroplet;
  /** Cumulative impact count (increments every time a snapped droplet slams back into the body). */
  totalImpacts: number;
}

// ---------------------------------------------------------------------------
// Tuned Disney Physics Constants (shader units; 1 su = 54.72 CSS px at 76px pet)
// ---------------------------------------------------------------------------

/** Maximum allowed droplet centre distance from cat centre (guarantees outer tip <= 1.09 su). */
export const DROP1_MAX_DIST = 0.96;
export const DROP2_MAX_DIST = 1.02;
export const DROP1_BASE_R = 0.112;
export const DROP2_BASE_R = 0.064;

/**
 * Two-tier Disney drag speed thresholds (shader units/sec; 1 su/s ≈ 54.72 CSS px/s at 76px pet):
 * - Below LIQUID_ONSET_SPEED (~740 px/s): everyday soft weighted carry (pure round plush cat with
 *   pendulum lag & soft jelly cushion — strictly ZERO teardrop taper and ZERO detached droplets).
 * - Above LIQUID_ONSET_SPEED -> LIQUID_FULL_SPEED (~740..1200 px/s): C1-smooth ramp into
 *   hydrodynamic streamline, crisp Plateau-Rayleigh pinch-off, and Fast-In snap-back.
 */
export const LIQUID_ONSET_SPEED = 13.5; // ~740 px/s: strictly zero waterdrop/teardrop below this
const LIQUID_FULL_SPEED = 22.0; // ~1200 px/s: full hydrodynamic streamline
export const DETACH1_SPEED = 15.5; // ~850 px/s: high-speed fling detaches primary ink drop
const DETACH1_ACCEL = 145.0; // sharp high-speed whip/flick or hard brake
const DETACH2_SPEED = 20.5; // ~1120 px/s: energetic sprint spawns rhythmic 2nd micro-drop
const DETACH2_ACCEL = 200.0;
const ACCEL_DETACH_MIN_SPEED = 12.5; // ~685 px/s floor so slow/everyday moves never shed drops

/** Approximate cat body radius along the trailing silhouette. */
const BODY_SURFACE_R = 0.415;

/** Fixed substep ceiling for unconditional stability at 15–240 fps. */
const MAX_SUBSTEP = 1 / 120;
const MAX_SUBSTEPS = 10;

function makeDroplet(baseR: number, maxDist: number, maxFlight: number): SatelliteDroplet {
  return {
    phase: 'idle',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    baseR,
    radius: 0,
    blendK: 0,
    dirX: 1,
    dirY: 0,
    elongation: 0,
    meniscus: 0,
    age: 0,
    cooldown: 0,
    maxFlight,
    maxDist,
    peakDist: 0,
    cleared: false,
  };
}

export function createLiquidDragState(): LiquidDragState {
  return {
    dragging: false,
    velX: 0,
    velY: 0,
    prevVelX: 0,
    prevVelY: 0,
    axisX: 1,
    axisY: 0,
    stretch: 0,
    stretchVel: 0,
    taper: 0,
    impactAxisX: 1,
    impactAxisY: 0,
    impactWeight: 0,
    lift: 0,
    liftVel: 0,
    swayX: 0,
    swayY: 0,
    swayVX: 0,
    swayVY: 0,
    rippleEnergy: 0,
    rippleAge: 0,
    rippleDirX: 1,
    rippleDirY: 0,
    collarX: 0,
    collarY: 0,
    collarVX: 0,
    collarVY: 0,
    arcSign: 1,
    drop1: makeDroplet(DROP1_BASE_R, DROP1_MAX_DIST, 0.27),
    drop2: makeDroplet(DROP2_BASE_R, DROP2_MAX_DIST, 0.32),
    totalImpacts: 0,
  };
}

function launchDroplet(
  drop: SatelliteDroplet,
  dirX: number,
  dirY: number,
  launchSpeed: number,
  lateralAngleRad: number,
) {
  const c = Math.cos(lateralAngleRad);
  const s = Math.sin(lateralAngleRad);
  const ux = dirX * c - dirY * s;
  const uy = dirX * s + dirY * c;
  drop.phase = 'out';
  // Start just inside the tapered trailing edge so the meniscus smoothly pinches off outward.
  drop.x = ux * 0.34;
  drop.y = uy * 0.34;
  drop.vx = ux * launchSpeed;
  drop.vy = uy * launchSpeed;
  drop.dirX = ux;
  drop.dirY = uy;
  drop.radius = drop.baseR * 0.72;
  drop.blendK = 0.088;
  drop.elongation = 0.32;
  drop.meniscus = 0.85;
  drop.age = 0;
  drop.peakDist = 0.34;
  drop.cleared = false;
}

function triggerImpact(
  st: LiquidDragState,
  impDirX: number,
  impDirY: number,
  energy: number,
) {
  const e = clamp(energy, 0.22, 1.0);
  // Align body squash axis to the droplet's slam direction so it compresses on impact & rebounds wide!
  st.impactAxisX = impDirX;
  st.impactAxisY = impDirY;
  st.impactWeight = Math.max(st.impactWeight, clamp(0.65 + 0.35 * e, 0, 1));
  // Crisp bounded squash impulse: punchy Disney bounce without over-crushing on double hits
  const impulse = 3.2 + 2.4 * e;
  st.stretchVel = Math.max(Math.min(st.stretchVel, 0) - impulse, -5.4);
  st.stretch = clamp(st.stretch - 0.035 * e, -0.155, 0.28);
  st.taper *= 0.25;
  // Localised glossy surface-tension dimple/rebound wave on the impact side
  st.rippleDirX = -impDirX; // rim facing the arriving droplet
  st.rippleDirY = -impDirY;
  st.rippleEnergy = Math.min(1.0, st.rippleEnergy * 0.4 + 0.55 + 0.45 * e);
  st.rippleAge = 0;
  // Secondary follow-through kick on the loose collar
  st.collarVX += impDirX * (1.05 * e);
  st.collarVY += impDirY * (1.05 * e);
  st.totalImpacts += 1;
}

/**
 * Advances the liquid drag physics by `dtSec` given current drag flag and instantaneous pointer
 * velocity (in shader units / sec, x right, y up).
 */
export function stepLiquidDrag(
  st: LiquidDragState,
  dtSec: number,
  dragging: boolean,
  instVelX: number,
  instVelY: number,
): LiquidDragOutput {
  const dt = clamp(dtSec, 0, 0.064);
  const wasDragging = st.dragging;
  st.dragging = dragging;

  // Cap single-frame OS spikes while preserving full flick energy.
  const instMag = Math.hypot(instVelX, instVelY);
  const maxInst = 62.0;
  const ivx = instMag > maxInst ? (instVelX / instMag) * maxInst : instVelX;
  const ivy = instMag > maxInst ? (instVelY / instMag) * maxInst : instVelY;

  // Frame-coherent velocity filter: ultra-fast response on acceleration & immediate braking on stop.
  const velTau = dragging && instMag > 0.25 ? 0.022 : 0.016;
  const velAlpha = 1 - Math.exp(-dt / velTau);
  st.prevVelX = st.velX;
  st.prevVelY = st.velY;
  st.velX += (ivx - st.velX) * velAlpha;
  st.velY += (ivy - st.velY) * velAlpha;

  const prevSpeed = Math.hypot(st.prevVelX, st.prevVelY);
  const speed = Math.hypot(st.velX, st.velY);
  const peakSpeed = Math.max(speed, prevSpeed);
  const accX = !wasDragging && dragging ? 0 : dt > 1e-4 ? (st.velX - st.prevVelX) / dt : 0;
  const accY = !wasDragging && dragging ? 0 : dt > 1e-4 ? (st.velY - st.prevVelY) / dt : 0;
  const accMag = Math.hypot(accX, accY);

  // Gentle pickup breath when first lifted by the top.
  if (!wasDragging && dragging) {
    st.liftVel += 1.4;
  }

  // Release settle pulse: soft plush vertical cushion on gentle set-down; high-speed tosses also
  // whip any airborne droplets home and transfer forward momentum squash.
  if (wasDragging && !dragging) {
    st.liftVel -= 2.6 + Math.min(2.0, speed * 0.065);
    if (st.drop1.phase === 'idle' && speed >= DETACH1_SPEED) {
      // High-speed toss release: inertia briefly throws a small droplet forward in the throw direction,
      // then whips it right back home!
      const ux = st.velX / Math.max(speed, 1e-4);
      const uy = st.velY / Math.max(speed, 1e-4);
      launchDroplet(st.drop1, ux, uy, clamp(5.8 + speed * 0.16, 5.8, 10.2), 0);
      st.drop1.maxFlight = 0.09;
    } else {
      if (st.drop1.phase === 'out' && st.drop1.age > 0.03) {
        st.drop1.phase = 'snap';
        st.drop1.age = 0;
      }
      // If drop1 isn't snapping ahead of it, snap drop2 right away; otherwise let stepOneDroplet's
      // 52ms staggerHold create a crisp Disney overlapping-action double-beat!
      if (st.drop1.phase === 'idle' && st.drop2.phase === 'out' && st.drop2.age > 0.04) {
        st.drop2.phase = 'snap';
        st.drop2.age = 0;
      }
    }
    if (speed > LIQUID_ONSET_SPEED) {
      // Forward momentum squash only on high-speed fling landings (slow set-down stays plump & round).
      const ux = st.velX / speed;
      const uy = st.velY / speed;
      st.impactAxisX = ux;
      st.impactAxisY = uy;
      st.impactWeight = Math.max(st.impactWeight, clamp((speed - LIQUID_ONSET_SPEED) / 20, 0.2, 0.65));
      st.stretchVel = Math.max(st.stretchVel - clamp((speed - LIQUID_ONSET_SPEED) * 0.14, 0.8, 2.8), -4.5);
    }
  }

  // Update reliable travel axis when moving clearly.
  if (speed > 1.2) {
    const tx = st.velX / speed;
    const ty = st.velY / speed;
    const axisAlpha = 1 - Math.exp(-dt * 26);
    const nx = st.axisX + (tx - st.axisX) * axisAlpha;
    const ny = st.axisY + (ty - st.axisY) * axisAlpha;
    const nLen = Math.hypot(nx, ny);
    if (nLen > 1e-4) {
      st.axisX = nx / nLen;
      st.axisY = ny / nLen;
    } else {
      st.axisX = tx;
      st.axisY = ty;
    }
  }

  // Check droplet detachment conditions (high speed or sharp whip/brake jerk).
  const stepImpactsBefore = st.totalImpacts;
  if (dragging) {
    // Inertial throw direction is opposite to velocity during sustained fast fling,
    // or opposite to acceleration during a sudden whip/brake!
    let throwX = 0;
    let throwY = 0;
    let energy = 0;
    if (speed >= DETACH1_SPEED) {
      throwX = -st.velX / speed;
      throwY = -st.velY / speed;
      energy = clamp((speed - DETACH1_SPEED) / 24, 0.15, 1.0);
    }
    if (peakSpeed >= ACCEL_DETACH_MIN_SPEED && accMag >= DETACH1_ACCEL) {
      const ax = -accX / accMag;
      const ay = -accY / accMag;
      const accE = clamp((accMag - DETACH1_ACCEL) / 140, 0.2, 1.0);
      if (accE > energy) {
        throwX = ax;
        throwY = ay;
        energy = accE;
      }
    }

    if (energy > 0 && st.drop1.phase === 'idle' && (st.drop1.cooldown <= 0 || (peakSpeed >= ACCEL_DETACH_MIN_SPEED && accMag >= DETACH1_ACCEL * 1.35))) {
      const launchV = clamp(7.4 + energy * 5.2, 7.4, 12.6);
      // Slight cross-acceleration curvature gives a lively Disney arc instead of a rigid rail.
      const cross = (st.velX * accY - st.velY * accX) / Math.max(speed * accMag, 1);
      const curveAngle = clamp(cross * 0.18, -0.16, 0.16);
      launchDroplet(st.drop1, throwX, throwY, launchV, curveAngle);
      st.drop1.maxFlight = clamp(0.27 + energy * 0.08, 0.27, 0.35);
      st.arcSign = -st.arcSign;
    }

    // Secondary micro-drop launches on higher speed / sharper whips with a rhythmic offset arc.
    const wantDrop2 =
      (speed >= DETACH2_SPEED || (peakSpeed >= ACCEL_DETACH_MIN_SPEED && accMag >= DETACH2_ACCEL)) &&
      st.drop2.phase === 'idle' &&
      st.drop2.cooldown <= 0 &&
      st.drop1.phase !== 'idle' &&
      st.drop1.age >= 0.025;

    if (wantDrop2 && (throwX !== 0 || throwY !== 0)) {
      const e2 = clamp(Math.max((speed - DETACH2_SPEED) / 26, (accMag - DETACH2_ACCEL) / 150), 0.15, 1.0);
      const offsetRad = st.arcSign * (0.26 + 0.14 * e2);
      const launchV2 = clamp(8.2 + e2 * 5.4, 8.2, 13.6);
      launchDroplet(st.drop2, throwX, throwY, launchV2, offsetRad);
      st.drop2.maxFlight = clamp(0.32 + e2 * 0.08, 0.32, 0.40);
    }
  }

  // Fixed-substep physics integration for springs, droplets, and ripples.
  const substeps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dt / MAX_SUBSTEP)));
  const h = dt / substeps;

  // Two-tier smooth speed blend:
  // - speed <= LIQUID_ONSET_SPEED (~740 px/s): highSpeedBlend === 0 -> strictly ZERO teardrop taper
  //   and ZERO axial waterdrop stretch; pure soft weighted plush carry with pendulum follow-through!
  // - speed in [LIQUID_ONSET_SPEED..LIQUID_FULL_SPEED]: C1-smooth ramp into hydrodynamic liquid fling.
  const highSpeedBlend = dragging ? smoothstep(LIQUID_ONSET_SPEED, LIQUID_FULL_SPEED, speed) : 0;
  const speedNorm = dragging
    ? Math.pow(clamp((speed - LIQUID_ONSET_SPEED) / 22.0, 0, 1), 0.82)
    : 0;
  const targetStretch = dragging ? 0.26 * highSpeedBlend * (0.28 + 0.72 * speedNorm) : 0;
  const targetTaper = dragging ? smoothstep(LIQUID_ONSET_SPEED, 26.5, speed) : 0;
  const targetLift = dragging ? 1.0 : 0.0;
  const swayTargetX = dragging
    ? clamp(st.velX / 11.5, -1.0, 1.0) * (1 - 0.55 * highSpeedBlend)
    : 0;
  const swayTargetY = dragging
    ? clamp(st.velY / 13.0, -1.0, 1.0) * (1 - 0.75 * highSpeedBlend)
    : 0;

  // Determine whether deceleration / sharp direction reversal should snap airborne drops right back!
  const decelDot = speed > 1.0 ? (st.velX * accX + st.velY * accY) / speed : 0;
  const hardBraking = !dragging || speed < 5.5 || decelDot < -28.0;

  for (let s = 0; s < substeps; s++) {
    // 1. Main body elastic stretch/squash spring (fast, energetic, decisive settle: omega=25, zeta=0.47)
    const stOmega = 25.0;
    const stZeta = 0.47;
    const stAcc = -stOmega * stOmega * (st.stretch - targetStretch) - 2 * stZeta * stOmega * st.stretchVel;
    st.stretchVel += stAcc * h;
    st.stretch = clamp(st.stretch + st.stretchVel * h, -0.155, 0.28);

    // Taper eases in smoothly across the onset transition and drops briskly on impact squash or slow carry
    const taperTarget = st.stretch > 0.015 ? targetTaper * smoothstep(0.015, 0.18, st.stretch) : 0;
    const taperRate = taperTarget > st.taper ? 9.5 : 26.0;
    st.taper += (taperTarget - st.taper) * (1 - Math.exp(-h * taperRate));

    // Decay impact axis dominance smoothly once squash rebound finishes
    st.impactWeight *= Math.exp(-h * 7.2);

    // 2. Scruff-lift / landing-settle spring (soft weight + clean cushioned rebound)
    const liftOmega = 19.5;
    const liftZeta = 0.50;
    const liftAcc = -liftOmega * liftOmega * (st.lift - targetLift) - 2 * liftZeta * liftOmega * st.liftVel;
    st.liftVel += liftAcc * h;
    st.lift = clamp(st.lift + st.liftVel * h, -0.45, 1.25);

    // 3. Weighted soft-plush pendulum lag spring (Disney Weight & Follow-Through for everyday carry)
    const swayOmega = 14.0;
    const swayZeta = 0.49;
    st.swayVX += (-swayOmega * swayOmega * (st.swayX - swayTargetX) - 2 * swayZeta * swayOmega * st.swayVX) * h;
    st.swayVY += (-swayOmega * swayOmega * (st.swayY - swayTargetY) - 2 * swayZeta * swayOmega * st.swayVY) * h;
    st.swayX = clamp(st.swayX + st.swayVX * h, -1.25, 1.25);
    st.swayY = clamp(st.swayY + st.swayVY * h, -1.25, 1.25);

    // 4. Capillary impact ripple decay
    if (st.rippleEnergy > 0.001) {
      st.rippleAge += h;
      st.rippleEnergy *= Math.exp(-h * 12.0);
      if (st.rippleEnergy < 0.002) st.rippleEnergy = 0;
    }

    // 5. Soft phase-lagging collar spring (gently bounded so collar hugs chin cleanly)
    const colTargetX = dragging
      ? clamp(-st.swayX * 0.020 * (1 - highSpeedBlend) - st.velX * 0.0022 * highSpeedBlend, -0.044, 0.044)
      : 0;
    const colTargetY = dragging
      ? clamp(-st.swayY * 0.014 * (1 - highSpeedBlend) - st.velY * 0.0020 * highSpeedBlend - 0.008, -0.042, 0.026)
      : 0;
    const colOmega = 15.0;
    const colZeta = 0.48;
    st.collarVX += (-colOmega * colOmega * (st.collarX - colTargetX) - 2 * colZeta * colOmega * st.collarVX) * h;
    st.collarVY += (-colOmega * colOmega * (st.collarY - colTargetY) - 2 * colZeta * colOmega * st.collarVY) * h;
    st.collarX = clamp(st.collarX + st.collarVX * h, -0.052, 0.052);
    st.collarY = clamp(st.collarY + st.collarVY * h, -0.048, 0.032);

    // 6. Satellite ink droplets (Drop 1 = primary, Drop 2 = secondary micro-drop with overlapping stagger)
    stepOneDroplet(st, st.drop1, h, hardBraking, 1.0, false);
    stepOneDroplet(st, st.drop2, h, hardBraking, 0.52, st.drop1.phase === 'snap' && st.drop1.age < 0.052);
  }

  // Compute exact capillary ripple waveform (signed dimple-rebound oscillation)
  const rippleAmp =
    st.rippleEnergy > 0.002
      ? st.rippleEnergy * 0.036 * Math.sin(st.rippleAge * 38.0 + 0.4)
      : 0;

  // Blend active deformation axis between flow direction and impact direction
  const iw = clamp(st.impactWeight, 0, 1);
  let defAx = st.axisX * (1 - iw) + st.impactAxisX * iw;
  let defAy = st.axisY * (1 - iw) + st.impactAxisY * iw;
  const defLen = Math.hypot(defAx, defAy);
  if (defLen > 1e-4) {
    defAx /= defLen;
    defAy /= defLen;
  } else {
    defAx = st.impactAxisX;
    defAy = st.impactAxisY;
  }

  // Zero-drift rest snap when completely calm
  const isQuiet =
    !dragging &&
    speed < 0.04 &&
    Math.abs(st.stretch) < 0.0015 &&
    Math.abs(st.stretchVel) < 0.01 &&
    Math.abs(st.lift) < 0.0015 &&
    Math.abs(st.liftVel) < 0.01 &&
    Math.hypot(st.swayX, st.swayY) < 0.003 &&
    Math.hypot(st.swayVX, st.swayVY) < 0.02 &&
    st.rippleEnergy < 0.002 &&
    Math.hypot(st.collarX, st.collarY) < 0.001 &&
    Math.hypot(st.collarVX, st.collarVY) < 0.01 &&
    st.drop1.phase === 'idle' &&
    st.drop2.phase === 'idle';

  if (isQuiet) {
    st.velX = 0;
    st.velY = 0;
    st.stretch = 0;
    st.stretchVel = 0;
    st.taper = 0;
    st.lift = 0;
    st.liftVel = 0;
    st.swayX = 0;
    st.swayY = 0;
    st.swayVX = 0;
    st.swayVY = 0;
    st.rippleEnergy = 0;
    st.collarX = 0;
    st.collarY = 0;
    st.collarVX = 0;
    st.collarVY = 0;
    st.impactWeight = 0;
  }

  // Volume-conserving soft plush lift, vertical carry weight & gentle landing cushion.
  const liftPos = Math.max(st.lift, 0);
  const liftNeg = Math.max(-st.lift, 0);
  const vySoft = st.swayY * (1 - highSpeedBlend);
  const liftScaleY = 0.038 * liftPos - 0.082 * liftNeg + 0.036 * vySoft;
  const liftScaleX = -0.032 * liftPos + 0.076 * liftNeg - 0.032 * vySoft;
  const liftPosY = -0.016 * liftPos - 0.032 * liftNeg - 0.016 * vySoft;

  // Low speed: weighted center of mass trails softly behind the held crown;
  // High speed: smoothly blends into forward aerodynamic lead while trailing droplets detach.
  const leadScale = dragging ? highSpeedBlend * 0.038 : 0;
  const bodyLeadX =
    -st.swayX * 0.028 * (1 - highSpeedBlend) +
    (speed > 0.5 ? (st.velX / speed) * leadScale : 0);
  const bodyLeadY = speed > 0.5 ? (st.velY / speed) * leadScale : 0;

  // Consistent physical roll & soft plush belly lag:
  // Moving right (velX > 0) -> swayX > 0 -> bodyTilt > 0 (top leads right, plump bottom swings left!)
  // and carryShear > 0 (soft bottom trails left, fading smoothly to 0 at high speed).
  const bodyTilt = clamp(
    st.swayX * 0.148 + clamp(st.velX * 0.0032, -0.075, 0.075) * highSpeedBlend,
    -0.22,
    0.22,
  );
  const carryShear = isQuiet ? 0 : clamp(st.swayX * 0.092 * (1 - highSpeedBlend), -0.095, 0.095);
  const gazeBiasX = dragging ? clamp(st.velX / 20, -0.58, 0.58) : 0;
  const gazeBiasY = dragging ? clamp(st.velY / 20, -0.45, 0.45) : 0;
  const eyeBoost = dragging ? smoothstep(LIQUID_ONSET_SPEED, 28.0, speed) * 0.07 : 0;
  const earWindX = clamp(
    st.swayX * 0.85 * (1 - highSpeedBlend) + st.velX * 0.14 * highSpeedBlend - st.collarVX * 0.50,
    -3.5,
    3.5,
  );
  const earWindY = clamp(
    st.swayY * 0.70 * (1 - highSpeedBlend) + st.velY * 0.14 * highSpeedBlend - st.collarVY * 0.50,
    -3.5,
    3.5,
  );
  // Collar swings in the same lag direction as collarX (collarX < 0 moving right -> collarSwing < 0 shifts bottom left).
  const collarSwing = clamp(st.collarX * 2.8, -0.24, 0.24);

  return {
    active: !isQuiet,
    dragDeform: isQuiet ? [1, 0, 0, 0] : [defAx, defAy, st.stretch, st.taper * (1 - iw * 0.8)],
    drop1:
      st.drop1.phase === 'idle'
        ? [0, 0, 0, 0]
        : [st.drop1.x, st.drop1.y, st.drop1.radius, st.drop1.blendK],
    drop1Vel:
      st.drop1.phase === 'idle'
        ? [1, 0, 0, 0]
        : [st.drop1.dirX, st.drop1.dirY, st.drop1.elongation, st.drop1.meniscus],
    drop2:
      st.drop2.phase === 'idle'
        ? [0, 0, 0, 0]
        : [st.drop2.x, st.drop2.y, st.drop2.radius, st.drop2.blendK],
    drop2Vel:
      st.drop2.phase === 'idle'
        ? [1, 0, 0, rippleAmp]
        : [st.drop2.dirX, st.drop2.dirY, st.drop2.elongation, rippleAmp],
    dragSecondary: [st.rippleDirX, st.rippleDirY, st.collarX, st.collarY],
    bodyLeadX,
    bodyLeadY,
    liftScaleX,
    liftScaleY,
    liftPosY,
    bodyTilt,
    carryShear,
    gazeBiasX,
    gazeBiasY,
    eyeBoost,
    earWindX,
    earWindY,
    collarSwing,
    impactCount: st.totalImpacts - stepImpactsBefore,
  };
}

function stepOneDroplet(
  st: LiquidDragState,
  drop: SatelliteDroplet,
  h: number,
  hardBraking: boolean,
  massWeight: number,
  staggerHold: boolean,
) {
  if (drop.cooldown > 0) drop.cooldown = Math.max(0, drop.cooldown - h);
  if (drop.phase === 'idle') {
    drop.radius = 0;
    drop.blendK = 0;
    drop.elongation = 0;
    drop.meniscus = 0;
    return;
  }

  drop.age += h;
  const dist = Math.hypot(drop.x, drop.y);
  const radX = dist > 1e-5 ? drop.x / dist : drop.dirX;
  const radY = dist > 1e-5 ? drop.y / dist : drop.dirY;
  // Trailing silhouette extends slightly further when the cat is stretched along the same axis
  const stretchAlign = Math.abs(radX * st.axisX + radY * st.axisY);
  const effectiveBodyR = BODY_SURFACE_R + Math.max(st.stretch, 0) * 0.20 * stretchAlign;

  if (drop.phase === 'out') {
    // Aerodynamic drag slows outward flight cleanly into a crisp readable apex (Disney Slow-Out!)
    // without prematurely drifting inward before snap-back fires.
    const dragK = 7.4;
    const vRadNow = drop.vx * radX + drop.vy * radY;
    const brakeAtCap = vRadNow > 0 ? smoothstep(drop.maxDist * 0.72, drop.maxDist, dist) * 24.0 * vRadNow : 0;
    drop.vx += (-dragK * drop.vx - radX * brakeAtCap) * h;
    drop.vy += (-dragK * drop.vy - radY * brakeAtCap) * h;

    // Gentle inertial carry while the cat is flying fast away from the droplet so it trails
    // cleanly in open air at crisp separation, rather than collapsing mid-fling.
    const catSpeed = Math.hypot(st.velX, st.velY);
    if (st.dragging && catSpeed > LIQUID_ONSET_SPEED * 0.85 && drop.age < drop.maxFlight * 0.85 && dist < drop.maxDist * 0.94) {
      const awayDot = -(st.velX * radX + st.velY * radY) / catSpeed;
      if (awayDot > 0.2) {
        const carry = clamp(catSpeed * 0.34 * awayDot, 0, 9.0);
        drop.vx += radX * carry * h;
        drop.vy += radY * carry * h;
      }
    }

    drop.x += drop.vx * h;
    drop.y += drop.vy * h;

    // Enforce absolute containment inside safe transparent boundary
    let newDist = Math.hypot(drop.x, drop.y);
    if (newDist > drop.maxDist) {
      const k = drop.maxDist / newDist;
      drop.x *= k;
      drop.y *= k;
      // Remove outward radial velocity cleanly at apex
      const vRad = drop.vx * radX + drop.vy * radY;
      if (vRad > 0) {
        drop.vx -= radX * vRad;
        drop.vy -= radY * vRad;
      }
      newDist = drop.maxDist;
    }

    if (newDist > drop.peakDist) drop.peakDist = newDist;
    const radialVel = drop.vx * radX + drop.vy * radY;

    // Radius blooms quickly to full crisp droplet size as it exits the neck
    const emerge = smoothstep(0.28, 0.50, newDist);
    drop.radius = drop.baseR * (0.68 + 0.32 * emerge);

    // Dynamic surface-tension pinch-off: drops quadratically to EXACTLY 0 once clear of the tail!
    const gap = newDist - (effectiveBodyR + drop.radius);
    if (gap > 0.06) drop.cleared = true;
    const pinch = drop.cleared ? 0 : 1 - smoothstep(-0.03, 0.10, gap);
    drop.blendK = 0.092 * pinch * pinch;
    drop.meniscus = drop.cleared ? 0 : smoothstep(-0.04, 0.025, gap) * (1 - smoothstep(0.025, 0.10, gap));

    // Velocity-aligned aerodynamic teardrop orientation & streak elongation
    const dropSpd = Math.hypot(drop.vx, drop.vy);
    if (dropSpd > 0.6) {
      drop.dirX = drop.vx / dropSpd;
      drop.dirY = drop.vy / dropSpd;
    } else if (catSpeed > 4.0) {
      // Riding the fast slipstream: point sleekly along the travel line (leading dome toward cat, tail trailing)
      drop.dirX = st.velX / catSpeed;
      drop.dirY = st.velY / catSpeed;
    } else {
      drop.dirX = radX;
      drop.dirY = radY;
    }
    // Crisp round bead at apex (slow-out), sleek teardrop while streaking out or riding fast slipstream!
    const slipEl = st.dragging && !hardBraking ? clamp((catSpeed - 6.0) / 36.0, 0, 0.42) : 0;
    const targetEl = clamp(Math.max(dropSpd / 11.0, slipEl), 0, 0.72);
    drop.elongation += (targetEl - drop.elongation) * (1 - Math.exp(-h * 28));

    // Check if the droplet should flip into HIGH-SPEED SNAP-BACK!
    // Trigger on: braking/release after brief readability, reversal (cat moving back toward drop),
    // reaching apex when not in sustained fast flight, or exceeding maxFlight.
    const catTowardDrop = st.velX * radX + st.velY * radY;
    const reversed = catTowardDrop > 4.0 && drop.age > 0.032;
    const cruisingFast = st.dragging && !hardBraking && !reversed && catSpeed > DETACH1_SPEED;
    const reachedApex = !cruisingFast && drop.age >= 0.05 && radialVel <= 0.45 && newDist >= 0.56;
    const shouldSnap =
      !staggerHold &&
      (drop.age >= drop.maxFlight ||
        reversed ||
        (hardBraking && drop.age >= 0.048) ||
        reachedApex);

    if (shouldSnap) {
      drop.phase = 'snap';
      drop.age = 0;
      drop.blendK = 0;
      drop.meniscus = 0;
      drop.cleared = true;
      // Kill residual outward drift so the whip-in starts with electric decisiveness!
      if (radialVel > 0) {
        drop.vx -= radX * radialVel * 0.85;
        drop.vy -= radY * radialVel * 0.85;
      }
    }
    return;
  }

  // ── PHASE 'snap': ASYMMETRIC HIGH-SPEED WHIP-BACK (FAST-IN!) ─────────────────────────────
  // Aim directly toward the cat core (0, -0.02). Nonlinear accelerating force ramps UP as snap
  // progresses and distance shrinks — creating explosive Disney Fast-In spacing instead of
  // sluggish linear spring creep!
  const toX = -drop.x;
  const toY = -0.02 - drop.y;
  const toDist = Math.hypot(toX, toY);
  const homeX = toDist > 1e-5 ? toX / toDist : -radX;
  const homeY = toDist > 1e-5 ? toY / toDist : -radY;

  // Damp tangential drift rapidly so it carves a crisp homing arc right into the cat
  const vIn = drop.vx * homeX + drop.vy * homeY;
  const vTanX = drop.vx - homeX * vIn;
  const vTanY = drop.vy - homeY * vIn;
  const tanDamp = Math.exp(-h * 16.0);

  // Accelerating snap-back force: explosive Disney Fast-In whip! Starts sharp and ramps rapidly
  // so spacing accelerates frame-over-frame into a sleek dart slamming home in ~90-120ms.
  const snapAccel = 86.0 + 420.0 * drop.age + 16.0 / (toDist + 0.14);
  const nextVIn = clamp(vIn + snapAccel * h, -1.5, 28.0);
  drop.vx = homeX * nextVIn + vTanX * tanDamp;
  drop.vy = homeY * nextVIn + vTanY * tanDamp;

  drop.x += drop.vx * h;
  drop.y += drop.vy * h;

  const newDist = Math.hypot(drop.x, drop.y + 0.02);
  const dropSpd = Math.hypot(drop.vx, drop.vy);

  // Nose points sharply INTO the cat body; streak elongates aggressively with speed!
  if (dropSpd > 0.5) {
    drop.dirX = drop.vx / dropSpd;
    drop.dirY = drop.vy / dropSpd;
  } else {
    drop.dirX = homeX;
    drop.dirY = homeY;
  }
  const targetEl = clamp(dropSpd / 9.2, 0.22, 0.96);
  drop.elongation += (targetEl - drop.elongation) * (1 - Math.exp(-h * 38));

  // STRICTLY ZERO sticky bridge in open air! Only a 1-frame splash merge right as it pierces the rim!
  const gap = newDist - (effectiveBodyR + drop.baseR);
  const splash = 1 - smoothstep(-0.04, 0.035, gap);
  drop.blendK = 0.068 * splash;
  drop.meniscus = 0;
  drop.radius = drop.baseR * smoothstep(0.18, 0.34, newDist);

  // High-speed impact & absorption!
  if (newDist <= 0.31 || drop.age > 0.32) {
    const impactEnergy = clamp((dropSpd / 16.0) * massWeight, 0.25, 1.0);
    triggerImpact(st, homeX, homeY, impactEnergy);
    drop.phase = 'idle';
    drop.x = 0;
    drop.y = 0;
    drop.vx = 0;
    drop.vy = 0;
    drop.radius = 0;
    drop.blendK = 0;
    drop.elongation = 0;
    drop.meniscus = 0;
    drop.age = 0;
    drop.cooldown = 0.11;
    drop.cleared = false;
  }
}
