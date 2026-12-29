/**
 * Charter Studio Shared Data Contracts
 *
 * SINGLE SOURCE OF TRUTH across:
 *   - web/src/engine/   (Antigravity: 2.5D renderer, eye masks, spring physics)
 *   - web/src/ui/       (Codex Task 2: glassmorphic control panel & pivot debugger)
 *   - web/src/tracking/ (Codex Task 3: MediaPipe Face Landmarker + One-Euro Filter)
 *   - tools/            (Codex Task 1: Python chroma-key & rig_config.json generator)
 *
 * LEFT / RIGHT CONVENTION (Viewer / Screen Mirror Perspective):
 *   - `L` = Viewer's LEFT  (amber-gold eye, silver star ear-cuff, chin-to-chest white hair streak)
 *   - `R` = Viewer's RIGHT (ice-cyan eye, under-eye beauty mark, deep-navy pearl bow)
 */

export type BoneId = 'root' | 'body' | 'head' | 'eye_L' | 'eye_R' | 'ear_L' | 'ear_R' | 'mouth';
export type LayerSlot = 'base' | 'outfit' | 'accessory' | 'overlay';

export type LayerId =
  | 'tail'
  | 'hair_back'
  | 'body'
  | 'head_base'
  | 'eye_white_L'
  | 'eye_white_R'
  | 'iris_L'
  | 'iris_R'
  | 'eyelid_L'
  | 'eyelid_R'
  | 'eyelid_closed_L'
  | 'eyelid_closed_R'
  | 'brow_L'
  | 'brow_R'
  | 'mouth_closed'
  | 'mouth_open_fang'
  | 'ear_L'
  | 'ear_R'
  | 'hair_front'
  | 'hair_bow';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpringPhysicsConfig {
  stiffness: number;
  damping: number;
  mass: number;
  maxAngleDeg: number;
  gravity?: number;
}

export interface AlignmentMetrics {
  sourceFile: string;
  sourceSpace: 'full_body' | 'head_crop';
  dx: number;
  dy: number;
  scale: number;
  confidence: number;
}

export interface LayerConfig {
  id: LayerId | string;
  name: string;
  file: string;
  zIndex: number;
  parent: BoneId;
  slot?: LayerSlot;
  pivot: Vec2;
  bbox: Rect;
  visible: boolean;
  maskBy?: string | null;
  parallax?: Vec2;
  physics?: SpringPhysicsConfig | null;
  alignment?: AlignmentMetrics;
}

export interface RigConfig {
  version: '1.0.0';
  canvas: {
    width: number;
    height: number;
  };
  baseImage: string;
  headCropMeta?: Rect;
  layers: LayerConfig[];
}

/**
 * Normalized avatar animation parameters.
 * Both manual UI sliders and MediaPipe face tracking write into this exact shape.
 */
export interface AvatarParams {
  // Head & Body pose
  headYaw: number;     // -1 (look screen-left) .. +1 (look screen-right)
  headPitch: number;   // -1 (look down) .. +1 (look up)
  headRoll: number;    // -1 (tilt left) .. +1 (tilt right)
  headShiftX: number;  // -1 .. +1, screen-left to screen-right, independent of yaw
  headShiftY: number;  // -1 .. +1, up to down, independent of pitch
  bodySway: number;    // -1 .. +1 subtle torso shift
  breath: number;      // 0 .. 1 breathing cycle (auto-animated when autoBreath enabled)

  // Eyes (viewer perspective: L = amber-gold, R = ice-cyan)
  eyeOpenL: number;    // 0 (closed) .. 1 (open) .. 1.15 (wide)
  eyeOpenR: number;    // 0 (closed) .. 1 (open) .. 1.15 (wide)
  eyeBallX: number;    // -1 (left) .. +1 (right)
  eyeBallY: number;    // -1 (down) .. +1 (up)

  // Eyebrows
  browY: number;       // -1 (lowered) .. +1 (raised)
  browForm: number;    // -1 (worried/sad) .. 0 (neutral) .. +1 (tsundere/furrowed)

  // Mouth (includes cute small fang reveal)
  mouthOpen: number;   // 0 (closed) .. 1 (open)
  mouthSmile: number;  // -1 (pout) .. 0 (neutral) .. +1 (gentle smile)
  mouthFang: number;   // 0 .. 1 visibility/emphasis of cute fang when open

