/**
 * 1D & 4x4 Cubic Bezier Free-Form Deformation (FFD) + C2 Soft-Knee Pose Buffers +
 * 2.5D Cylindrical/Spherical Dome Head Projection.
 *
 * Designed to eliminate single-illustration 2.5D side-turn artifacts:
 * 1. C2-continuous soft-knee hydraulic yaw/pitch cushion prevents extreme-angle mesh tearing.
 * 2. C-infinity smooth foreshortening eliminates the nose/mouth centerline crease at rawLx = 0.
 * 3. Elliptic dome depth falloff + unified eye-socket foreshortening keep the far eye & lashes
 *    strictly inside the anime 3/4 ogee cheek silhouette (temple indent + rounded cheek-apple).
 */

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/** C2-continuous quintic smoothstep for invisible skull/neck seam glue */
export function smooth5(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * c * (c * (6 * c - 15) + 10);
}

/**
 * C2-continuous odd soft-knee hydraulic cushion:
 * - Exact 1:1 linear response in the sweet spot |x| <= knee (f'(k) = 1, f''(k) = 0).
 * - Smooth tanh compression above knee, asymptotically bounded by +/-maxOut.
 */
export function softKneeSigned(x: number, knee = 0.52, maxOut = 0.82): number {
  const abs = Math.abs(x);
  if (abs <= knee) return x;
  const span = Math.max(0.05, maxOut - knee);
  return Math.sign(x) * (knee + span * Math.tanh((abs - knee) / span));
}

/**
 * 2nd-order critically/near-critically damped spring buffer for organic pose transitions
 * (smooth ease-in acceleration from rest + hydraulic deceleration cushion into side views).
 */
export class PoseSpringBuffer {
  public value = 0;
  public velocity = 0;

  constructor(initial = 0) {
    this.value = initial;
  }

  public reset(v = 0): void {
    this.value = v;
    this.velocity = 0;
  }

