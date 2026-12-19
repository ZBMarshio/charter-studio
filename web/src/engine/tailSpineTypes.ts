import type { Mesh, Texture } from 'pixi.js';
import type { Rect, TailMotionMode, Vec2 } from '../shared/types';

export type TailBodyTransformFn = (
  x: number,
  y: number,
  out: Float32Array,
  outIdx: number
) => void;

export interface TailSpineStepInput {
  dtSec: number;
  elapsedSec: number;
  /** Manual planar swing angle bias in [-1, +1] (~ -55 deg .. +55 deg) */
  tailSwing: number;
  /** Target tip curl amount in [0, 1] (0 = relaxed downward hang, 1 = original J-hook curl) */
  tailTipCurl: number;
  /** Active tail motion mode ('idle' | 'manual' | 'happy' | 'impatient') */
  tailMode: TailMotionMode;
  /** Whether secondary physics / inertia is enabled */
  physicsEnabled: boolean;
  /** Avatar normalized canvas scale (rig.canvas.width / 864) */
  scale: number;
  /** Current smoothed torso/head motion signals for natural inertial coupling */
  bodySway: number;
  headYaw: number;
  mouthSmile: number;
  velSway: number;
  velYaw: number;
  velRoll: number;
  breathWave: number;
  /** Current tail root pivot in master canvas coordinates (supports live PivotEditor updates) */
  pivot: Vec2;
  /** Transforms deformed tail master-canvas point through torso breath/sway into final GPU buffer */
  transformBodyPoint: TailBodyTransformFn;
}

export interface TailSpineRigOptions {
  /** Optional normalized arc-length range [sMin, sMax] (e.g. [0.66, 0.78] for 2K silver bell) where local curvature delta is stiffened to keep rigid ornaments round */
  bellRange?: [number, number] | null;
  /** Longitudinal spine segment count (default 32 -> 33 cross-sections) */
  spineSegments?: number;
  /** Transverse cross-section vertex columns (default 5) */
  crossColumns?: number;
}

export interface TailSpineRigHandle {
  /** PixiJS v8 Mesh rendered directly in master canvas coordinates (0, 0) */
  readonly mesh: Mesh;
  /** Reset internal springs, traveling whip waves, and flick impulses */
  reset(restTipCurl?: number): void;
  /** Fire a one-shot realistic impatient cat whip-flick burst */
  triggerFlick(): void;
  /** Step biomechanics + deform tubular strip vertices in-place for current frame */
  update(input: TailSpineStepInput): void;
  /** Release GPU geometry buffers (do NOT destroy shared fullTexture.source) */
  destroy(): void;
}

export interface TailSpineModule {
  createTailSpineRig?: (
    fullTexture: Texture,
    bbox: Rect,
    pivot: Vec2,
    canvasWidth: number,
    canvasHeight: number,
    options?: TailSpineRigOptions
  ) => TailSpineRigHandle | null;
}
