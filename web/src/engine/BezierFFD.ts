/**
 * 1D & 4x4 Cubic Bezier Free-Form Deformation (FFD) + 2.5D Spherical Head Projection.
 * Adapted from the proven Live2D-style math in `nano-live2d-studio` and `iki` for
 * smooth non-rigid head turns, eyelid arches, and lip-corner bending.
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
 * Populates a 4x4 Cubic Bezier FFD displacement grid for `head_base` so turning/nodding
 * produces spherical cheek/jaw volume rather than flat 2D translation.
 */
export function populateHeadWarp(
  grid: HeadWarpGrid,
  ax: number,
  ay: number,
  mouthOpen: number,
  smileLift: number,
  scale: number
): void {
  // Stronger spherical cheek/temple bulge with inward far-contour compression for real 2.5D head volume
  const c = ax * 13.8 * scale;
  const e = ax * 3.0 * scale;
  const fL = Math.max(0, -ax) * 9.5 * scale; // far-left contour pulls inward smoothly when turning left
  const fR = Math.max(0, ax) * 9.5 * scale;  // far-right contour pulls inward smoothly when turning right
  const p = -ay * 6.4 * scale;
  const d = ax * ay * scale;
  const jawDrop = mouthOpen * 4.5 * scale;
  // Anatomical zygomaticus (cheek-apple) lift when smiling: raises under-eye skin & beauty mark naturally!
  const cheekUp = Math.max(0, smileLift) * 5.6 * scale;
  const cheekFull = Math.max(0, smileLift) * 1.8 * scale;

  const dx = grid.dx;
  const dy = grid.dy;

  // Row 0: crown / forehead
  dx[0] = 0.42 * e + 0.52 * fL - 2.2 * d;
  dx[1] = 0.48 * c - 1.2 * d;
  dx[2] = 0.48 * c - 1.2 * d;
  dx[3] = 0.42 * e - 0.52 * fR - 2.2 * d;
  dy[0] = 0.25 * p + 2.4 * d;
  dy[1] = 0.68 * p;
  dy[2] = 0.68 * p;
  dy[3] = 0.25 * p - 2.4 * d;

  // Row 1: eyes / temples (peak 3D cylinder turn)
  dx[4] = 0.58 * e + 0.92 * fL;
  dx[5] = 1.16 * c;
  dx[6] = 1.16 * c;
  dx[7] = 0.58 * e - 0.92 * fR;
  dy[4] = 0.35 * p + 3.4 * d - cheekUp * 0.25;
  dy[5] = 0.96 * p + 0.9 * d - cheekUp * 0.35;
  dy[6] = 0.96 * p - 0.9 * d - cheekUp * 0.35;
  dy[7] = 0.35 * p - 3.4 * d - cheekUp * 0.25;

  // Row 2: cheeks / under-eye makeup & beauty mark (lifts & rounds softly on smile!)
  dx[8] = 0.68 * e + 1.05 * fL + 1.5 * d - cheekFull;
  dx[9] = 1.22 * c - cheekFull * 0.35;
  dx[10] = 1.22 * c + cheekFull * 0.35;
  dx[11] = 0.68 * e - 1.05 * fR + 1.5 * d + cheekFull;
  dy[8] = 0.25 * p + 2.2 * d - cheekUp * 0.85;
  dy[9] = 0.72 * p - cheekUp;
  dy[10] = 0.72 * p - cheekUp;
  dy[11] = 0.25 * p - 2.2 * d - cheekUp * 0.85;

  // Row 3: jaw / chin (near jaw rounds gently, far jaw lifts subtly into a 3/4 anime cheek contour!)
  const farJawLiftL = Math.max(0, -ax) * 3.8 * scale;
  const farJawLiftR = Math.max(0, ax) * 3.8 * scale;
  dx[12] = 0.28 * e + 0.58 * fL + 1.4 * d;
  dx[13] = 0.55 * c + 1.0 * d;
  dx[14] = 0.55 * c + 1.0 * d;
  dx[15] = 0.28 * e - 0.58 * fR + 1.4 * d;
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
 * 2.5D spherical head projection with asymmetric far/near foreshortening and
 * bilinear 4-corner coupling so diagonal head turns never shear flatly.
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

  // Asymmetric spherical foreshortening: far side compresses 1.45x, near side 0.55x
  const asymScale =
    rawLx * ax > 0
      ? 1 - absAx * foreshorten * 1.45
      : 1 - absAx * foreshorten * 0.55;

  let lx = rawLx * asymScale + ax * 14.2 * scale * depthX;
  let ly = y - headPivotY - ay * 11.2 * scale * depthY;

  // Spherical cheek curvature + diagonal coupling
  const nx = clamp(rawLx / Math.max(80, faceRxPx * 1.25), -1.6, 1.6);
  const ny = clamp(rawLy / Math.max(80, faceRyPx * 1.25), -1.6, 1.6);
  lx += diag * ny * 3.4 * scale * depthX;
  ly += -nx * nx * ay * 2.6 * scale * depthX - diag * nx * 3.0 * scale * depthY;

  const cosR = Math.cos(totalHeadRot);
  const sinR = Math.sin(totalHeadRot);
  out[outIdx] = deformedHeadX + lx * cosR - ly * sinR;
  out[outIdx + 1] = deformedHeadY + lx * sinR + ly * cosR;
}