  public step(target: number, dtSec: number, freqHz: number, dampingRatio = 0.92): number {
    const dt = clamp(dtSec, 0.001, 0.05);
    const w = 2 * Math.PI * Math.max(0.2, freqHz);
    const zeta = Math.max(0.35, dampingRatio);
    const h = dt * 0.25;
    for (let i = 0; i < 4; i++) {
      const accel = -w * w * (this.value - target) - 2 * zeta * w * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/** 1D cubic Bernstein polynomial evaluation */
export function evalBezier1D(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const u = clamp(t, 0, 1);
  const inv = 1 - u;
  const inv2 = inv * inv;
  const u2 = u * u;
  return inv2 * inv * p0 + 3 * inv2 * u * p1 + 3 * inv * u2 * p2 + u2 * u * p3;
}

export interface HeadWarpGrid {
  dx: Float32Array; // 16 control point X offsets (4x4 row-major)
  dy: Float32Array; // 16 control point Y offsets (4x4 row-major)
}

export function createHeadWarpGrid(): HeadWarpGrid {
  return {
    dx: new Float32Array(16),
    dy: new Float32Array(16),
  };
}

/**
 * Populates a 4x4 Cubic Bezier FFD displacement grid for `head_base` with an authentic
 * anime 3/4 ogee silhouette (subtle far eye-socket indent + cute rounded cheek-apple support
 * + gentle chin shift) so turning never produces a flat/sunken far cheek or eye overrun.
 */
export function populateHeadWarp(
  grid: HeadWarpGrid,
  ax: number,
  ay: number,
  mouthOpen: number,
  smileLift: number,
  scale: number
): void {
  const c = ax * 13.2 * scale;
  const e = ax * 3.4 * scale;
  const fL = Math.max(0, -ax) * 7.2 * scale; // far-left contour sculpt when turning left
  const fR = Math.max(0, ax) * 7.2 * scale;  // far-right contour sculpt when turning right
  const p = -ay * 6.2 * scale;
  const d = ax * ay * scale;
  const jawDrop = mouthOpen * 4.5 * scale;
  const cheekUp = Math.max(0, smileLift) * 5.6 * scale;
  const cheekFull = Math.max(0, smileLift) * 1.8 * scale;

  const dx = grid.dx;
  const dy = grid.dy;

  // Row 0: crown / forehead
  dx[0] = 0.42 * e + 0.36 * fL - 2.0 * d;
  dx[1] = 0.48 * c - 1.1 * d;
  dx[2] = 0.48 * c - 1.1 * d;
  dx[3] = 0.42 * e - 0.36 * fR - 2.0 * d;
  dy[0] = 0.25 * p + 2.2 * d;
  dy[1] = 0.68 * p;
  dy[2] = 0.68 * p;
  dy[3] = 0.25 * p - 2.2 * d;

  // Row 1: eye sockets / temples (gentle far-temple indent creates anime 3/4 upper-cheek curve)
  dx[4] = 0.58 * e + 0.56 * fL;
  dx[5] = 1.12 * c;
  dx[6] = 1.12 * c;
  dx[7] = 0.58 * e - 0.56 * fR;
  dy[4] = 0.35 * p + 3.1 * d - cheekUp * 0.25;
  dy[5] = 0.94 * p + 0.85 * d - cheekUp * 0.35;
  dy[6] = 0.94 * p - 0.85 * d - cheekUp * 0.35;
  dy[7] = 0.35 * p - 3.1 * d - cheekUp * 0.25;

  // Row 2: cheek apples / beauty mark (stays softly rounded on far side — anime 3/4 mochi cheek!)
  const farCheekLiftL = Math.max(0, -ax) * 1.6 * scale;
  const farCheekLiftR = Math.max(0, ax) * 1.6 * scale;
  dx[8] = 0.72 * e + 0.14 * fL + 1.3 * d - cheekFull;
  dx[9] = 1.16 * c - cheekFull * 0.35;
  dx[10] = 1.16 * c + cheekFull * 0.35;
  dx[11] = 0.72 * e - 0.14 * fR + 1.3 * d + cheekFull;
  dy[8] = 0.25 * p + 2.0 * d - cheekUp * 0.85 - farCheekLiftL;
  dy[9] = 0.7 * p - cheekUp;
  dy[10] = 0.7 * p - cheekUp;
  dy[11] = 0.25 * p - 2.0 * d - cheekUp * 0.85 - farCheekLiftR;

  // Row 3: jaw / chin (chin apex shifts smoothly toward turn direction, far jaw tucks cleanly)
  const farJawLiftL = Math.max(0, -ax) * 4.2 * scale;
  const farJawLiftR = Math.max(0, ax) * 4.2 * scale;
  dx[12] = 0.34 * e + 0.44 * fL + 1.3 * d;
  dx[13] = 0.64 * c + 0.95 * d;
  dx[14] = 0.64 * c + 0.95 * d;
  dx[15] = 0.34 * e - 0.44 * fR + 1.3 * d;
  dy[12] = -farJawLiftL;
  dy[13] = jawDrop + 0.24 * p;
  dy[14] = jawDrop + 0.24 * p;
  dy[15] = -farJawLiftR;
}

/**
 * Evaluates a 4x4 tensor-product cubic Bezier surface at normalized `(u, v)` in [0, 1]^2.
 */
export function evalBezier4x4(
  u: number,
  v: number,
  grid: HeadWarpGrid,
  out: [number, number]
): void {
  const uc = clamp(u, 0, 1);
  const vc = clamp(v, 0, 1);
  const iu = 1 - uc;
  const iv = 1 - vc;

  const bu0 = iu * iu * iu;
  const bu1 = 3 * iu * iu * uc;
  const bu2 = 3 * iu * uc * uc;
  const bu3 = uc * uc * uc;

  const bv0 = iv * iv * iv;
  const bv1 = 3 * iv * iv * vc;
  const bv2 = 3 * iv * vc * vc;
  const bv3 = vc * vc * vc;

  const dx = grid.dx;
  const dy = grid.dy;

  const r0x = bu0 * dx[0] + bu1 * dx[1] + bu2 * dx[2] + bu3 * dx[3];
  const r1x = bu0 * dx[4] + bu1 * dx[5] + bu2 * dx[6] + bu3 * dx[7];
  const r2x = bu0 * dx[8] + bu1 * dx[9] + bu2 * dx[10] + bu3 * dx[11];
  const r3x = bu0 * dx[12] + bu1 * dx[13] + bu2 * dx[14] + bu3 * dx[15];

  const r0y = bu0 * dy[0] + bu1 * dy[1] + bu2 * dy[2] + bu3 * dy[3];
  const r1y = bu0 * dy[4] + bu1 * dy[5] + bu2 * dy[6] + bu3 * dy[7];
  const r2y = bu0 * dy[8] + bu1 * dy[9] + bu2 * dy[10] + bu3 * dy[11];
  const r3y = bu0 * dy[12] + bu1 * dy[13] + bu2 * dy[14] + bu3 * dy[15];

  out[0] = bv0 * r0x + bv1 * r1x + bv2 * r2x + bv3 * r3x;
  out[1] = bv0 * r0y + bv1 * r1y + bv2 * r2y + bv3 * r3y;
}

/**
 * Shared cylindrical horizontal foreshortening for all layers of an eye socket
 * (eye_white, stencil mask contour, iris, eyelids, and eyebrow) anchored around a single
 * anatomical socket center so lashes, sclera, and iris never drift apart on 3/4 turns.
 *
 * Models cos(phi0 + theta)/cos(phi0): near eye opens subtly (+2%), far eye narrows smoothly
 * (~30% at full cushioned turn) with progressive outer-corner wrap away from the cheek edge.
 */
export function projectEyeTurnX(
  rx: number,
  socketCenterX: number,
  socketHalfWidth: number,
  side: -1 | 1,
  ax: number
): number {
  const dx = rx - socketCenterX;
  const halfW = Math.max(22, socketHalfWidth);
  const turn = ax * side; // > 0 on far turning side, < 0 on near side
  const baseScale = 1 - 0.19 * turn - 0.19 * turn * Math.tanh(2.2 * turn);
  const farTurn = Math.max(0, turn);
  const localU = clamp(dx / halfW, -1.45, 1.45);
  // Subtle quadratic outer-corner wrap on the far eye (strictly monotonic: d(x')/d(rx) > 0.55)
  const outerPull = 0.048 * farTurn * halfW * localU * localU * side;
  return socketCenterX + dx * baseScale - outerPull;
}

export interface HeadProjectionCtx {
  headPivotX: number;
  headPivotY: number;
  headCenterY: number;
  faceRxPx: number;
  faceRyPx: number;
  deformedHeadX: number;
  deformedHeadY: number;
  ax: number;
  ay: number;
  totalHeadRot: number;
  scale: number;
}

/**
 * 2.5D spherical/cylindrical head projection with:
 * - C-infinity smooth asymmetric foreshortening (zero slope crease at rawLx = 0).
 * - 3D elliptic facial dome depth falloff (center nose/lips/inner-eyes protrude most,
 *   outer temple features curve back toward the skull horizon so far eyes never poke outside cheeks).
 */
export function projectHeadPoint(
  x: number,
  y: number,
  depthX: number,
  depthY: number,
  foreshorten: number,
  ctx: HeadProjectionCtx,
  out: Float32Array,
  outIdx: number
): void {
  const {
    headPivotX,
    headPivotY,
    headCenterY,
    faceRxPx,
    faceRyPx,
    deformedHeadX,
    deformedHeadY,
    ax,
    ay,
    totalHeadRot,
    scale,
  } = ctx;

  const rawLx = x - headPivotX;
  const rawLy = y - headCenterY;
  const absAx = Math.abs(ax);
  const diag = ax * ay;

  const rxNorm = Math.max(70, faceRxPx);
  const ux = clamp(rawLx / rxNorm, -1.35, 1.35);

  // C-infinity smooth near/far foreshortening across the facial centerline (ux = 0)
  const sideCurve = Math.tanh(ux * 2.15) * ax; // > 0 on far side, < 0 on near side
  const asymScale = 1 - absAx * foreshorten * 0.92 - sideCurve * foreshorten * 0.62;

  // Elliptic 3D facial dome: high-depth foreground features (eyes/mouth/brows, depthX > 0.36)
  // taper smoothly in Z toward the outer temples so far features wrap inside the cheek horizon.
  // Squared positive sideCurve ensures C1 continuity (zero derivative jump) across ux = 0!
  const surfaceBlend = clamp((depthX - 0.36) / 0.46, 0, 1);
  const posSide = Math.max(0, sideCurve);
  const farHorizonTuck = posSide * posSide * 0.28 * surfaceBlend;
  const domeZ = 1 - 0.44 * Math.min(1.25, ux * ux) * surfaceBlend - farHorizonTuck;
  const effDepthX = depthX > 0 ? depthX * Math.max(0.32, domeZ) : depthX;

  let lx = rawLx * asymScale + ax * 14.2 * scale * effDepthX;
  let ly = y - headPivotY - ay * 11.2 * scale * depthY;

  // Spherical cheek curvature + diagonal coupling
  const nx = clamp(rawLx / Math.max(80, faceRxPx * 1.25), -1.6, 1.6);
  const ny = clamp(rawLy / Math.max(80, faceRyPx * 1.25), -1.6, 1.6);
  lx += diag * ny * 3.2 * scale * effDepthX;
  ly += -nx * nx * ay * 2.4 * scale * effDepthX - diag * nx * 2.8 * scale * depthY;

  const cosR = Math.cos(totalHeadRot);
  const sinR = Math.sin(totalHeadRot);
  out[outIdx] = deformedHeadX + lx * cosR - ly * sinR;
  out[outIdx + 1] = deformedHeadY + lx * sinR + ly * cosR;
}
