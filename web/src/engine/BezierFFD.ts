import type { CompiledHeadPoseCalibration, HeadPosePartId } from './HeadPoseCalibration.ts';

/** Cubic FFD for expressions, pose filtering and rig-relative head projection. */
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
  scale: number,
  turn: HeadTurn
): void {
  // Local contour sculpt is separate from the skull rotation. The same canvas
  // can carry very different head sizes, so use the face radius for yaw.
  const c = turn.cheek;
  const e = turn.temple;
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
  dx[13] = turn.jaw + 0.95 * d;
  dx[14] = turn.jaw + 0.95 * d;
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

// Each channel has five poses at -1, -.5, 0, .5 and 1. Cubic Hermite
// interpolation shares the tangent on both sides of every interior pose.
function poseCurve(t: number, a: number, b: number, c: number, d: number, e: number): number {
  const u = t * 2;
  if (u < -1) return hermite(u + 2, a, b, b - a, (c - a) / 2);
  if (u < 0) return hermite(u + 1, b, c, (c - a) / 2, (d - b) / 2);
  if (u < 1) return hermite(u, c, d, (d - b) / 2, (e - c) / 2);
  return hermite(u - 1, d, e, (e - c) / 2, e - d);
}

function hermite(t: number, a: number, b: number, da: number, db: number): number {
  return a + t * (da + t * (3 * (b - a) - 2 * da - db + t * (da + db - 2 * (b - a))));
}

const fullYaw = softKneeSigned(1);
export type HeadTurn = ReturnType<typeof sampleHeadTurn>;

export function sampleHeadTurn(ax: number, radius: number) {
  const t = clamp(ax / fullYaw, -1, 1);
  const angle = poseCurve(t, -29, -15, 0, 15, 29) * Math.PI / 180;
  return {
    t, sin: Math.sin(angle), cos: Math.cos(angle),
    cheek: radius * poseCurve(t, -.31, -.159, 0, .159, .31),
    temple: radius * poseCurve(t, -.052, -.037, 0, .037, .052),
    jaw: radius * poseCurve(t, -.112, -.047, 0, .047, .112),
  };
}

export interface HeadProjectionCtx {
  calibration?: CompiledHeadPoseCalibration | null;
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
  turn: HeadTurn;
}

// Project a socket once, then place lashes, whites, the stencil and the iris
// in its local frame. Applying the dome to each eye vertex again squeezes
// the far eye twice. The two sockets retain their own original centers.
export function createEyeSocket(
  centerX: number, centerY: number, halfWidth: number, side: -1 | 1, ctx: HeadProjectionCtx
) {
  const { turn, faceRxPx, headPivotX } = ctx;
  const x = centerX - headPivotX;
  const u = x / faceRxPx;
  const z = .55 * faceRxPx * Math.max(.25, 1 - .72 * u * u);
  const sideTurn = turn.t * side;
  const far = Math.max(0, sideTurn);
  const tuck = faceRxPx * side * far * far * (.045 + .20 * (1 - far));
  return {
    side, centerX, centerY, halfWidth,
    projectedX: x * turn.cos + z * turn.sin - tuck,
    width: poseCurve(sideTurn, 1.02, 1.018, 1, .897, .755),
    height: 1 - .026 * far * far,
    outerPull: side * far * far * (2 - far) * .043 * halfWidth,
  };
}

export type EyeSocket = ReturnType<typeof createEyeSocket>;

// The smile arch peaks at .75 and spans half the sclera. Reserve 20%
// of the remaining vertical space for the lower rows during a blink.
export function scleraSmileLift(smile: number, scale: number, openScale: number, height: number) {
  return Math.min(Math.max(0, smile)*3.8*scale, .8*(height-1)*openScale/1.5);
}

/** The sclera mesh and its iris stencil must enter the same calibration field. */
export function scleraY(
  y: number, u: number, v: number, closeLineY: number, openScale: number, smileLift: number
): number {
  let result = closeLineY + (y - closeLineY) * openScale;
  if (v > 0.5 && smileLift > 0) {
    result -= smileLift * evalBezier1D(u, 0, 1, 1, 0) * ((v - 0.5) / 0.5);
  }
  return result;
}

/** Keep the open lash mesh ordered as it approaches the raised lower lash.
 * v is measured on the padded mesh, so the travel budget uses its full height. */
export function eyelidY(
  y: number, u: number, v: number, open: number, smile: number,
  scale: number, eyeHeight: number, meshHeight: number
): number {
  const upper = 1 - smoothstep01((v - .58) / .22);
  const arch = evalBezier1D(u, .48, 1.12, 1.12, .48);
  const drop = Math.max(0, 1-open) * Math.max(26, eyeHeight*.62) * arch
    - Math.max(0, open-1) * Math.max(16, eyeHeight*.3) * arch;
  const lift = Math.max(0, smile) * 3.5 * scale * evalBezier1D(u, .1, 1, 1, .1);
  const requested = y + drop*upper - lift*(1-upper);
  if (open >= 1 || !upper) return requested;

  // Measure travel relative to the smiling lower row. Leave 18% of the
  // vertical distance to v=.80, easing into the limit before rows collide.
  const limit = (.80-v) * meshHeight * .82;
  const travel = (drop+lift) * upper;
  if (travel <= .8*limit) return requested;
  return y - lift + softKneeSigned(travel, .8*limit, limit);
}

export function projectEyePoint(
  x: number, y: number, socket: EyeSocket, ctx: HeadProjectionCtx, out: Float32Array, idx: number,
  partId: HeadPosePartId = socket.side < 0 ? 'eye_L' : 'eye_R'
): void {
  const dx = x - socket.centerX;
  const u = clamp(dx / socket.halfWidth, -1.45, 1.45);
  const lx = socket.projectedX + dx * socket.width - socket.outerPull * u * u;
  const sy = socket.centerY + (y - socket.centerY) * socket.height;
  finishProjection(x, sy, lx, .78, .74, ctx, out, idx, partId, x, y);
}

/** Orthographic rotation of a shallow dome. The silhouette follows only
 * part of the cosine contraction, since the visible skull contour changes
 * as it turns. The back curtain has negative depth. */
export function projectHeadPoint(
  x: number, y: number, depthX: number, depthY: number, foreshorten: number,
  ctx: HeadProjectionCtx, out: Float32Array, outIdx: number,
  partId?: HeadPosePartId, sampleX = x, sampleY = y
): void {
  const { headPivotX, faceRxPx, turn } = ctx;
  const dx = x - headPivotX;
  const u = dx / faceRxPx;
  const depth = depthX > 0 ? depthX / (1 + u * u * (1 + 1.1 * u * u)) : depthX * .55;
  const z = .72 * faceRxPx * depth;
  const lx = dx * lerp(1, turn.cos, foreshorten * 6) + z * turn.sin;
  finishProjection(x, y, lx, depth, depthY, ctx, out, outIdx, partId, sampleX, sampleY);
}

// Synchronous scratch shared by vertex projections, never returned to callers.
const correction: [number, number] = [0, 0];

function finishProjection(
  x: number, y: number, lx: number, depthX: number, depthY: number,
  ctx: HeadProjectionCtx, out: Float32Array, idx: number,
  partId: HeadPosePartId | undefined, sampleX: number, sampleY: number
): void {
  const { headPivotX, headPivotY, headCenterY, faceRxPx, faceRyPx, ax, ay, scale, totalHeadRot } = ctx;
  const nx = clamp((x - headPivotX) / (faceRxPx * 1.25), -1.6, 1.6);
  const ny = clamp((y - headCenterY) / (faceRyPx * 1.25), -1.6, 1.6);
  lx += ax * ay * ny * 3.2 * scale * depthX;
  let ly = y - headPivotY - ay * scale * (11.2 * depthY + nx * nx * 2.4 * depthX + ax * nx * 2.8 * depthY);

  if (partId && ctx.calibration) {
    ctx.calibration.samplePartDelta(partId, sampleX, sampleY, correction);
    // Skip even +0 to preserve signed zero in the baseline.
    if (correction[0] !== 0) lx += correction[0];
    if (correction[1] !== 0) ly += correction[1];
  }
  const cosR = Math.cos(totalHeadRot);
  const sinR = Math.sin(totalHeadRot);
  out[idx] = ctx.deformedHeadX + lx * cosR - ly * sinR;
  out[idx + 1] = ctx.deformedHeadY + lx * sinR + ly * cosR;
}