  // Cute anime expressions & animal features
  blush: number;       // 0 .. 1 soft cheek blush overlay
  earTwitchL: number;  // -1 .. +1 left cat ear angle offset
  earTwitchR: number;  // -1 .. +1 right cat ear angle offset
  earFlatten: number;  // 0 (perky) .. 1 (airplane ears / shy or annoyed)
  tailSwing: number;   // -1 .. +1 manual planar tail swing angle bias
  tailTipCurl: number; // 0 (relaxed downward hang) .. 1 (natural J-curl / rest art)
}

export const DEFAULT_AVATAR_PARAMS: AvatarParams = {
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  headShiftX: 0,
  headShiftY: 0,
  bodySway: 0,
  breath: 0.5,

  eyeOpenL: 1,
  eyeOpenR: 1,
  eyeBallX: 0,
  eyeBallY: 0,

  browY: 0,
  browForm: 0,

  mouthOpen: 0,
  mouthSmile: 0,
  mouthFang: 0.85,

  blush: 0.15,
  earTwitchL: 0,
  earTwitchR: 0,
  earFlatten: 0,
  tailSwing: 0,
  tailTipCurl: 1,
};

export type ParamGroup = 'pose' | 'eyes' | 'mouth' | 'extras';

export interface ParamSpec {
  key: keyof AvatarParams;
  label: string;
  group: ParamGroup;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export const AVATAR_PARAM_SPECS: ParamSpec[] = [
  { key: 'headYaw', label: '转头左右 (Yaw)', group: 'pose', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'headPitch', label: '抬头低头 (Pitch)', group: 'pose', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'headRoll', label: '歪头角度 (Roll)', group: 'pose', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'headShiftX', label: '头部左右平移', group: 'pose', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'headShiftY', label: '头部上下平移', group: 'pose', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'bodySway', label: '身体轻晃', group: 'pose', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'breath', label: '呼吸起伏', group: 'pose', min: 0, max: 1, step: 0.01, defaultValue: 0.5 },

  { key: 'eyeOpenL', label: '左眼开合 (暖金瞳)', group: 'eyes', min: 0, max: 1.15, step: 0.01, defaultValue: 1 },
  { key: 'eyeOpenR', label: '右眼开合 (冰蓝瞳)', group: 'eyes', min: 0, max: 1.15, step: 0.01, defaultValue: 1 },
  { key: 'eyeBallX', label: '视线左右', group: 'eyes', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'eyeBallY', label: '视线上下', group: 'eyes', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'browY', label: '眉毛高低', group: 'eyes', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'browForm', label: '眉形情绪 (委屈↔傲娇)', group: 'eyes', min: -1, max: 1, step: 0.01, defaultValue: 0 },

  { key: 'mouthOpen', label: '张嘴幅度', group: 'mouth', min: 0, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'mouthSmile', label: '嘴角弧度 (嘟嘴↔微笑)', group: 'mouth', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'mouthFang', label: '小虎牙显露', group: 'mouth', min: 0, max: 1, step: 0.01, defaultValue: 0.85 },

  { key: 'blush', label: '害羞腮红', group: 'extras', min: 0, max: 1, step: 0.01, defaultValue: 0.15 },
  { key: 'earTwitchL', label: '左猫耳抖动', group: 'extras', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'earTwitchR', label: '右猫耳抖动', group: 'extras', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'earFlatten', label: '飞机耳压平', group: 'extras', min: 0, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'tailSwing', label: '铃铛猫尾摆角', group: 'extras', min: -1, max: 1, step: 0.01, defaultValue: 0 },
  { key: 'tailTipCurl', label: '尾尖卷曲弧度', group: 'extras', min: 0, max: 1, step: 0.01, defaultValue: 1 },
];

export interface ExpressionPreset {
  id: string;
  name: string;
  hotkey: string;
  params: Partial<AvatarParams>;
  overlays?: string[];
  tailMode?: TailMotionMode;
}

export const DEFAULT_EXPRESSION_PRESETS: ExpressionPreset[] = [
  {
    id: 'cool_default',
    name: '冷萌默认',
    hotkey: '1',
    params: { ...DEFAULT_AVATAR_PARAMS },
    tailMode: 'idle',
  },
  {
    id: 'fang_smile',
    name: '虎牙轻笑',
    hotkey: '2',
    params: {
      headRoll: 0.08,
      eyeOpenL: 0,
      eyeOpenR: 0,
      browY: 0.18,
      mouthOpen: 0.74,
      mouthSmile: 0.82,
      mouthFang: 1,
      blush: 0.36,
      earFlatten: 0.04,
    },
  },
  {
    id: 'wink_tease',
    name: '俏皮 Wink',
    hotkey: '3',
    params: {
      headRoll: 0.18,
      headYaw: 0.14,
      eyeOpenL: 0,
      eyeOpenR: 1.02,
      browY: 0.16,
      mouthOpen: 0.36,
      mouthSmile: 0.82,
      mouthFang: 1,
      blush: 0.32,
      earTwitchL: 0.32,
    },
  },
  {
    id: 'shy_airplane',
    name: '害羞飞机耳',
    hotkey: '4',
    params: {
      headPitch: -0.2,
      headRoll: -0.16,
      eyeOpenL: 0.92,
      eyeOpenR: 0.92,
      eyeBallX: 0.48,
      eyeBallY: 0.12,
      browY: -0.15,
      browForm: -0.5,
      mouthOpen: 0,
      mouthSmile: -0.22,
      blush: 0.78,
      earFlatten: 0.78,
    },
  },
  {
    id: 'tsundere_glare',
    name: '微傲娇斜眼',
    hotkey: '5',
    params: {
      headYaw: -0.32,
      headPitch: 0.08,
      eyeOpenL: 0.82,
      eyeOpenR: 0.82,
      eyeBallX: 0.68,
      browY: -0.18,
      browForm: 0.65,
      mouthOpen: 0,
      mouthSmile: -0.42,
      mouthFang: 0.65,
      blush: 0.42,
      earFlatten: 0.35,
      tailSwing: 0.65,
    },
  },
  {
    id: 'happy_tail_wag',
    name: '开心眯眼摇尾',
    hotkey: '6',
    tailMode: 'happy',
    params: {
      headRoll: 0.12,
      headPitch: 0.04,
      eyeOpenL: 0,
      eyeOpenR: 0,
      browY: 0.24,
      mouthOpen: 0.36,
      mouthSmile: 0.92,
      mouthFang: 0.5,
      blush: 0.48,
      earTwitchL: 0.22,
      earTwitchR: 0.22,
    },
  },
  {
    id: 'smug_giggle',
    name: '偷笑坏笑',
    hotkey: '7',
    params: {
      headRoll: -0.14,
      headYaw: 0.18,
      headPitch: -0.08,
      eyeOpenL: 0.56,
      eyeOpenR: 0.62,
      eyeBallX: -0.45,
      eyeBallY: 0.08,
      browY: 0.1,
      browForm: 0.42,
      mouthOpen: 0.24,
      mouthSmile: 0.8,
      mouthFang: 0.9,
      blush: 0.34,
      earFlatten: 0.18,
    },
  },
];

export type TrackingMode = 'manual' | 'mouse' | 'webcam';
export type StageBackgroundMode = 'studio' | 'dark' | 'greenscreen' | 'transparent';
export type TailMotionMode = 'idle' | 'manual' | 'happy' | 'impatient';

export const TAIL_MOTION_MODES: ReadonlyArray<{ id: TailMotionMode; label: string }> = [
  { id: 'idle', label: '慵懒待机' },
  { id: 'manual', label: '纯手动' },
  { id: 'happy', label: '愉悦轻摇' },
  { id: 'impatient', label: '不耐烦快甩' },
];

export interface StageOptions {
  headPoseCalibrationEnabled: boolean;
  trackingMode: TrackingMode;
  backgroundMode: StageBackgroundMode;
  tailMode: TailMotionMode;
  autoBreath: boolean;
  autoBlink: boolean;
  physicsEnabled: boolean;
  showPivotDebugger: boolean;
  cameraZoom: number; // 0.6 .. 2.5
  cameraOffsetY: number;
}

export const DEFAULT_STAGE_OPTIONS: StageOptions = {
  headPoseCalibrationEnabled: true,
  trackingMode: 'manual',
  backgroundMode: 'studio',
  tailMode: 'idle',
  autoBreath: true,
  autoBlink: true,
  physicsEnabled: true,
  showPivotDebugger: false,
  cameraZoom: 1,
  cameraOffsetY: 0,
};

export interface CameraPreset {
  id: string;
  name: string;
  zoom: number;
  offsetY: number;
}

export const DEFAULT_CAMERA_PRESETS: CameraPreset[] = [
  { id: 'full', name: '全身构图', zoom: 0.94, offsetY: 0 },
  { id: 'half', name: '半身展示', zoom: 1.72, offsetY: 385 },
  { id: 'face', name: '脸部特写', zoom: 2.35, offsetY: 660 },
];

export interface CharacterSheetRef {
  id: string;
  name: string;
  file: string;
}

export interface OutfitManifestEntry {
  id: string;
  name: string;
  /** Map of layerId -> replacement image URL/path, or null to hide that layer in this outfit */
  layerOverrides?: Record<string, string | null>;
  /** Extra outfit-only layers injected on top of the base rig */
  extraLayers?: LayerConfig[];
}

export interface AccessoryManifestEntry {
  id: string;
  name: string;
  defaultVisible: boolean;
  /** Existing rig layer IDs controlled by this accessory toggle */
  layerIds?: string[];
  /** Existing rig layer IDs hidden while this accessory is visible (e.g. covered ear under a tilted hat) */
  hideLayerIds?: string[];
  /** Standalone LayerConfig entries injected for this accessory */
  extraLayers?: LayerConfig[];
}

export interface OverlayManifestEntry {
  id: string;
  name: string;
  hotkey?: string;
  defaultVisible?: boolean;
  layerIds?: string[];
  extraLayers?: LayerConfig[];
}

export interface SkinTuning {
  /** Skip legacy attached-neck lock when head_base is already a standalone round head (e.g. Chibi) */
  noNeckLock?: boolean;
  /** Scale multiplier for mouth_open_fang relative to its drawn bbox (default 0.42 for 2K teen, 1.0 for Chibi) */
  mouthOpenFangScale?: number;
  /** Vertical anchor offset in canvas px for mouth_open_fang relative to mouth_closed center */
  mouthOpenFangOffsetY?: number;
  /** Vertical seat offset in canvas px for eyelid_happy_L/R */
  happyEyelidDropY?: number;
  /** Eye gaze travel multiplier relative to default 2K limits */
  eyeGazeScale?: number;
  /** Procedural cheek blush vertical offset below eye center in canvas px */
  blushOffsetY?: number;
  /** Procedural cheek blush size multiplier */
  blushScale?: number;
  /** Normalized tail arc-length interval [sMin, sMax] where rigid ornaments (e.g. 2K silver bell) resist bending distortion */
  tailBellRange?: [number, number] | null;
}

export interface SkinManifestEntry {
  headPoseUrl?: string;
  id: string;
  name: string;
  badge?: string;
  rigUrl: string;
  layerBaseUrl?: string;
  cameraPresets?: CameraPreset[];
  tuning?: SkinTuning;
  defaultOutfitId?: string;
  outfits?: OutfitManifestEntry[];
  accessories?: AccessoryManifestEntry[];
  overlays?: OverlayManifestEntry[];
  extraExpressions?: ExpressionPreset[];
}

export interface AvatarManifest {
  version: '1.0.0';
  character: {
    id: string;
    name: string;
    description?: string;
    sheets?: CharacterSheetRef[];
  };
  defaultSkinId: string;
  skins: SkinManifestEntry[];
}

export interface WardrobeState {
  skinId: string;
  outfitId: string | null;
  accessories: Record<string, boolean>;
  overlays: Record<string, boolean>;
}

/**
 * Runtime controller interface exposed by web/src/engine/ to web/src/ui/ and web/src/tracking/.
 */
export interface AvatarStageController {
  getParams(): AvatarParams;
  setParams(partial: Partial<AvatarParams>): void;
  resetParams(): void;
  getOptions(): StageOptions;
  setOptions(partial: Partial<StageOptions>): void;
  getRigConfig(): RigConfig | null;
  updateLayerPivot(layerId: string, pivot: Vec2): void;
  exportRigConfigJson(): string;
  subscribe(listener: (params: AvatarParams, options: StageOptions) => void): () => void;

  // Four-layer extensible wardrobe & skin APIs (Skins / Outfits / Accessories / Overlays)
  getManifest(): AvatarManifest | null;
  getWardrobeState(): WardrobeState;
  getCameraPresets(): CameraPreset[];
  getExpressionPresets(): ExpressionPreset[];
  setSkin(skinId: string): Promise<void>;
  setOutfit(outfitId: string): Promise<void>;
  setAccessoryVisible(accessoryId: string, visible: boolean): void;
  setOverlayVisible(overlayId: string, visible: boolean): void;
  applyExpressionPreset(presetId: string): void;
  /** Smoothly toggle tail tip between curled (1) and relaxed downward hang (0) */
  flipTailTip(): void;
  /** Trigger a one-shot realistic impatient cat whip-flick burst */
  triggerTailFlick(): void;
}
