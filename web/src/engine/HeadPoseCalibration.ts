import type { Rect, RigConfig, Vec2 } from '../shared/types.ts';
import { clamp } from './BezierFFD.ts';

/** One generation per rig request, including outfit changes and direct rig loads. */
export class HeadPoseBinding {
  private generation = 0;
  private readonly warnings = new Set<string>();
  current: CompiledHeadPoseCalibration | null = null;

  begin(skinId?: string): number {
    if (this.current?.skinId !== skinId) this.current = null;
    return ++this.generation;
  }

  isCurrent(token: number): boolean {
    return token === this.generation;
  }

  async load(token: number, rig: RigConfig, skinId?: string, url?: string) {
    if (!skinId || !this.isCurrent(token)) return null;
    try {
      if (!url) throw new Error('missing headPoseUrl');
      const revision = computeHeadRigRevision(rig);
      if (this.current?.rigRevision === revision && this.current.skinId === skinId) return this.current;
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status} at ${url}`);
      const raw: unknown = await response.json();
      if (!this.isCurrent(token)) return null;
      const result = validateHeadPoseCalibration(raw, {
        expectedSkinId: skinId, expectedRigRevision: revision,
        expectedCanvasWidth: rig.canvas.width, expectedCanvasHeight: rig.canvas.height,
      });
      if (!result.ok) throw new Error(result.reason);
      return new CompiledHeadPoseCalibration(result.config);
    } catch (error) {
      const message = `[headPose] ${skinId}: ${String(error)}. Using baseline projection.`;
      if (this.isCurrent(token) && !this.warnings.has(message)) {
        this.warnings.add(message);
        console.warn(message);
      }
      return null;
    }
  }
}

export type HeadPosePartId =
  | 'head_base'
  | 'eye_L'
  | 'eye_R'
  | 'brow_L'
  | 'brow_R'
  | 'mouth';

export const HEAD_POSE_PART_IDS: readonly HeadPosePartId[] = [
  'head_base',
  'eye_L',
  'eye_R',
  'brow_L',
  'brow_R',
  'mouth',
];

const VALID_PART_ID_SET = new Set<string>(HEAD_POSE_PART_IDS);

const REVISION_LAYER_IDS = [
  'neck',
  'head_base',
  'eye_white_L',
  'eye_white_R',
  'iris_L',
  'iris_R',
  'eyelid_L',
  'eyelid_R',
  'eyelid_closed_L',
  'eyelid_closed_R',
  'eyelid_happy_L',
  'eyelid_happy_R',
  'brow_L',
  'brow_R',
  'mouth_closed',
  'hair_front',
  'hair_front_L',
  'hair_front_C',
  'hair_front_R',
] as const;

export interface HeadPoseFrame {
  neckRoot: Vec2;
  faceWidth: number;
  faceHeight: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface HeadPosePartGrid {
  cols: number;
  rows: number;
  bounds: Rect;
  /**
   * Row-major pose table indexed by [pitchIndex * yawKeys.length + yawIndex].
   * Each pose contains cols * rows * 2 normalized deltas [dx / W, dy / H, ...].
   */
  poses: number[][];
}

export interface HeadPoseOcclusionConfig {
  enabled: boolean;
  /** Yaw |t| where far-side cheek clipping begins (default 0.22). */
  clipStartYaw?: number;
  /** Yaw |t| where far-side cheek clipping reaches full strength (default 0.78). */
  clipFullYaw?: number;
  /** Soft feather width in master canvas px along the cheek boundary (default 10). */
  featherPx?: number;
  /** Inward inset from the deformed cheek edge in master canvas px (default 2). */
  contourInsetPx?: number;
  /** Optional hysteresis threshold to move far side-lock behind face (enter > exit). */
  layerSwitchEnterYaw?: number;
  /** Optional hysteresis threshold to restore far side-lock in front of face. */
  layerSwitchExitYaw?: number;
}

export interface HeadPoseMissingCorner {
  yawIndex: number;
  pitchIndex: number;
}

export interface HeadPoseCalibrationConfig {
  version: '1.0.0';
  skinId: string;
  rigRevision: string;
  referenceAnglesDeg?: {
    yawLeft: number;
    yawRight: number;
    pitchUp?: number;
    pitchDown?: number;
  };
  frame: HeadPoseFrame;
  yawKeys: number[];
  pitchKeys: number[];
  missingCorners?: HeadPoseMissingCorner[];
  parts: Partial<Record<HeadPosePartId, HeadPosePartGrid>>;
  occlusion?: HeadPoseOcclusionConfig;
}

export type HeadPoseValidationResult =
  | { ok: true; config: HeadPoseCalibrationConfig }
  | { ok: false; reason: string };

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function fnv1a32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Computes a deterministic fingerprint of a skin's head geometry so stale
 * `head_pose.json` files automatically trigger a safe fallback after re-layering.
 */
export function computeHeadRigRevision(rig: RigConfig): string {
  const layerMap = new Map(rig.layers.map((l) => [l.id, l]));
  const tokens: string[] = [
    'v1',
    `${Math.round(rig.canvas.width)}x${Math.round(rig.canvas.height)}`,
  ];
  if (rig.headCropMeta) {
    const c = rig.headCropMeta;
    tokens.push(
      `crop:${Math.round(c.x)},${Math.round(c.y)},${Math.round(c.width)},${Math.round(c.height)}`
    );
  }
  for (const id of REVISION_LAYER_IDS) {
    const layer = layerMap.get(id);
    if (!layer) continue;
    const b = layer.bbox;
    const p = layer.pivot;
    tokens.push(
      `${id}:${layer.file}:${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.width)},${Math.round(b.height)},${Math.round(p.x)},${Math.round(p.y)}`
    );
  }
  return `hr1-${fnv1a32(tokens.join('|'))}`;
}

function validateAxisKeys(keys: unknown, label: string): { ok: true; keys: number[]; zeroIndex: number } | { ok: false; reason: string } {
  if (!Array.isArray(keys) || keys.length === 0) {
    return { ok: false, reason: `${label} must be a non-empty number array` };
  }
  const out: number[] = [];
  let zeroIndex = -1;
  for (let i = 0; i < keys.length; i++) {
    const v = keys[i];
    if (!isFiniteNumber(v)) {
      return { ok: false, reason: `${label}[${i}] is not a finite number` };
    }
    if (i > 0 && v <= out[i - 1]) {
      return { ok: false, reason: `${label} must be strictly ascending` };
    }
    if (Math.abs(v) <= 1e-6) {
      zeroIndex = i;
    }
    out.push(v);
  }
  if (zeroIndex < 0) {
    return { ok: false, reason: `${label} must contain neutral key 0` };
  }
  return { ok: true, keys: out, zeroIndex };
}

export interface HeadPoseValidationContext {
  expectedSkinId: string;
  expectedRigRevision?: string;
  expectedCanvasWidth?: number;
  expectedCanvasHeight?: number;
}

export function validateHeadPoseCalibration(
  raw: unknown,
  expectedSkinIdOrCtx: string | HeadPoseValidationContext,
  expectedRigRevisionArg?: string
): HeadPoseValidationResult {
  const ctx: HeadPoseValidationContext =
    typeof expectedSkinIdOrCtx === 'string'
      ? { expectedSkinId: expectedSkinIdOrCtx, expectedRigRevision: expectedRigRevisionArg }
      : expectedSkinIdOrCtx;
  const { expectedSkinId, expectedRigRevision, expectedCanvasWidth, expectedCanvasHeight } = ctx;
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'root payload must be an object' };
  }
  if (raw.version !== '1.0.0') {
    return { ok: false, reason: `unsupported version "${String(raw.version)}"` };
  }
  if (typeof raw.skinId !== 'string' || raw.skinId.length === 0) {
    return { ok: false, reason: 'missing skinId' };
  }
  if (raw.skinId !== expectedSkinId) {
    return {
      ok: false,
      reason: `skinId mismatch (expected "${expectedSkinId}", got "${raw.skinId}")`,
    };
  }
  if (typeof raw.rigRevision !== 'string' || raw.rigRevision.length === 0) {
    return { ok: false, reason: 'missing rigRevision' };
  }
  if (expectedRigRevision && raw.rigRevision !== expectedRigRevision) {
    return {
      ok: false,
      reason: `rigRevision mismatch (expected "${expectedRigRevision}", got "${raw.rigRevision}")`,
    };
  }

  if (!isPlainObject(raw.frame)) {
    return { ok: false, reason: 'missing frame' };
  }
  const f = raw.frame;
  if (!isPlainObject(f.neckRoot) || !isFiniteNumber(f.neckRoot.x) || !isFiniteNumber(f.neckRoot.y)) {
    return { ok: false, reason: 'invalid frame.neckRoot' };
  }
  if (!isFiniteNumber(f.faceWidth) || f.faceWidth <= 0) {
    return { ok: false, reason: 'frame.faceWidth must be > 0' };
  }
  if (!isFiniteNumber(f.faceHeight) || f.faceHeight <= 0) {
    return { ok: false, reason: 'frame.faceHeight must be > 0' };
  }
  if (!isFiniteNumber(f.canvasWidth) || f.canvasWidth <= 0 || !isFiniteNumber(f.canvasHeight) || f.canvasHeight <= 0) {
    return { ok: false, reason: 'frame canvas dimensions must be > 0' };
  }
  if (
    expectedCanvasWidth !== undefined &&
    expectedCanvasHeight !== undefined &&
    (Math.round(f.canvasWidth) !== Math.round(expectedCanvasWidth) ||
      Math.round(f.canvasHeight) !== Math.round(expectedCanvasHeight))
  ) {
    return {
      ok: false,
      reason: `frame canvas mismatch (expected ${expectedCanvasWidth}x${expectedCanvasHeight}, got ${f.canvasWidth}x${f.canvasHeight})`,
    };
  }

  const yawCheck = validateAxisKeys(raw.yawKeys, 'yawKeys');
  if (!yawCheck.ok) return yawCheck;
  const pitchCheck = validateAxisKeys(raw.pitchKeys, 'pitchKeys');
  if (!pitchCheck.ok) return pitchCheck;

  const expectedPoseCount = yawCheck.keys.length * pitchCheck.keys.length;
  const neutralPoseIdx = pitchCheck.zeroIndex * yawCheck.keys.length + yawCheck.zeroIndex;

  if (raw.missingCorners !== undefined) {
    if (!Array.isArray(raw.missingCorners)) {
      return { ok: false, reason: 'missingCorners must be an array' };
    }
    for (let i = 0; i < raw.missingCorners.length; i++) {
      const mc = raw.missingCorners[i];
      if (
        !isPlainObject(mc) ||
        !Number.isInteger(mc.yawIndex) ||
        !Number.isInteger(mc.pitchIndex) ||
        (mc.yawIndex as number) < 0 ||
        (mc.yawIndex as number) >= yawCheck.keys.length ||
        (mc.pitchIndex as number) < 0 ||
        (mc.pitchIndex as number) >= pitchCheck.keys.length
      ) {
        return { ok: false, reason: `missingCorners[${i}] has out-of-range indices` };
      }
      if (mc.yawIndex === yawCheck.zeroIndex || mc.pitchIndex === pitchCheck.zeroIndex) {
        return {
          ok: false,
          reason: `missingCorners[${i}] must be a diagonal corner (both yaw and pitch non-zero)`,
        };
      }
    }
  }

  if (!isPlainObject(raw.parts)) {
    return { ok: false, reason: 'missing parts map' };
  }

  for (const [partId, partRaw] of Object.entries(raw.parts)) {
    if (!VALID_PART_ID_SET.has(partId)) {
      return { ok: false, reason: `unknown part "${partId}"` };
    }
    if (!isPlainObject(partRaw)) {
      return { ok: false, reason: `part "${partId}" must be an object` };
    }
    const cols = partRaw.cols;
    const rows = partRaw.rows;
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || (cols as number) < 2 || (rows as number) < 2) {
      return { ok: false, reason: `part "${partId}" cols/rows must be integers >= 2` };
    }
    if (!isPlainObject(partRaw.bounds)) {
      return { ok: false, reason: `part "${partId}" missing bounds` };
    }
    const b = partRaw.bounds;
    if (
      !isFiniteNumber(b.x) ||
      !isFiniteNumber(b.y) ||
      !isFiniteNumber(b.width) ||
      !isFiniteNumber(b.height) ||
      b.width <= 0 ||
      b.height <= 0
    ) {
      return { ok: false, reason: `part "${partId}" has invalid bounds` };
    }
    if (!Array.isArray(partRaw.poses) || partRaw.poses.length !== expectedPoseCount) {
      return {
        ok: false,
        reason: `part "${partId}" poses length must equal ${expectedPoseCount}`,
      };
    }
    const expectedLen = (cols as number) * (rows as number) * 2;
    for (let pi = 0; pi < partRaw.poses.length; pi++) {
      const pose = partRaw.poses[pi];
      if (!Array.isArray(pose) || pose.length !== expectedLen) {
        return {
          ok: false,
          reason: `part "${partId}" poses[${pi}] length must equal ${expectedLen}`,
        };
      }
      for (let vi = 0; vi < pose.length; vi++) {
        const val = pose[vi];
        if (!isFiniteNumber(val) || Math.abs(val) > 2.5) {
          return {
            ok: false,
            reason: `part "${partId}" poses[${pi}][${vi}] out of valid range`,
          };
        }
        if (pi === neutralPoseIdx && Math.abs(val) > 1e-6) {
          return {
            ok: false,
            reason: `part "${partId}" neutral pose must be zero`,
          };
        }
      }
    }
  }

  if (raw.occlusion !== undefined) {
    if (!isPlainObject(raw.occlusion) || typeof raw.occlusion.enabled !== 'boolean') {
      return { ok: false, reason: 'invalid occlusion config' };
    }
    const occ = raw.occlusion;
    const numericFields = [
      'clipStartYaw',
      'clipFullYaw',
      'featherPx',
      'contourInsetPx',
      'layerSwitchEnterYaw',
      'layerSwitchExitYaw',
    ] as const;
    for (const key of numericFields) {
      if (occ[key] !== undefined && !isFiniteNumber(occ[key])) {
        return { ok: false, reason: `occlusion.${key} must be a finite number` };
      }
    }
    if (
      isFiniteNumber(occ.clipStartYaw) &&
      isFiniteNumber(occ.clipFullYaw) &&
      occ.clipStartYaw > occ.clipFullYaw
    ) {
      return { ok: false, reason: 'occlusion.clipStartYaw cannot exceed clipFullYaw' };
    }
    if (
      isFiniteNumber(occ.layerSwitchExitYaw) &&
      isFiniteNumber(occ.layerSwitchEnterYaw) &&
      occ.layerSwitchExitYaw >= occ.layerSwitchEnterYaw
    ) {
      return { ok: false, reason: 'occlusion.layerSwitchExitYaw must be strictly less than layerSwitchEnterYaw' };
    }
  }

  return { ok: true, config: raw as unknown as HeadPoseCalibrationConfig };
}

interface CompiledPart {
  cols: number;
  rows: number;
  x0: number;
  y0: number;
  invW: number;
  invH: number;
  poses: Float32Array[]; // pre-resolved (including missing corner synthesis), normalized deltas
  sampledPx: Float32Array; // pre-allocated frame buffer in master canvas pixels
}

type Bracket = [number, number, number];

function findBracket(keys: number[], value: number, out: Bracket): void {
  const last = keys.length - 1;
  out[0] = out[1] = value <= keys[0] ? 0 : last;
  out[2] = 0;
  if (last === 0 || value <= keys[0] || value >= keys[last]) return;
  for (let i = 0; i < last; i++) {
    const k0 = keys[i];
    const k1 = keys[i + 1];
    if (value >= k0 && value <= k1) {
      const span = k1 - k0;
      out[0] = i;
      out[1] = i + 1;
      out[2] = span > 1e-6 ? (value - k0) / span : 0;
      return;
    }
  }
}

/**
 * Zero-GC runtime evaluator for per-skin head pose calibration grids.
 * Supports 1D horizontal calibration ([-1, 0, 1] x [0]) and 2D yaw/pitch bilinear
 * grids (with automatic `yawDelta + pitchDelta` synthesis for marked missing corners).
 */
export class CompiledHeadPoseCalibration {
  public readonly config: HeadPoseCalibrationConfig;
  public readonly skinId: string;
  public readonly rigRevision: string;
  public readonly occlusion: HeadPoseOcclusionConfig | null;

  private readonly yawKeys: number[];
  private readonly pitchKeys: number[];
  private readonly faceWidth: number;
  private readonly faceHeight: number;
  private readonly parts = new Map<HeadPosePartId, CompiledPart>();
  private readonly grids: CompiledPart[];
  private readonly yawBracket: Bracket = [0, 0, 0];
  private readonly pitchBracket: Bracket = [0, 0, 0];
  private isNeutral = true;
  private lastYaw = Number.NaN;
  private lastPitch = Number.NaN;

  constructor(config: HeadPoseCalibrationConfig) {
    this.config = config;
    this.skinId = config.skinId;
    this.rigRevision = config.rigRevision;
    this.occlusion = config.occlusion ?? null;
    this.yawKeys = [...config.yawKeys];
    this.pitchKeys = [...config.pitchKeys];
    this.faceWidth = config.frame.faceWidth;
    this.faceHeight = config.frame.faceHeight;

    const yCount = this.yawKeys.length;
    const yawZeroIdx = this.yawKeys.findIndex((k) => Math.abs(k) <= 1e-6);
    const pitchZeroIdx = this.pitchKeys.findIndex((k) => Math.abs(k) <= 1e-6);
    const missingSet = new Set(
      (config.missingCorners ?? []).map((mc) => mc.pitchIndex * yCount + mc.yawIndex)
    );

    for (const partId of HEAD_POSE_PART_IDS) {
      const spec = config.parts[partId];
      if (!spec) continue;
      const count = spec.cols * spec.rows * 2;
      const rawPoses = spec.poses.map((arr) => Float32Array.from(arr));
      const resolvedPoses = rawPoses.map((arr, poseIdx) => {
        if (!missingSet.has(poseIdx)) return arr;
        const yi = poseIdx % yCount;
        const pi = Math.floor(poseIdx / yCount);
        const yawOnly = rawPoses[pitchZeroIdx * yCount + yi];
        const pitchOnly = rawPoses[pi * yCount + yawZeroIdx];
        const combined = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          combined[i] = yawOnly[i] + pitchOnly[i];
        }
        return combined;
      });

      this.parts.set(partId, {
        cols: spec.cols,
        rows: spec.rows,
        x0: spec.bounds.x,
        y0: spec.bounds.y,
        invW: 1 / Math.max(1e-6, spec.bounds.width),
        invH: 1 / Math.max(1e-6, spec.bounds.height),
        poses: resolvedPoses,
        sampledPx: new Float32Array(count),
      });
    }
    this.grids = Array.from(this.parts.values());
  }

  public hasPart(partId: HeadPosePartId): boolean {
    return this.parts.has(partId);
  }

  /**
   * Samples the pose table once per animation frame into each part's pre-allocated
   * pixel-space buffer. `yawT` and `pitchT` are normalized to [-1, 1].
   */
  public prepareFrame(yawT: number, pitchT: number): void {
    const cy = clamp(yawT, this.yawKeys[0], this.yawKeys[this.yawKeys.length - 1]);
    const cp = clamp(pitchT, this.pitchKeys[0], this.pitchKeys[this.pitchKeys.length - 1]);
    if (cy === this.lastYaw && cp === this.lastPitch) return;
    this.lastYaw = cy;
    this.lastPitch = cp;

    if (Math.abs(cy) <= 1e-7 && Math.abs(cp) <= 1e-7) {
      this.isNeutral = true;
      // samplePartDelta bypasses the buffers until the next full overwrite.
      return;
    }
    this.isNeutral = false;

    findBracket(this.yawKeys, cy, this.yawBracket);
    findBracket(this.pitchKeys, cp, this.pitchBracket);
    const yi0 = this.yawBracket[0], yi1 = this.yawBracket[1], ty = this.yawBracket[2];
    const pi0 = this.pitchBracket[0], pi1 = this.pitchBracket[1], tp = this.pitchBracket[2];
    const yCount = this.yawKeys.length;
    const idx00 = pi0 * yCount + yi0;
    const idx10 = pi0 * yCount + yi1;
    const idx01 = pi1 * yCount + yi0;
    const idx11 = pi1 * yCount + yi1;

    const w00 = (1 - ty) * (1 - tp);
    const w10 = ty * (1 - tp);
    const w01 = (1 - ty) * tp;
    const w11 = ty * tp;
    const fw = this.faceWidth;
    const fh = this.faceHeight;

    for (let g = 0; g < this.grids.length; g++) {
      const part = this.grids[g];
      const p00 = part.poses[idx00];
      const p10 = part.poses[idx10];
      const p01 = part.poses[idx01];
      const p11 = part.poses[idx11];
      const dst = part.sampledPx;
      for (let i = 0; i < dst.length; i += 2) {
        dst[i] = (w00 * p00[i] + w10 * p10[i] + w01 * p01[i] + w11 * p11[i]) * fw;
        dst[i + 1] = (w00 * p00[i + 1] + w10 * p10[i + 1] + w01 * p01[i + 1] + w11 * p11[i + 1]) * fh;
      }
    }
  }

  /**
   * Evaluates the bilinear pixel-space correction `(dx, dy)` for a master-canvas
   * coordinate `(x, y)` belonging to `partId`.
   */
  public samplePartDelta(
    partId: HeadPosePartId,
    x: number,
    y: number,
    out: [number, number]
  ): void {
    if (this.isNeutral) {
      out[0] = 0;
      out[1] = 0;
      return;
    }
    const part = this.parts.get(partId);
    if (!part) {
      out[0] = 0;
      out[1] = 0;
      return;
    }

    const u = clamp((x - part.x0) * part.invW, 0, 1);
    const v = clamp((y - part.y0) * part.invH, 0, 1);
    const fx = u * (part.cols - 1);
    const fy = v * (part.rows - 1);
    const c0 = Math.min(part.cols - 2, Math.floor(fx));
    const r0 = Math.min(part.rows - 2, Math.floor(fy));
    const tx = fx - c0;
    const ty = fy - r0;
    const c1 = c0 + 1;
    const r1 = r0 + 1;

    const cols = part.cols;
    const g = part.sampledPx;
    const i00 = (r0 * cols + c0) * 2;
    const i10 = (r0 * cols + c1) * 2;
    const i01 = (r1 * cols + c0) * 2;
    const i11 = (r1 * cols + c1) * 2;

    const w00 = (1 - tx) * (1 - ty);
    const w10 = tx * (1 - ty);
    const w01 = (1 - tx) * ty;
    const w11 = tx * ty;

    out[0] = w00 * g[i00] + w10 * g[i10] + w01 * g[i01] + w11 * g[i11];
    out[1] = w00 * g[i00 + 1] + w10 * g[i10 + 1] + w01 * g[i01 + 1] + w11 * g[i11 + 1];
  }
}

/**
 * Hysteresis helper for far-side hair occlusion / layer switching to prevent
 * rapid flicker when yaw hovers around the handoff threshold.
 */
export class OcclusionHysteresis {
  private side: -1 | 0 | 1 = 0;

  public reset(): void {
    this.side = 0;
  }

  public getState(): -1 | 0 | 1 {
    return this.side;
  }

  public update(yawT: number, enterThreshold = 0.62, exitThreshold = 0.48): -1 | 0 | 1 {
    const enter = Math.max(0.05, enterThreshold);
    const exit = clamp(exitThreshold, 0, enter);
    if (this.side === 0) {
      if (yawT <= -enter) this.side = -1;
      else if (yawT >= enter) this.side = 1;
    } else if (this.side === -1) {
      if (yawT >= enter) this.side = 1;
      else if (yawT > -exit) this.side = 0;
    } else {
      if (yawT <= -enter) this.side = -1;
      else if (yawT < exit) this.side = 0;
    }
    return this.side;
  }
}
