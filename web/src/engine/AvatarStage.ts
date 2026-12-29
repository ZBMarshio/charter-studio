import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';
import {
  DEFAULT_AVATAR_PARAMS,
  DEFAULT_CAMERA_PRESETS,
  DEFAULT_EXPRESSION_PRESETS,
  DEFAULT_STAGE_OPTIONS,
  type AccessoryManifestEntry,
  type AvatarManifest,
  type AvatarParams,
  type AvatarStageController,
  type CameraPreset,
  type ExpressionPreset,
  type LayerConfig,
  type OutfitManifestEntry,
  type OverlayManifestEntry,
  type RigConfig,
  type SkinManifestEntry,
  type SkinTuning,
  type StageOptions,
  type Vec2,
  type WardrobeState,
} from '../shared/types';
import {
  clamp,
  createHeadWarpGrid,
  evalBezier1D,
  evalBezier4x4,
  lerp,
  populateHeadWarp,
  createEyeSocket,
  projectEyePoint,
  scleraY,
  scleraSmileLift,
  eyelidY,
  sampleHeadTurn,
  projectHeadPoint,
  smooth5,
  smoothstep01,
  softKneeSigned,
  type HeadProjectionCtx,
  type HeadWarpGrid,
} from './BezierFFD';
import { DampedSpring1D, DoublePendulumChain } from './DoublePendulum';
import { HeadMotion, aimAtPointer } from './HeadMotion';
import { PointerFollowFilter } from './PointerFollow';
import { computeMouthBlend, type MouthLayerId } from './MouthBlend';
import { SoftMesh } from './SoftMesh';
import { FringeGate, fringePolygon, projectKnitHair, skullOffset, traceCheek, type CheekTrace } from './HeadOcclusion';
import { HeadPoseBinding } from './HeadPoseCalibration';
import { drapeLength, maskKnitLayer } from './KnitFringe';
import type { TailSpineModule, TailSpineRigHandle } from './tailSpineTypes';

const tailSpineModules = import.meta.glob<TailSpineModule>('./TailSpineMesh.ts', { eager: true });

interface ScleraContourPoint {
  x: number;
  y: number;
  u: number;
  v: number;
}

interface SolidMouthBounds {
  centerX: number;
  centerY: number;
  topY: number;
  bottomY: number;
}

interface LayerRuntime {
  config: LayerConfig;
  softMesh: SoftMesh;
  maskedTexture?: Texture;
  // R and bow retain their original UV frames for the calibration-off view.
  knitPair?: { shared: SoftMesh; baseline: SoftMesh; baselineMask?: Texture };
  tailSpineRig?: TailSpineRigHandle;
  maskGraphics?: Graphics;
  fringeMask?: Graphics;
  cheeks?: [CheekTrace, CheekTrace];
  maskContour?: ScleraContourPoint[];
  maskScratch?: number[];
  mouthBounds?: SolidMouthBounds;
  center: Vec2;
}

type Subscriber = (params: AvatarParams, options: StageOptions) => void;

/** Recommended grid tessellation per layer role for buttery-smooth soft-body deformation */
function getMeshGridSize(id: string): [number, number] {
  switch (id) {
    case 'hair_back':
      return [13, 18];
    case 'hair_front':
      return [21, 22];
    case 'hair_front_L':
    case 'hair_front_C':
    case 'hair_front_R':
      return [11, 18];
    case 'tail':
      return [11, 15];
    case 'head_base':
      return [21, 19];
    case 'body':
      return [9, 15];
    case 'collar_back':
    case 'neck':
      return [9, 7];
    case 'hair_bow':
    case 'xmas_ribbon':
      return [9, 11];
    case 'ear_L':
    case 'ear_R':
      return [9, 9];
    case 'eye_white_L':
    case 'eye_white_R':
    case 'eyelid_L':
    case 'eyelid_R':
      return [11, 7];
    case 'eyelid_closed_L':
    case 'eyelid_closed_R':
    case 'eyelid_happy_L':
    case 'eyelid_happy_R':
      return [11, 5];
    case 'iris_L':
    case 'iris_R':
      return [9, 9];
    case 'brow_L':
    case 'brow_R':
      return [9, 5];
    case 'mouth_closed':
    case 'mouth_smile':
    case 'mouth_tiny_u':
    case 'mouth_small_o':
    case 'mouth_half_e':
    case 'mouth_mid_a':
    case 'mouth_open_fang':
      return [9, 7];
    default:
      return [7, 7];
  }
}

/**
 * Extracts a pixel-accurate closed almond polygon contour from a sclera texture's
 * alpha channel so PixiJS v8 hardware stencil masking clips the iris strictly inside
 * the curved eye opening (never using a rectangular MeshPlane bounding box).
 */
function traceScleraContour(
  tex: Texture,
  bbox: { x: number; y: number; width: number; height: number },
  samples = 18
): ScleraContourPoint[] {
  const w = Math.max(2, Math.ceil(bbox.width));
  const h = Math.max(2, Math.ceil(bbox.height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const resource = tex.source.resource as CanvasImageSource | undefined;
  if (!ctx || !resource) {
    const pts: ScleraContourPoint[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const u = 0.5 + 0.46 * Math.cos(a);
      const v = 0.5 + 0.44 * Math.sin(a);
      pts.push({ x: bbox.x + u * bbox.width, y: bbox.y + v * bbox.height, u, v });
    }
    return pts;
  }

  ctx.drawImage(resource, bbox.x, bbox.y, w, h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const topPts: ScleraContourPoint[] = [];
  const botPts: ScleraContourPoint[] = [];

  for (let i = 0; i < samples; i++) {
    const frac = (i + 0.5) / samples;
    const lx = clamp(Math.floor(frac * w), 0, w - 1);
    let topY = -1;
    let botY = -1;
    for (let ly = 0; ly < h; ly++) {
      const a = data[(ly * w + lx) * 4 + 3];
      if (a > 72) {
        if (topY === -1) topY = ly;
        botY = ly;
      }
    }
    if (topY !== -1 && botY - topY >= 3) {
      const ty = Math.min(botY - 1, topY + 0.5);
      const by = Math.max(ty + 1, botY - 1.5);
      const u = lx / Math.max(1, w - 1);
      topPts.push({ x: bbox.x + lx, y: bbox.y + ty, u, v: ty / Math.max(1, h - 1) });
      botPts.push({ x: bbox.x + lx, y: bbox.y + by, u, v: by / Math.max(1, h - 1) });
    }
  }

  if (topPts.length < 4) {
    const pts: ScleraContourPoint[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const u = 0.5 + 0.46 * Math.cos(a);
      const v = 0.5 + 0.44 * Math.sin(a);
      pts.push({ x: bbox.x + u * bbox.width, y: bbox.y + v * bbox.height, u, v });
    }
    return pts;
  }

  botPts.reverse();
  return [...topPts, ...botPts];
}

/**
 * Measures true solid-alpha visual bounds (alpha >= 64) of a mouth sprite in full canvas coords.
 * Prevents faint outer anti-alias / JPEG halo pixels from pulling the mouth center off-axis.
 */
function measureSolidMouthBounds(
  tex: Texture,
  bbox: { x: number; y: number; width: number; height: number }
): SolidMouthBounds {
  const fallback: SolidMouthBounds = {
    centerX: bbox.x + bbox.width * 0.5,
    centerY: bbox.y + bbox.height * 0.5,
    topY: bbox.y,
    bottomY: bbox.y + bbox.height,
  };
  const w = Math.max(2, Math.ceil(bbox.width));
  const h = Math.max(2, Math.ceil(bbox.height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const resource = tex.source.resource as CanvasImageSource | undefined;
  if (!ctx || !resource) return fallback;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(resource, bbox.x, bbox.y, w, h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] >= 64) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return fallback;

  return {
    centerX: bbox.x + (minX + maxX) * 0.5,
    centerY: bbox.y + (minY + maxY) * 0.5,
    topY: bbox.y + minY,
    bottomY: bbox.y + maxY,
  };
}

/** Delicate watercolor cheek blush texture (soft & subtle, never harsh clown circles) */
function createBlushTexture(): Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 146, 168, 0.56)');
    grad.addColorStop(0.5, 'rgba(255, 164, 184, 0.24)');
    grad.addColorStop(1, 'rgba(255, 178, 196, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}

/**
 * Charter Studio v0.2 Soft-Body Mesh Deformation Stage Engine (PixiJS v8)
 *
 * Synthesizes proven open-source Live2D techniques from `nano-live2d-studio`, `iki`,
 * and `mesh-avatar-studio`:
 *   1. Tight-bbox `SoftMesh` (`MeshPlane`) deformation — 100% of vertices sit on artwork.
 *   2. 4x4 Cubic Bezier FFD head warp + 2.5D spherical projection + skull seam glue.
 *   3. Rayleigh-damped 2-link double pendulums for silky root-pinned hair, white lock,
 *      bow ribbons, and curved cat-tail spine deformation (zero cardboard rigidity!).
 *   4. Anatomically correct non-squashing blink (upper lid descends onto 68% lower-lid
 *      line while lower lash stays stationary; sclera mesh clips iris without squashing).
 *   5. Crisp mutually-exclusive mouth states with upper-lip anchor (zero pancake squash!).
 *   6. Smooth exponential parameter interpolation + organic asymmetric breath & blink.
 */
export class AvatarStage implements AvatarStageController {
  private app: Application | null = null;
  private hostEl: HTMLElement;
  private rig: RigConfig | null = null;
  private manifest: AvatarManifest | null = null;
  private readonly fringe = new FringeGate();
  private readonly attachment: [number, number] = [0, 0];
  private readonly headPose = new HeadPoseBinding();
  private activeSkinId = 'default';
  private activeOutfitId: string | null = null;
  private accessoryVisibility = new Map<string, boolean>();
  private overlayVisibility = new Map<string, boolean>();
  private disabledLayerIds = new Set<string>();
  private presetAnimFrame = 0;

  private rootContainer = new Container();
  private layerContainer = new Container();
  private debugOverlay = new Container();

  private layers = new Map<string, LayerRuntime>();
  private blushL: Sprite | null = null;
  private blushR: Sprite | null = null;
  private debugHandles = new Map<string, Container>();

  // Target params (controlled by UI / presets / webcam) & smoothed runtime params
  private params: AvatarParams = { ...DEFAULT_AVATAR_PARAMS };
  private sp: AvatarParams = { ...DEFAULT_AVATAR_PARAMS };
  private options: StageOptions = { ...DEFAULT_STAGE_OPTIONS };
  private subscribers = new Set<Subscriber>();

  // Shared 4x4 FFD head warp grid & scratch buffers (zero per-frame GC allocations)
  private headWarp: HeadWarpGrid = createHeadWarpGrid();
  private readonly tmpVec: [number, number] = [0, 0];
  private readonly tmpPair = new Float32Array(2);

  // Coupled soft-body physics chains (calm, well-damped ratios so hair drapes like silk without wild flailing)
  private hairBackChain = new DoublePendulumChain({
    freqHz: 0.84,
    dampingRatio: 0.42,
    maxAngleRad: 0.28,
    accelGain: 0.58,
    windAmp: 0.018,
    windPhase: 0.2,
  });
  private hairSideLeftChain = new DoublePendulumChain({
    freqHz: 1.02,
    dampingRatio: 0.4,
    maxAngleRad: 0.3,
    accelGain: 0.68,
    windAmp: 0.02,
    windPhase: 1.4,
  });
  private hairSideRightChain = new DoublePendulumChain({
    freqHz: 1.08,
    dampingRatio: 0.4,
    maxAngleRad: 0.28,
    accelGain: 0.64,
    windAmp: 0.018,
    windPhase: 2.3,
  });
  private tailChain = new DoublePendulumChain({
    freqHz: 0.68,
    dampingRatio: 0.24,
    maxAngleRad: 0.88,
    accelGain: 1.15,
    windAmp: 0,
    windPhase: 0.9,
  });
  private bowRibbonChain = new DoublePendulumChain({
    freqHz: 1.24,
    dampingRatio: 0.38,
    maxAngleRad: 0.32,
    accelGain: 0.75,
    windAmp: 0.02,
    windPhase: 3.1,
  });
  private bangsSpring = new DampedSpring1D(1.45, 0.42, 0.35);
  private hairBounceSpring = new DampedSpring1D(2.15, 0.38, 0.45);
  private earLSpring = new DampedSpring1D(2.1, 0.34, 0.45);
  private earRSpring = new DampedSpring1D(2.05, 0.34, 0.45);
  private eyeJellyX = new DampedSpring1D(2.8, 0.38, 0.5);
  private eyeJellyY = new DampedSpring1D(2.9, 0.38, 0.5);

  private readonly headMotion = new HeadMotion();

  // Motion velocity / acceleration trackers
  private elapsedSec = 0;
  private tailHappyPhase = 0;
  private prevHeadYaw = 0;
  private prevHeadPitch = 0;
  private prevHeadRoll = 0;
  private prevBodySway = 0;
  private smoothVelYaw = 0;
  private smoothVelPitch = 0;
  private smoothVelRoll = 0;
  private smoothVelSway = 0;
  private prevVelYaw = 0;
  private prevEyeX = 0;
  private prevEyeY = 0;
  private prevOpenL = 1;
  private prevOpenR = 1;

  // Organic asymmetric auto-blink state machine (60ms close / 20ms hold / 105ms open + 20% double-blink)
  private blinkTimer = 2.6;
  private blinkElapsed = -1;
  private blinkDuration = 0.185;
  private pendingDoubleBlink = false;
  private autoBlinkFactor = 1;
  private blinkBrowDip = 0;

  // Smooth mouse follow with organic engagement transition & return-to-neutral
  private readonly pointerFollow = new PointerFollowFilter();
  private externalPointerActive = false;

  // Camera pan & zoom
  private panX = 0;
  private panY = 0;
  private smoothZoom = 1;
  private smoothOffsetY = 0;
  private isPanning = false;
  private canvasPanEnabled = true;
  private panStart = { x: 0, y: 0, panX: 0, panY: 0 };

  // Low-res dilated silhouette hit mask for zero-stall desktop click-through
  private silhouetteW = 0;
  private silhouetteH = 0;
  private silhouetteMask: Uint8Array | null = null;
  private baseTailModeBeforePreset: StageOptions['tailMode'] | null = null;

  // Pivot drag state
  private draggingPivotId: string | null = null;

  // Bound DOM listeners
  private onWindowPointerMove: (e: PointerEvent) => void;
  private onDocumentPointerLeave: () => void;
  private onWindowPointerUp: () => void;
  private onWheel: (e: WheelEvent) => void;
  private onCanvasPointerDown: (e: PointerEvent) => void;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;

    this.onWindowPointerMove = (e: PointerEvent) => {
      if (!this.externalPointerActive) {
        const rect = this.hostEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
          this.pointerFollow.setTarget(nx, ny, true);
        }
      }

      if (this.isPanning && !this.draggingPivotId) {
        this.panX = this.panStart.panX + (e.clientX - this.panStart.x);
        this.panY = this.panStart.panY + (e.clientY - this.panStart.y);
      }
    };

    this.onDocumentPointerLeave = () => {
      if (!this.externalPointerActive) {
        this.pointerFollow.setActive(false);
      }
    };

    this.onWindowPointerUp = () => {
      this.isPanning = false;
      this.draggingPivotId = null;
    };

    this.onCanvasPointerDown = (e: PointerEvent) => {
      if (!this.canvasPanEnabled || e.button !== 0 || this.draggingPivotId) return;
      this.isPanning = true;
      this.panStart = { x: e.clientX, y: e.clientY, panX: this.panX, panY: this.panY };
    };

    this.onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.92 : 1.08;
      const nextZoom = clamp(Number((this.options.cameraZoom * factor).toFixed(3)), 0.6, 2.5);
      this.setOptions({ cameraZoom: nextZoom });
    };
  }

  public async init(rigOrManifestUrl = '/assets/avatar_manifest.json'): Promise<void> {
    const app = new Application();
    await app.init({
      resizeTo: this.hostEl,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      backgroundAlpha: 0,
      powerPreference: 'high-performance',
    });
    this.app = app;
    this.hostEl.appendChild(app.canvas);

    this.layerContainer.sortableChildren = true;
    this.rootContainer.addChild(this.layerContainer);
    this.rootContainer.addChild(this.debugOverlay);
    app.stage.addChild(this.rootContainer);

    app.stage.eventMode = 'static';
    app.stage.on('globalpointermove', this.handleStagePointerMove);

    window.addEventListener('pointermove', this.onWindowPointerMove);
    document.addEventListener('pointerleave', this.onDocumentPointerLeave);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    app.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    app.canvas.addEventListener('wheel', this.onWheel, { passive: false });

    if (rigOrManifestUrl.endsWith('avatar_manifest.json')) {
      const loadedManifest = await this.tryLoadManifest(rigOrManifestUrl);
      if (loadedManifest) {
        await this.loadSkinInternal(loadedManifest.defaultSkinId);
      } else {
        await this.loadRig('/assets/models/winter_coat/layers/rig_config.json');
      }
    } else {
      await this.loadRig(rigOrManifestUrl);
    }
    this.applyBackgroundClass();

    app.ticker.add((ticker) => {
      const dtSec = ticker.deltaMS / 1000;
      this.update(dtSec);
    });
  }

  private async tryLoadManifest(manifestUrl: string): Promise<AvatarManifest | null> {
    try {
      const res = await fetch(`${manifestUrl}?t=${Date.now()}`);
      if (!res.ok) return null;
      const parsed = (await res.json()) as AvatarManifest;
      if (!parsed || !Array.isArray(parsed.skins) || parsed.skins.length === 0) return null;
      this.manifest = parsed;
      return parsed;
    } catch {
      return null;
    }
  }

  private getActiveSkinEntry(): SkinManifestEntry | null {
    if (!this.manifest) return null;
    return (
      this.manifest.skins.find((s) => s.id === this.activeSkinId) ??
      this.manifest.skins.find((s) => s.id === this.manifest!.defaultSkinId) ??
      this.manifest.skins[0] ??
      null
    );
  }

  private getActiveSkinTuning(): SkinTuning {
    return this.getActiveSkinEntry()?.tuning ?? {};
  }

  private resolveLayerTextureUrl(file: string, baseDir: string): string {
    if (/^(https?:\/\/|\/|data:)/i.test(file)) {
      return `${file}?t=${Date.now()}`;
    }
    const cleanBase = baseDir.replace(/\/+$/, '');
    return `${cleanBase}/${file}?t=${Date.now()}`;
  }

  private rebuildDisabledLayerSet(): void {
    this.disabledLayerIds.clear();
    const skin = this.getActiveSkinEntry();
    if (!skin) return;

    const syncToggle = (
      entry: AccessoryManifestEntry | OverlayManifestEntry,
      map: Map<string, boolean>,
      fallbackDefault: boolean
    ) => {
      const visible = map.get(entry.id) ?? fallbackDefault;
      if (!visible) {
        for (const id of entry.layerIds ?? []) this.disabledLayerIds.add(id);
        for (const extra of entry.extraLayers ?? []) this.disabledLayerIds.add(extra.id);
      } else if ('hideLayerIds' in entry && entry.hideLayerIds) {
        for (const id of entry.hideLayerIds) this.disabledLayerIds.add(id);
      }
    };

    for (const acc of skin.accessories ?? []) {
      syncToggle(acc, this.accessoryVisibility, acc.defaultVisible);
    }
    for (const ov of skin.overlays ?? []) {
      syncToggle(ov, this.overlayVisibility, ov.defaultVisible ?? false);
    }

    for (const [id, rt] of this.layers) {
      if (this.disabledLayerIds.has(id)) {
        rt.softMesh.mesh.visible = false;
        if (rt.maskGraphics) rt.maskGraphics.visible = false;
      } else if (rt.config.visible) {
        rt.softMesh.mesh.visible = true;
      }
    }
  }

  private async loadSkinInternal(
    skinId: string,
    outfitId?: string,
    applyCameraDefault = true
  ): Promise<void> {
    if (!this.manifest) return;
    const skin =
      this.manifest.skins.find((s) => s.id === skinId) ??
      this.manifest.skins.find((s) => s.id === this.manifest!.defaultSkinId) ??
      this.manifest.skins[0];
    if (!skin) return;

    const skinChanged = !this.rig || skin.id !== this.activeSkinId;
    if (skinChanged) this.resetFringe();
    const token = this.headPose.begin(skin.id);
    this.activeSkinId = skin.id;

    const outfits = skin.outfits ?? [];
    const chosenOutfit: OutfitManifestEntry | null =
      outfits.find((o) => o.id === outfitId) ??
      outfits.find((o) => o.id === skin.defaultOutfitId) ??
      outfits[0] ??
      null;
    this.activeOutfitId = chosenOutfit?.id ?? null;

    if (skinChanged || this.accessoryVisibility.size === 0) {
      this.accessoryVisibility.clear();
      for (const acc of skin.accessories ?? []) {
        this.accessoryVisibility.set(acc.id, acc.defaultVisible);
      }
    }
    if (skinChanged) {
      this.overlayVisibility.clear();
      for (const ov of skin.overlays ?? []) {
        this.overlayVisibility.set(ov.id, ov.defaultVisible ?? false);
      }
    } else {
      for (const ov of skin.overlays ?? []) {
        if (!this.overlayVisibility.has(ov.id)) {
          this.overlayVisibility.set(ov.id, ov.defaultVisible ?? false);
        }
      }
    }

    const baseDir = skin.layerBaseUrl ?? skin.rigUrl.replace(/\/[^/]+$/, '');
    await this.loadRig(skin.rigUrl, {
      skin, token,
      layerBaseUrl: baseDir,
      outfit: chosenOutfit ?? undefined,
      accessories: skin.accessories,
      overlays: skin.overlays,
    });

    if (!this.headPose.isCurrent(token)) return;
    if (applyCameraDefault) {
      this.panX = 0;
      this.panY = 0;
      const presets = skin.cameraPresets ?? DEFAULT_CAMERA_PRESETS;
      // Preserve active framing band (full / half / face) when switching skins if possible
      const curZoom = this.options.cameraZoom;
      const preferredId = curZoom >= 1.55 ? 'face' : curZoom >= 1.2 ? 'half' : 'full';
      const chosen = presets.find((p) => p.id === preferredId) ?? presets[0];
      if (chosen) {
        this.setOptions({ cameraZoom: chosen.zoom, cameraOffsetY: chosen.offsetY });
      }
    }
  }

  public async loadRig(
    rigUrl: string,
    compose?: {
      skin?: SkinManifestEntry;
      token?: number;
      layerBaseUrl?: string;
      outfit?: OutfitManifestEntry;
      accessories?: AccessoryManifestEntry[];
      overlays?: OverlayManifestEntry[];
    }
  ): Promise<void> {
    if (!compose?.token) this.resetFringe();
    const token = compose?.token ?? this.headPose.begin();
    const res = await fetch(`${rigUrl}?t=${Date.now()}`);
    if (!res.ok) {
      throw new Error(`无法加载角色配置 ${rigUrl} (HTTP ${res.status})`);
    }
    const baseRig = (await res.json()) as RigConfig;
    if (!this.headPose.isCurrent(token)) return;
    const baseDir = compose?.layerBaseUrl ?? rigUrl.replace(/\/[^/]+$/, '');

    // Compose base rig + outfit overrides + extra outfit/accessory/overlay layers cleanly
    const overrides = compose?.outfit?.layerOverrides ?? {};
    const composedLayers: LayerConfig[] = [];
    const seenIds = new Set<string>();

    for (const rawLayer of baseRig.layers) {
      if (Object.prototype.hasOwnProperty.call(overrides, rawLayer.id)) {
        const overrideVal = overrides[rawLayer.id];
        if (overrideVal === null) {
          continue; // Outfit explicitly suppresses this layer (e.g. collar_back for off-shoulder dress)
        }
        composedLayers.push({ ...rawLayer, file: overrideVal, slot: rawLayer.slot ?? 'outfit' });
      } else {
        composedLayers.push({ ...rawLayer });
      }
      seenIds.add(rawLayer.id);
    }

    const appendExtras = (extras: LayerConfig[] | undefined, slot: LayerConfig['slot']) => {
      if (!extras) return;
      for (const extra of extras) {
        if (seenIds.has(extra.id)) continue;
        composedLayers.push({ ...extra, slot: extra.slot ?? slot });
        seenIds.add(extra.id);
      }
    };

    appendExtras(compose?.outfit?.extraLayers, 'outfit');
    for (const acc of compose?.accessories ?? []) {
      appendExtras(acc.extraLayers, 'accessory');
    }
    for (const ov of compose?.overlays ?? []) {
      appendExtras(ov.extraLayers, 'overlay');
    }

    const rig: RigConfig = {
      ...baseRig,
      layers: composedLayers,
    };
    // Commit textures and calibration together, after the last async boundary.
    const textures = rig.layers.map(async (layer) => {
      const texUrl = this.resolveLayerTextureUrl(layer.file, baseDir);
      const tex = await Assets.load<Texture>(texUrl);
      return { layer, tex };
    });
    const [loaded, calibration] = await Promise.all([
      Promise.all(textures),
      this.headPose.load(token, rig, compose?.skin?.id, compose?.skin?.headPoseUrl),
    ]);
    if (!this.headPose.isCurrent(token)) return;
    this.resetFringe();
    this.headPose.current = calibration;
    this.rig = rig;

    for (const rt of this.layers.values()) {
      rt.tailSpineRig?.destroy();
      (rt.knitPair?.shared ?? rt.softMesh).destroy();
      rt.knitPair?.baseline.destroy();
      rt.knitPair?.baselineMask?.destroy(true);
      rt.maskedTexture?.destroy(true);
      rt.maskGraphics?.destroy();
      rt.fringeMask?.destroy();
    }
    this.blushL?.destroy();
    this.blushR?.destroy();
    this.blushL = null;
    this.blushR = null;
    this.layerContainer.removeChildren();
    this.debugOverlay.removeChildren();
    this.layers.clear();
    this.debugHandles.clear();

    const texById = new Map<string, Texture>();
    // Co-tessellate overlapping paintings: equal rest points must also have
    // equal triangle diagonals and interpolation weights at the knot.
    const centerFrame = calibration?.occlusion?.enabled &&
      loaded.some(({layer}) => layer.id === 'hair_front_L') &&
      loaded.some(({layer}) => layer.id === 'hair_front_R')
      ? rig.layers.find(l => l.id === 'hair_front_C')?.bbox : undefined;
    for (const { layer, tex } of loaded) {
      texById.set(layer.id, tex);
      const knit = this.activeSkinId === 'casual_knit' && rig.canvas.width === 2048 && rig.canvas.height === 3072;
      const knitHair = knit && layer.id.startsWith('hair_front_');
      const sharedFrame = knit && (layer.id === 'hair_front_R' || layer.id === 'hair_bow' || layer.id === 'xmas_ribbon')
        ? centerFrame : undefined;
      const [vx, vy] = knitHair || sharedFrame ? [23, 31] : getMeshGridSize(layer.id);
      const softMesh = new SoftMesh(tex, sharedFrame ?? layer.bbox, rig.canvas.width, rig.canvas.height, vx, vy, 4);
      const maskedTexture = knit && (layer.id === 'hair_front_C' || layer.id === 'hair_front_R' ||
        (layer.id === 'head_base' && layer.bbox.y + layer.bbox.height === 677))
        ? maskKnitLayer(softMesh, layer.id) : undefined;
      if (maskedTexture) softMesh.mesh.texture = maskedTexture;
      softMesh.mesh.zIndex = layer.zIndex;
      softMesh.mesh.visible = layer.visible;

      let knitPair: LayerRuntime['knitPair'];
      if (sharedFrame) {
        const [nx, ny] = knitHair ? [23, 31] : getMeshGridSize(layer.id);
        const baseline = new SoftMesh(tex, layer.bbox, rig.canvas.width, rig.canvas.height, nx, ny);
        const baselineMask = knitHair ? maskKnitLayer(baseline, layer.id) : undefined;
        if (baselineMask) baseline.mesh.texture = baselineMask;
        baseline.mesh.zIndex = layer.zIndex;
        baseline.mesh.visible = false;
        this.layerContainer.addChild(baseline.mesh);
        knitPair = { shared: softMesh, baseline, baselineMask };
      }

      let tailSpineRig: TailSpineRigHandle | undefined;
      if (layer.id === 'tail') {
        const createTail = tailSpineModules['./TailSpineMesh.ts']?.createTailSpineRig;
        if (createTail) {
          const built = createTail(tex, layer.bbox, layer.pivot, rig.canvas.width, rig.canvas.height, {
            bellRange: this.getActiveSkinTuning().tailBellRange ?? null,
          });
          if (built) {
            tailSpineRig = built;
            tailSpineRig.mesh.zIndex = layer.zIndex;
            tailSpineRig.mesh.visible = layer.visible;
            this.layerContainer.addChild(tailSpineRig.mesh);
          }
        }
      }
      if (!tailSpineRig) {
        this.layerContainer.addChild(softMesh.mesh);
      }

      const mouthBounds =
        layer.parent === 'mouth' || layer.id.startsWith('mouth_')
          ? measureSolidMouthBounds(tex, layer.bbox)
          : undefined;

      this.layers.set(layer.id, {
        config: layer,
        softMesh,
        maskedTexture,
        knitPair,
        tailSpineRig,
        mouthBounds,
        center: {
          x: layer.bbox.x + layer.bbox.width * 0.5,
          y: layer.bbox.y + layer.bbox.height * 0.5,
        },
      });
    }

    if (calibration?.occlusion?.enabled) this.initFringe(texById.get('head_base'));

    // Bind pixel-accurate traced almond Graphics stencil masks on irises (clips strictly inside curved sclera!)
    for (const runtime of this.layers.values()) {
      const maskId = runtime.config.maskBy;
      if (maskId && this.layers.has(maskId) && texById.has(maskId)) {
        const maskTarget = this.layers.get(maskId)!;
        const maskTex = texById.get(maskId)!;
        const contour = traceScleraContour(maskTex, maskTarget.config.bbox, 20);
        const maskGraphics = new Graphics();
        maskGraphics.zIndex = runtime.config.zIndex - 0.5;
        this.layerContainer.addChild(maskGraphics);
        runtime.softMesh.mesh.mask = maskGraphics;
        runtime.maskGraphics = maskGraphics;
        runtime.maskContour = contour;
        runtime.maskScratch = new Array<number>(contour.length * 2);
      }
    }

    // Subtle procedural cheek blush between body (30) and eyes (50)
    const blushTex = createBlushTexture();
    if (this.layers.has('eye_white_L') && this.layers.has('eye_white_R')) {
      this.blushL = new Sprite(blushTex);
      this.blushL.anchor.set(0.5);
      this.blushL.zIndex = 45;
      this.blushL.scale.set(0.76, 0.44);
      this.layerContainer.addChild(this.blushL);

      this.blushR = new Sprite(blushTex);
      this.blushR.anchor.set(0.5);
      this.blushR.zIndex = 45;
      this.blushR.scale.set(0.76, 0.44);
      this.layerContainer.addChild(this.blushR);
    }

    this.layerContainer.sortChildren();
    this.rebuildDisabledLayerSet();
    this.rebuildSilhouetteMask(texById);
    this.rebuildPivotHandles();
    this.notify();
  }

  private rebuildSilhouetteMask(texById: Map<string, Texture>): void {
    if (!this.rig) {
      this.silhouetteMask = null;
      return;
    }
    const cw = this.rig.canvas.width;
    const ch = this.rig.canvas.height;
    const mw = 160;
    const mh = Math.max(1, Math.round((mw * ch) / Math.max(1, cw)));
    const canvas = document.createElement('canvas');
    canvas.width = mw;
    canvas.height = mh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      this.silhouetteMask = null;
      return;
    }

    for (const layer of this.rig.layers) {
      if (!layer.visible || this.disabledLayerIds.has(layer.id)) continue;
      const tex = texById.get(layer.id);
      const resource = tex?.source.resource as CanvasImageSource | undefined;
      if (!resource) continue;
      ctx.drawImage(resource, 0, 0, mw, mh);
    }

    const rgba = ctx.getImageData(0, 0, mw, mh).data;
    const raw = new Uint8Array(mw * mh);
    for (let i = 0; i < raw.length; i++) {
      if (rgba[i * 4 + 3] > 20) raw[i] = 1;
    }

    // Dilate by 2 cells (~24px in 2K space) so fine hair tips & cat ears are effortless to grab
    const dilated = new Uint8Array(mw * mh);
    const radius = 2;
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        if (!raw[y * mw + x]) continue;
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(mh - 1, y + radius);
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(mw - 1, x + radius);
        for (let yy = y0; yy <= y1; yy++) {
          const row = yy * mw;
          for (let xx = x0; xx <= x1; xx++) {
            dilated[row + xx] = 1;
          }
        }
      }
    }

    this.silhouetteW = mw;
    this.silhouetteH = mh;
    this.silhouetteMask = dilated;
  }

  public setCanvasPanEnabled(enabled: boolean): void {
    this.canvasPanEnabled = enabled;
    if (!enabled) this.isPanning = false;
  }

  public setExternalPointerMode(active: boolean): void {
    this.externalPointerActive = active;
  }

  public setPointerTarget(nx: number, ny: number, active = true): void {
    this.pointerFollow.setTarget(nx, ny, active);
  }

  public isPointOnAvatar(clientX: number, clientY: number): boolean {
    if (!this.rig) return false;
    const rect = this.hostEl.getBoundingClientRect();
    const scale = this.rootContainer.scale.x;
    if (scale <= 0.0001) return false;
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const cx = (lx - this.rootContainer.position.x) / scale;
    const cy = (ly - this.rootContainer.position.y) / scale;
    const cw = this.rig.canvas.width;
    const ch = this.rig.canvas.height;
    if (cx < 0 || cy < 0 || cx >= cw || cy >= ch) return false;
    if (!this.silhouetteMask || this.silhouetteW <= 0 || this.silhouetteH <= 0) return true;
    const mx = clamp(Math.floor((cx / cw) * this.silhouetteW), 0, this.silhouetteW - 1);
    const my = clamp(Math.floor((cy / ch) * this.silhouetteH), 0, this.silhouetteH - 1);
    return this.silhouetteMask[my * this.silhouetteW + mx] === 1;
  }

  private rebuildPivotHandles(): void {
    this.debugOverlay.removeChildren();
    this.debugHandles.clear();
    if (!this.rig) return;

    for (const layer of this.rig.layers) {
      const handle = new Container();
      handle.position.set(layer.pivot.x, layer.pivot.y);
      handle.eventMode = 'static';
      handle.cursor = 'grab';

      const ring = new Graphics();
      ring.circle(0, 0, 12).fill({ color: 0xffffff, alpha: 0.94 }).stroke({ color: 0x1c2541, width: 3 });
      ring.circle(0, 0, 5).fill({ color: 0xe09f35 });

      const tag = new Text({
        text: layer.name,
        style: {
          fontFamily: 'Inter, Microsoft YaHei UI, sans-serif',
          fontSize: 22,
          fill: 0x1c2541,
          fontWeight: '600',
          stroke: { color: 0xffffff, width: 4 },
        },
      });
      tag.position.set(16, -12);

      handle.addChild(ring, tag);
      handle.on('pointerdown', (ev: FederatedPointerEvent) => {
        ev.stopPropagation();
        this.draggingPivotId = layer.id;
        this.isPanning = false;
      });

      this.debugOverlay.addChild(handle);
      this.debugHandles.set(layer.id, handle);
    }
    this.debugOverlay.visible = this.options.showPivotDebugger;
  }

  private handleStagePointerMove = (ev: FederatedPointerEvent): void => {
    if (!this.draggingPivotId || !this.rig) return;
    const local = this.rootContainer.toLocal(ev.global);
    const x = Math.round(clamp(local.x, 0, this.rig.canvas.width));
    const y = Math.round(clamp(local.y, 0, this.rig.canvas.height));
    this.updateLayerPivot(this.draggingPivotId, { x, y });
  };

  private smoothParams(dtSec: number): void {
    const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
    // In webcam mode, One-Euro Filter already smooths the 30-60FPS stream;
    // keep engine smoothing crisp to prevent double-lag while eliminating 30->60fps stepping.
    const isWebcam = this.options.trackingMode === 'webcam';
    const fast = 1 - Math.exp(-(isWebcam ? 44 : 18) * dt);
    const med = 1 - Math.exp(-(isWebcam ? 32 : 12) * dt);
    const pose = 1 - Math.exp(-(isWebcam ? 26 : 9.5) * dt);

    const t = this.params;
    const s = this.sp;

    this.headMotion.step(t, s, this.options, dt);
    s.breath = lerp(s.breath, t.breath, med);

    s.eyeOpenL = lerp(s.eyeOpenL, t.eyeOpenL, fast);
    s.eyeOpenR = lerp(s.eyeOpenR, t.eyeOpenR, fast);
    const gaze = this.options.trackingMode === 'mouse' ? 1 - Math.exp(-dt * 16) : fast;
    s.eyeBallX = lerp(s.eyeBallX, t.eyeBallX, gaze);
    s.eyeBallY = lerp(s.eyeBallY, t.eyeBallY, gaze);

    s.browY = lerp(s.browY, t.browY, med);
    s.browForm = lerp(s.browForm, t.browForm, med);

    s.mouthOpen = lerp(s.mouthOpen, t.mouthOpen, fast);
    s.mouthSmile = lerp(s.mouthSmile, t.mouthSmile, med);
    s.mouthFang = lerp(s.mouthFang, t.mouthFang, med);

    s.blush = lerp(s.blush, t.blush, med);
    s.earTwitchL = lerp(s.earTwitchL, t.earTwitchL, fast);
    s.earTwitchR = lerp(s.earTwitchR, t.earTwitchR, fast);
    s.earFlatten = lerp(s.earFlatten, t.earFlatten, med);
    s.tailSwing = lerp(s.tailSwing, t.tailSwing, pose);
    s.tailTipCurl = lerp(s.tailTipCurl, t.tailTipCurl, pose);
  }

  private updateAutoBlink(dtSec: number): void {
    if (this.blinkElapsed >= 0) {
      this.blinkElapsed += dtSec;
      const t = this.blinkElapsed / this.blinkDuration;
      if (t >= 1) {
        this.blinkElapsed = -1;
        this.autoBlinkFactor = 1;
        this.blinkBrowDip = 0;
        if (this.pendingDoubleBlink) {
          this.pendingDoubleBlink = false;
          this.blinkTimer = 0.21;
        } else {
          this.blinkTimer = 2.6 + Math.random() * 3.2;
          this.pendingDoubleBlink = Math.random() < 0.2;
        }
      } else if (t < 0.34) {
        // Crisp 63ms close
        const k = t / 0.34;
        this.autoBlinkFactor = 1 - Math.sin(k * Math.PI * 0.5);
        this.blinkBrowDip = -0.045 * Math.sin(k * Math.PI * 0.5);
      } else if (t < 0.44) {
        // Brief 18ms hold
        this.autoBlinkFactor = 0;
        this.blinkBrowDip = -0.045;
      } else {
        // Soft airy 104ms reopen
        const k = (t - 0.44) / 0.56;
        const openCurve = 1 - Math.pow(Math.cos(k * Math.PI * 0.5), 1.25);
        this.autoBlinkFactor = openCurve;
        this.blinkBrowDip = -0.045 * (1 - openCurve);
      }
    } else {
      this.autoBlinkFactor = 1;
      this.blinkBrowDip = 0;
      this.blinkTimer -= dtSec;
      if (this.blinkTimer <= 0) {
        this.blinkElapsed = 0;
      }
    }
  }

  private update(dtSec: number): void {
    if (!this.app || !this.rig) return;
    const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
    this.elapsedSec += dt;

    // 1. Asymmetric organic breath (`pow(0.5 - 0.5*cos, 1.35)`) — stays alive even in webcam mode
    if (this.options.autoBreath) {
      const b = Math.pow(0.5 - 0.5 * Math.cos(this.elapsedSec * 1.65), 1.35);
      this.params.breath = b;
    }

    if (this.options.autoBlink && this.options.trackingMode !== 'webcam') {
      this.updateAutoBlink(dt);
    } else {
      this.autoBlinkFactor = 1;
      this.blinkBrowDip = 0;
    }

    // 2. Smooth localized mouse follow with organic engagement transition & return-to-neutral
    if (this.options.trackingMode === 'mouse') {
      const aim = this.pointerFollow.step(dt);
      aimAtPointer(this.params, aim);
    }

    // 3. Smooth parameter interpolation + camera framing
    this.smoothParams(dt);
    this.updateCameraTransform(dt);

    const p = this.sp;
    const scale = this.rig.canvas.width / 864; // reference normalized scale (~2.37 for 2K)
    // C2 soft-knee hydraulic cushion + delayed cervical neck lag + subtle organic turn-arc coupling
    const rawYaw = clamp(p.headYaw, -1.15, 1.15);
    const rawPitch = clamp(p.headPitch, -1.15, 1.15);
    const ax = softKneeSigned(rawYaw, 0.52, 0.82);
    const neckLagYaw = this.headMotion.neckYaw;
    const ay = clamp(softKneeSigned(rawPitch, 0.58, 0.86) - ax * ax * 0.042, -1, 1);
    const microTurnRoll = this.options.physicsEnabled ? (ax - neckLagYaw * 0.35) * 0.055 : 0;
    const azRad = clamp(p.headRoll + microTurnRoll, -1.05, 1.05) * ((20 * Math.PI) / 180);
    const breathWave = (p.breath - 0.5) * 2; // -1..+1
    const ambientSway = this.options.autoBreath
      ? (0.58 * Math.sin(this.elapsedSec * ((Math.PI * 2) / 3.7)) +
          0.42 * Math.sin(this.elapsedSec * ((Math.PI * 2) / 5.3) + 1.1)) *
        0.04
      : 0;

    // 4. Compute smoothed motion velocities & inertial accelerations for physics chains
    const rawVelYaw = clamp((ax - this.prevHeadYaw) / dt, -10, 10);
    const rawVelPitch = clamp((ay - this.prevHeadPitch) / dt, -10, 10);
    const rawVelRoll = clamp((p.headRoll - this.prevHeadRoll) / dt, -10, 10);
    const rawVelSway = clamp((p.bodySway - this.prevBodySway) / dt, -10, 10);
    const velEase = 1 - Math.exp(-dt * 28);
    this.smoothVelYaw = lerp(this.smoothVelYaw, rawVelYaw, velEase);
    this.smoothVelPitch = lerp(this.smoothVelPitch, rawVelPitch, velEase);
    this.smoothVelRoll = lerp(this.smoothVelRoll, rawVelRoll, velEase);
    this.smoothVelSway = lerp(this.smoothVelSway, rawVelSway, velEase);

    const velYaw = this.smoothVelYaw;
    const velPitch = this.smoothVelPitch;
    const velRoll = this.smoothVelRoll;
    const velSway = this.smoothVelSway;
    const accYaw = clamp((velYaw - this.prevVelYaw) / dt, -30, 30);
    const velEyeX = clamp((p.eyeBallX - this.prevEyeX) / dt, -14, 14);
    const velEyeY = clamp((p.eyeBallY - this.prevEyeY) / dt, -14, 14);

    this.prevHeadYaw = ax;
    this.prevHeadPitch = ay;
    this.prevHeadRoll = p.headRoll;
    this.prevBodySway = p.bodySway;
    this.prevVelYaw = velYaw;
    this.prevEyeX = p.eyeBallX;
    this.prevEyeY = p.eyeBallY;

    // Effective eye open (respects both user sliders and organic auto-blink)
    const openL = clamp(p.eyeOpenL * this.autoBlinkFactor, 0, 1.15);
    const openR = clamp(p.eyeOpenR * this.autoBlinkFactor, 0, 1.15);
    const browDip = this.blinkBrowDip;

    // Blink-triggered same-side cat ear impulse + subtle held-wink droop
    const eyeCloseRateL = clamp((this.prevOpenL - openL) / dt, 0, 14);
    const eyeCloseRateR = clamp((this.prevOpenR - openR) / dt, 0, 14);
    this.prevOpenL = openL;
    this.prevOpenR = openR;

    const eyeClosedL = clamp((0.36 - openL) / 0.36, 0, 1);
    const eyeClosedR = clamp((0.36 - openR) / 0.36, 0, 1);
    const isSingleWink = Math.abs(eyeClosedL - eyeClosedR) > 0.35;
    const winkEarWeight = isSingleWink ? 0.34 : 0.18;
    const earTargetL = -eyeClosedL * winkEarWeight;
    const earTargetR = eyeClosedR * winkEarWeight;
    const earBlinkKickL = -eyeCloseRateL * 0.48;
    const earBlinkKickR = eyeCloseRateR * 0.48;
    const earPitchKickL = -velPitch * 0.14;
    const earPitchKickR = velPitch * 0.14;

    // Geometric tiltHang handles steady-state gravity drape; physics chains handle smooth dynamic lag/overshoot!
    const headDriveAccel = -velYaw * 1.25 - velRoll * 1.45 - velSway * 1.0 - accYaw * 0.06;
    const verticalAccel = breathWave * 1.15 - velPitch * 2.6;
    const gravityHang = -azRad * 0.16;

    // Mode-aware fallback tail wave (monotonic phase integral avoids smile phase jumps!)
    const happyWag = 1 + Math.max(0, p.mouthSmile) * 0.45;
    this.tailHappyPhase += dt * happyWag;
    let modeTailWave = 0;
    if (this.options.tailMode === 'idle') {
      modeTailWave =
        (0.65 * Math.sin(this.elapsedSec * 1.15) + 0.35 * Math.sin(this.elapsedSec * 1.95 + 0.9)) * 0.09;
    } else if (this.options.tailMode === 'happy') {
      modeTailWave =
        (0.65 * Math.sin(this.tailHappyPhase * 1.55) +
          0.35 * Math.sin(this.tailHappyPhase * 2.45 + 0.9)) *
        (0.26 * happyWag);
    } else if (this.options.tailMode === 'impatient') {
      const cyc = this.elapsedSec % 2.1;
      const env = cyc < 0.95 ? Math.sin((cyc / 0.95) * Math.PI) : 0;
      modeTailWave = Math.sin(this.elapsedSec * 19.2) * 0.34 * env;
    }
    const tailTarget = p.tailSwing * 0.85 - p.bodySway * 0.44 - ax * 0.22 + modeTailWave;
    const tailDrive = -velSway * 4.8 - velYaw * 1.65 - velRoll * 1.1;

    let backA = { upper: 0, lower: 0 };
    let sideLA = { upper: 0, lower: 0 };
    let sideRA = { upper: 0, lower: 0 };
    let tailA = { upper: 0, lower: 0 };
    let bowA = { upper: 0, lower: 0 };
    let bangsVal = 0;
    let hairBounceVal = 0;
    let earLPhys = 0;
    let earRPhys = 0;
    let jellyX = 0;
    let jellyY = 0;

    if (this.options.physicsEnabled) {
      this.hairBackChain.step(dt, gravityHang * 0.9 - ax * 0.04 + ambientSway, headDriveAccel, verticalAccel);
      this.hairSideLeftChain.step(dt, gravityHang * 0.8 + ambientSway * 0.8, headDriveAccel * 1.08, verticalAccel * 0.9);
      this.hairSideRightChain.step(dt, gravityHang * 0.8 - ambientSway * 0.7, headDriveAccel * 1.0, verticalAccel * 0.9);
      this.tailChain.step(dt, tailTarget, tailDrive, breathWave * 1.15);
      this.bowRibbonChain.step(dt, gravityHang * 0.95, headDriveAccel * 1.15, verticalAccel);

      backA = this.hairBackChain.getClampedAngles();
      sideLA = this.hairSideLeftChain.getClampedAngles();
      sideRA = this.hairSideRightChain.getClampedAngles();
      tailA = this.tailChain.getClampedAngles();
      bowA = this.bowRibbonChain.getClampedAngles();

      bangsVal = this.bangsSpring.step(gravityHang * 0.45, dt, headDriveAccel * 0.04);
      hairBounceVal = this.hairBounceSpring.step(0, dt, -velPitch * 0.24 - breathWave * 0.015);
      earLPhys = this.earLSpring.step(earTargetL, dt, -velRoll * 0.22 - velYaw * 0.14 + earBlinkKickL + earPitchKickL);
      earRPhys = this.earRSpring.step(earTargetR, dt, -velRoll * 0.22 - velYaw * 0.14 + earBlinkKickR + earPitchKickR);
      jellyX = this.eyeJellyX.step(0, dt, velEyeX * 0.09);
      jellyY = this.eyeJellyY.step(0, dt, velEyeY * 0.09);
    } else {
      tailA = {
        upper: p.tailSwing * 0.45 - p.bodySway * 0.28,
        lower: p.tailSwing * 0.62 - p.bodySway * 0.36,
      };
      earLPhys = earTargetL * 0.85;
      earRPhys = earTargetR * 0.85;
    }

    // 5. Spine → Neck → Head hierarchy + 4x4 Cubic Bezier Face Warp
    const bodyRt = this.layers.get('body');
    const headRt = this.layers.get('head_base');
    const spinePivotX = bodyRt?.config.pivot.x ?? 1024;
    const spinePivotY = bodyRt?.config.pivot.y ?? 2950;
    const headBbox = headRt?.config.bbox ?? { x: 857, y: 195, width: 355, height: 446 };
    const tuning = this.getActiveSkinTuning();
    const hasSeparateNeck = this.layers.has('neck');
    const freeHead = hasSeparateNeck || Boolean(tuning.noNeckLock);
    // Anatomical skull-neck joint sits right behind the chin!
    const headPivotX = headRt?.config.pivot.x ?? 1034;
    const headPivotY = freeHead
      ? headBbox.y + headBbox.height * 0.96
      : headBbox.y + headBbox.height * 0.77;
    const headCenterY = freeHead
      ? headBbox.y + headBbox.height * 0.58
      : headBbox.y + headBbox.height * 0.46;
    const faceRxPx = Math.max(1, headBbox.width * 0.5);
    const faceRyPx = Math.max(1, headBbox.height * (freeHead ? 0.52 : 0.42));

    const bodyShiftX = (p.bodySway + ambientSway * 0.6) * 20;
    const bodyShiftY = -breathWave * 5.2;
    const bodyRot = (p.bodySway + ambientSway * 0.5) * 0.022;

    const bodyBbox = bodyRt?.config.bbox ?? { x: 400, y: 650, width: 1200, height: 2300 };
    const chestCenterY = bodyBbox.y + bodyBbox.height * 0.18;
    const chestSpreadY = Math.max(120, bodyBbox.height * 0.16);

    const transformBodyPoint = (x: number, y: number, out: Float32Array, idx: number): void => {
      const tw = clamp((spinePivotY - y) / Math.max(100, spinePivotY - headPivotY), 0, 1.08);
      // Chest breath expansion adapts proportionally to body bbox (works for both 2K & Chibi!)
      const chestBell = Math.exp(-Math.pow((y - chestCenterY) / chestSpreadY, 2));
      const bx = x + bodyShiftX * tw;
      const by = y + bodyShiftY * tw - chestBell * breathWave * 3.8;
      const dx = (bx - spinePivotX) * (1 + chestBell * breathWave * 0.008 - Math.abs(p.bodySway) * 0.015 * tw);
      const dy = by - spinePivotY;
      const rot = bodyRot * (0.28 + 0.72 * tw);
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      out[idx] = spinePivotX + dx * c - dy * s;
      out[idx + 1] = spinePivotY + dx * s + dy * c;
    };

    transformBodyPoint(headPivotX, headPivotY, this.tmpPair, 0);
    // Translation is a separate degree of freedom from yaw. Limit vertical
    // travel to keep even a short neck seated inside the collar.
    const shiftX = p.headShiftX * faceRxPx * .115;
    const shiftY = p.headShiftY * Math.min(faceRyPx * .055, (hasSeparateNeck ? 6 : 4) * scale);
    // When the neck is painted into the body, keep the chin over its
    // attachment even when the head leans and rolls in the same direction.
    const seat = hasSeparateNeck ? 0 : Math.max(0, shiftX * Math.sin(azRad)) * .8;
    const deformedHeadX = this.tmpPair[0] + shiftX + neckLagYaw * faceRxPx * .03;
    const deformedHeadY = this.tmpPair[1] + shiftY + seat - ay * 2.8 * scale;
    const totalHeadRot = bodyRot * 0.7 + azRad * 0.85;

    const turn = sampleHeadTurn(ax, faceRxPx);
    const calibration = this.headPose.current;
    if (calibration) {
      const pitchT = clamp(softKneeSigned(p.headPitch, 0.58, 0.86) / softKneeSigned(1, 0.58, 0.86), -1, 1);
      calibration.prepareFrame(turn.t, pitchT);
    }
    const headCtx: HeadProjectionCtx = {
      turn,
      calibration: this.options.headPoseCalibrationEnabled ? calibration : null,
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
    };

    // Anatomical cheek-apple lift: stronger when smiling with squinting/happy closed eyes!
    const eyeSquintSmile = (1 - clamp((openL + openR) * 0.5, 0, 1)) * Math.max(0, p.mouthSmile);
    const smileCheekLift = clamp(Math.max(0, p.mouthSmile) * 0.55 + eyeSquintSmile * 0.65, 0, 1.15);

    populateHeadWarp(this.headWarp, ax, ay, p.mouthOpen, smileCheekLift, scale, headCtx.turn);

    // Sample head warp at any canvas point for skull seam glue
    const sampleHeadWarpAt = (px: number, py: number, out: [number, number]): void => {
      const hu = (px - headBbox.x) / Math.max(1, headBbox.width);
      const hv = (py - headBbox.y) / Math.max(1, headBbox.height);
      evalBezier4x4(hu, hv, this.headWarp, out);
    };

    // Unified anatomical eye-socket centers so sclera, stencil mask, iris, lashes & brows never drift apart
    const lidLRt = this.layers.get('eyelid_L') ?? this.layers.get('eye_white_L');
    const lidRRt = this.layers.get('eyelid_R') ?? this.layers.get('eye_white_R');
    const leftSocket = createEyeSocket(
      lidLRt?.center.x ?? headPivotX - faceRxPx * .54, lidLRt?.center.y ?? headCenterY,
      Math.max(24, (lidLRt?.config.bbox.width ?? 116) * .5), -1, headCtx
    );
    const rightSocket = createEyeSocket(
      lidRRt?.center.x ?? headPivotX + faceRxPx * .54, lidRRt?.center.y ?? headCenterY,
      Math.max(24, (lidRRt?.config.bbox.width ?? 116) * .5), 1, headCtx
    );
    // Vestibulo-ocular gaze lead: eyes lead active head turns subtly and settle smoothly on arrival
    const gazeLeadX = this.options.physicsEnabled && this.options.trackingMode === 'manual'
      ? clamp(velYaw * .032, -.14, .14) : 0;
    const effEyeBallX = clamp(p.eyeBallX + gazeLeadX, -1.05, 1.05);

    const splitHair = this.layers.has('hair_front_L') && this.layers.has('hair_front_C') &&
      this.layers.has('hair_front_R');
    const knitCenter = this.layers.get('hair_front_C');
    const knitMotion = splitHair && knitCenter?.maskedTexture && headCtx.calibration?.occlusion?.enabled;
    const limitScleraLift = this.activeSkinId === 'casual_knit' && headCtx.calibration?.config.pitchKeys.length === 3;
    // 6. Deform every layer SoftMesh!
    for (const rt of this.layers.values()) {
      const id = rt.config.id;
      const bbox = rt.config.bbox;
      if (rt.knitPair) {
        const next = knitMotion ? rt.knitPair.shared : rt.knitPair.baseline;
        if (next !== rt.softMesh) {
          next.mesh.visible = rt.softMesh.mesh.visible;
          rt.softMesh.mesh.visible = false;
          rt.softMesh.mesh.mask = null;
          rt.softMesh = next;
        }
      }
      if (this.disabledLayerIds.has(id)) {
        rt.softMesh.mesh.visible = false;
        if (rt.tailSpineRig) rt.tailSpineRig.mesh.visible = false;
        if (rt.maskGraphics) rt.maskGraphics.visible = false;
        continue;
      }

      const follows = splitHair && headCtx.calibration && (id === 'hair_back' ||
        id === 'hair_bow' || id === 'xmas_ribbon' || id === 'ear_L' || id === 'ear_R' || id.startsWith('hair_front_') ||
        ((rt.config.slot === 'accessory' || rt.config.slot === 'overlay') && rt.config.parent === 'head'));
      if (follows) {
        const ear = id === 'ear_L' || id === 'ear_R';
        const isBow = id === 'hair_bow' || id === 'xmas_ribbon';
        const side = ear ? (id === 'ear_L' ? -1 : 1) : isBow && !knitMotion ? 1 : 0;
        // Shared anchor for all three overlapping fringe paintings.
        skullOffset(headCtx, side, ear ? .75 : id === 'hair_back' ? .55 : .85, this.attachment);
      }
      const followX = follows ? this.attachment[0] : 0;
      const followY = follows ? this.attachment[1] : 0;

      // === BODY & 3D TURTLENECK BACK WALL ===
      if (id === 'body' || id === 'collar_back') {
        rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
          transformBodyPoint(rx, ry, out, idx);
        });
      }

      // === NECK: top follows the jaw, lower part stays inside the collar ===
      else if (id === 'neck') {
        const neckBaseX = bbox.x + bbox.width * 0.5;
        const neckBaseY = bbox.y + bbox.height;
        const overlap = bbox.height * (.14 * ax * ax + .13 * Math.max(0, ay) + .10 * Math.abs(azRad));
        rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
          // Add overlap behind the jaw as it lifts or turns. Only the hidden
          // end stretches; the lower edge remains fixed to the torso.
          const topFlex = 1 - smoothstep01(v / .62);
          const subtleRoll = azRad * .14 * topFlex;
          const dx = rx - neckBaseX;
          const dy = ry - neckBaseY;
          const c = Math.cos(subtleRoll);
          const s = Math.sin(subtleRoll);
          const nx = neckBaseX + dx * c - dy * s + (shiftX + neckLagYaw * bbox.width * .14) * topFlex;
          const ny = neckBaseY + dx * s + dy * c + (shiftY - overlap - ay * 1.5 * scale) * topFlex;
          transformBodyPoint(nx, ny, out, idx);
        });
      }

      // === SOFT CURVED CAT TAIL (curvilinear spine-strip rig when present, planar fallback otherwise) ===
      else if (id === 'tail') {
        if (rt.tailSpineRig) {
          rt.tailSpineRig.mesh.visible = true;
          rt.tailSpineRig.update({
            dtSec: dt,
            elapsedSec: this.elapsedSec,
            tailSwing: p.tailSwing,
            tailTipCurl: this.params.tailTipCurl,
            tailMode: this.options.tailMode,
            physicsEnabled: this.options.physicsEnabled,
            scale,
            bodySway: p.bodySway,
            headYaw: ax,
            mouthSmile: p.mouthSmile,
            velSway,
            velYaw,
            velRoll,
            breathWave,
            pivot: rt.config.pivot,
            transformBodyPoint,
          });
        } else {
          const rootX = rt.config.pivot.x;
        const rootY = rt.config.pivot.y;
        const tailSpan = Math.max(260, Math.hypot(bbox.width * 0.85, bbox.height * 0.85));
        rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
          // True radial distance along the tail from its actual root behind the skirt (0 = root, 1 = fluffy white tip)
          const dx0 = rx - rootX;
          const dy0 = ry - rootY;
          const s = clamp(Math.hypot(dx0, dy0) / tailSpan, 0, 1);
          const rootPin = Math.pow(clamp((s - 0.12) / 0.88, 0, 1), 1.25);
          const tipCurve = Math.pow(s, 1.75) * rootPin;

          // Pure 2D planar rotation around tail root (Y-down: negative angle swings tail RIGHT, positive swings LEFT!)
          // Keeps tail length intact so it sweeps cleanly left <-> right instead of foreshortening front/back.
          const planarAng = -tailA.upper * 0.38 * rootPin;
          const c = Math.cos(planarAng);
          const sn = Math.sin(planarAng);
          let x = rootX + dx0 * c - dy0 * sn;
          let y = rootY + dx0 * sn + dy0 * c;

          // Same-sign secondary S-curve whip scaled proportionally to tailSpan (prevents Chibi over-stretch!)
          const whipLag = tailA.lower - tailA.upper * 0.35;
          x += whipLag * (tailSpan * 0.22) * tipCurve;
          y += -Math.abs(whipLag) * (tailSpan * 0.018) * tipCurve;

          transformBodyPoint(x, y, out, idx);
        });
        }
      }

      // === SILKY LONG BACK HAIR (root locked to skull, true gravity drape on head roll + S-curve tips!) ===
      else if (id === 'hair_back') {
        const crownY = bbox.y + bbox.height * 0.1;
        const crownX = bbox.x + bbox.width * 0.5;
        sampleHeadWarpAt(crownX, crownY, this.tmpVec);
        const glueX = this.tmpVec[0];
        const glueY = this.tmpVec[1];
        const useGravityDrape = this.options.physicsEnabled;

        rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
          const rootPin = Math.pow(clamp((v - 0.12) / 0.88, 0, 1), 1.42);
          const midCurve = Math.sin(v * Math.PI * 0.85) * rootPin;
          const tipCurve = Math.pow(v, 1.8) * rootPin;
          const flare = (u - 0.5) * breathWave * 9.5 * scale * tipCurve;

          // Step 1: Length-preserving gravity counter-rotation (`tiltHang`):
          // Scalp (v<=0.14) stays locked to tilted head; hanging curtain drapes vertically toward gravity!
          let x = rx;
          let y = ry;
          if (useGravityDrape) {
            const hangWeight = smoothstep01((v - 0.14) / 0.52);
            const hangRot = -totalHeadRot * 0.82 * hangWeight;
            if (Math.abs(hangRot) > 0.0005) {
              const hx = x - crownX;
              const hy = y - crownY;
              const hc = Math.cos(hangRot);
              const hs = Math.sin(hangRot);
              x = crownX + hx * hc - hy * hs;
              y = crownY + hx * hs + hy * hc;
            }
          }

          // Step 2: Coupled 2-link pendulum silk inertia + arc-length lift + nod vertical elasticity
          x += (backA.upper * 24 * midCurve + backA.lower * 50 * tipCurve) * scale + flare;
          y += (-Math.abs(backA.lower) * 9.5 + hairBounceVal * 13) * scale * tipCurve;

          // Skull seam glue near top crown
          const gw = 1 - smooth5(v / 0.25);
          x += glueX * gw * 0.5;
          y += glueY * gw * 0.4;

          // Smooth depth ramp: crown turns slightly with skull (+0.22), hanging back curtain counter-slides (-0.44)
          const depthT = smoothstep01((v - 0.1) / 0.35);
          const depthX = lerp(0.22, -0.44, depthT);
          const depthY = lerp(0.18, -0.28, depthT);

          projectHeadPoint(x, y, depthX, depthY, 0.05, headCtx, out, idx);
          if (follows) {
            out[idx] += followX;
            out[idx+1] += followY;
          }
        });
      }

      // === 4x4 CUBIC BEZIER FFD FACE BASE ===
      else if (id === 'head_base') {
        if (freeHead) {
          // Pure jaw-cut / Chibi standalone head: turns freely in 3D without pinning the chin!
          rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
            evalBezier4x4(u, v, this.headWarp, this.tmpVec);
            const wx = rx + this.tmpVec[0];
            const wy = ry + this.tmpVec[1];
            projectHeadPoint(wx, wy, 0.36, 0.32, 0.05, headCtx, out, idx, 'head_base', rx, ry);
          });
        } else {
          // Legacy fallback if neck has not been split out
          rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
            const faceV = clamp(v / 0.79, 0, 1);
            evalBezier4x4(u, faceV, this.headWarp, this.tmpVec);
            const neckLock = smooth5((v - 0.79) / 0.09);
            const wx = rx + this.tmpVec[0] * (1 - neckLock);
            const wy = ry + this.tmpVec[1] * (1 - neckLock);
            const headDepth = 0.36 * (1 - neckLock);

            projectHeadPoint(wx, wy, headDepth, 0.32 * (1 - neckLock), 0.05, headCtx, out, idx, 'head_base', rx, ry);
            if (neckLock > 0.001) {
              transformBodyPoint(rx, ry, this.tmpPair, 0);
              out[idx] = lerp(out[idx], this.tmpPair[0], neckLock);
              out[idx + 1] = lerp(out[idx + 1], this.tmpPair[1], neckLock);
            }
          });
        }
      }

      // === SILKY FRONT BANGS + INDEPENDENT SNOW-WHITE DYED SIDE LOCK (with gravity drape on head roll!) ===
      else if (id === 'hair_front') {
        const crownX = bbox.x + bbox.width * 0.5;
        const crownY = bbox.y + bbox.height * 0.1;
        const leftTempleX = bbox.x + bbox.width * 0.2;
        const rightTempleX = bbox.x + bbox.width * 0.8;
        const templeY = bbox.y + bbox.height * 0.22;
        sampleHeadWarpAt(crownX, crownY, this.tmpVec);
        const glueX = this.tmpVec[0];
        const glueY = this.tmpVec[1];
        const useGravityDrape = this.options.physicsEnabled;

        rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
          // Crown locked for v <= 0.16; distinct weights for left long white lock vs center bangs vs right lock
          const leftZone = 1 - smoothstep01((u - 0.24) / 0.16);
          const rightZone = smoothstep01((u - 0.68) / 0.16);
          const centerZone = clamp(1 - leftZone - rightZone, 0, 1);

          // Step 1: Length-preserving gravity drape on head tilt (`tiltHang`)!
          // Long side locks (including the chest-length white streak!) curve smoothly downward under gravity,
          // while center bangs keep only a subtle 24% tip droop so they still frame the forehead cleanly.
          let x = rx;
          let y = ry;
          if (useGravityDrape) {
            const sideHangW = smoothstep01((v - 0.22) / 0.48);
            const bangHangW = smoothstep01((v - 0.28) / 0.42);
            const hangFactor = (leftZone + rightZone) * 0.72 * sideHangW + centerZone * 0.24 * bangHangW;
            const hangRot = -totalHeadRot * hangFactor;
            if (Math.abs(hangRot) > 0.0005) {
              const pivX = leftTempleX * leftZone + rightTempleX * rightZone + crownX * centerZone;
              const pivY = templeY * (leftZone + rightZone) + crownY * centerZone;
              const hx = x - pivX;
              const hy = y - pivY;
              const hc = Math.cos(hangRot);
              const hs = Math.sin(hangRot);
              x = pivX + hx * hc - hy * hs;
              y = pivY + hx * hs + hy * hc;
            }
          }

          // Step 2: Coupled silk inertia
          const longPin = Math.pow(clamp((v - 0.18) / 0.82, 0, 1), 1.42);
          const midWave = Math.sin(v * Math.PI * 0.88) * longPin;
          const tipWave = Math.pow(v, 1.75) * longPin;
          const bangBend = Math.pow(clamp((v - 0.16) / 0.65, 0, 1), 1.65);

          const dxLeft = (sideLA.upper * 18 * midWave + sideLA.lower * 40 * tipWave) * scale;
          const dyLeft = (-Math.abs(sideLA.lower) * 7.2 + hairBounceVal * 11) * scale * tipWave;
          const dxRight = (sideRA.upper * 16 * midWave + sideRA.lower * 32 * tipWave) * scale;
          const dyRight = (-Math.abs(sideRA.lower) * 6.0 + hairBounceVal * 11) * scale * tipWave;
          const dxCenter = bangsVal * 13 * scale * bangBend;
          const dyCenter = (-Math.abs(bangsVal) * 2.2 + hairBounceVal * 8) * scale * bangBend;

          x += dxLeft * leftZone + dxRight * rightZone + dxCenter * centerZone;
          y += dyLeft * leftZone + dyRight * rightZone + dyCenter * centerZone;

          // Skull wrap glue
          const gw = 1 - smooth5(v / 0.24);
          x += glueX * gw * 0.35;
          y += glueY * gw * 0.25;

          // 3D cylindrical forehead-to-temple dome: center bangs sit forward in Z (0.81),
          // while temple side locks wrap back around the cheeks (far lock frames far 3/4 cheek edge;
          // near lock tucks subtly toward the ear to keep the near cheek & eye clear!).
          const uCentered = clamp((u - 0.5) * 2, -1, 1);
          const bangDome = Math.cos(uCentered * (Math.PI * 0.43));
          const sideSign = uCentered * ax;
          const sideFraming = sideSign >= 0 ? sideSign * 0.07 : sideSign * 0.1;
          const dtDepth = smoothstep01((v - 0.12) / 0.35);
          const targetDepthX = 0.33 + 0.48 * bangDome + sideFraming * smoothstep01((v - 0.22) / 0.32);
          const depthX = clamp(lerp(0.4, targetDepthX, dtDepth), 0.24, 0.84);
          const depthY = lerp(0.36, 0.42 + 0.34 * bangDome, dtDepth);

          projectHeadPoint(x, y, depthX, depthY, 0.06, headCtx, out, idx);
        });
      }

      else if (knitMotion && (id === 'hair_front_L' || id === 'hair_front_C' ||
        id === 'hair_front_R' || id === 'hair_bow' || id === 'xmas_ribbon' || id === 'santa_hat')) {
        const left = id === 'hair_front_L';
        const ribbon = id === 'hair_bow' || id === 'xmas_ribbon';
        const isHat = id === 'santa_hat';
        const anchor = left ? rt.config.pivot : knitCenter.config.pivot;
        sampleHeadWarpAt(anchor.x, anchor.y, this.tmpVec);
        const [gx, gy] = this.tmpVec;
        const chain = left ? sideLA : sideRA;
        const crown = knitCenter.softMesh.frame;
        rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
          // Keep the brim on the same warp as the crown, extending the root above it.
          const hairV = isHat ? Math.max(0, (ry - crown.y) / crown.height) : v;
          projectKnitHair(rx, ry, hairV, left, headCtx, gx, gy, followX, followY,
            isHat ? 0 : chain.upper, isHat ? 0 : chain.lower,
            isHat ? 0 : bangsVal, isHat ? 0 : hairBounceVal,
            isHat ? false : this.options.physicsEnabled,
            ribbon ? bowA.upper : 0, ribbon ? bowA.lower : 0, out, idx);
        });
      }

      // === OPTIONAL 3-PIECE SPLIT FRONT HAIR (left lock / center bangs / right lock for v2+ skins) ===
      else if (id === 'hair_front_L' || id === 'hair_front_C' || id === 'hair_front_R') {
        const isCenter = id === 'hair_front_C';
        const isLeft = id === 'hair_front_L';
        const pivX = rt.config.pivot.x;
        const pivY = rt.config.pivot.y;
        sampleHeadWarpAt(pivX, pivY, this.tmpVec);
        const glueX = this.tmpVec[0];
        const glueY = this.tmpVec[1];
        const useGravityDrape = this.options.physicsEnabled;
        const chain = isLeft ? sideLA : sideRA;
        // The knit center sheet also carries the inner right lock. Blend
        // its lower vertices onto the same pendulum as the outer strands.
        const sharedLock = isCenter && !!rt.maskedTexture;
        const knit = !!this.layers.get('hair_front_C')?.maskedTexture;
        const drapeAngle = totalHeadRot * (isLeft ? .78 : .58);
        const drapeX = Math.sin(drapeAngle);
        const drapeY = Math.cos(drapeAngle) - 1;

        rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
          let x = rx;
          let y = ry;
          // Below the bang tips only the right lock remains. Blend by
          // height so rapid lateral swings cannot invert adjacent columns.
          const sideWeight = !isCenter ? 1 : sharedLock
            ? smoothstep01((ry - 450) / 185)
            : 0;
          if (useGravityDrape && knit) {
            const free = drapeLength(ry);
            x += drapeX * free;
            y += drapeY * free;
          } else if (useGravityDrape) {
            const hangW = smoothstep01((v - lerp(0.26, 0.2, sideWeight)) / 0.46);
            const hangRot = -totalHeadRot * lerp(0.26, 0.76, sideWeight) * hangW;
            if (Math.abs(hangRot) > 0.0005) {
              const hx = x - pivX;
              const hy = y - pivY;
              const hc = Math.cos(hangRot);
              const hs = Math.sin(hangRot);
              x = pivX + hx * hc - hy * hs;
              y = pivY + hx * hs + hy * hc;
            }
          }

          if (sideWeight < 1) {
            const bangBend = Math.pow(clamp((v - 0.16) / 0.65, 0, 1), 1.65) * (1 - sideWeight);
            x += bangsVal * 13.5 * scale * bangBend;
            y += (-Math.abs(bangsVal) * 2.4 + hairBounceVal * 8.5) * scale * bangBend;
          }
          if (sideWeight > 0) {
            const release = knit ? smoothstep01((ry - 430) / (isLeft ? 350 : 255)) : 1;
            const longPin = Math.pow(clamp((v - 0.16) / 0.84, 0, 1), 1.4) * sideWeight * release;
            const midWave = Math.sin(v * Math.PI * 0.88) * longPin;
            const tipWave = Math.pow(v, 1.75) * longPin;
            x += (chain.upper * 18 * midWave + chain.lower * (isLeft ? 40 : 34) * tipWave) * scale;
            y += (-Math.abs(chain.lower) * 7.0 + hairBounceVal * 11.5) * scale * tipWave;
          }

          const gw = 1 - smooth5(v / 0.24);
          x += glueX * gw * 0.35;
          y += glueY * gw * 0.25;

          const dtDepth = smoothstep01((v - 0.12) / 0.35);
          const sideSign = (isLeft ? -1 : 1) * ax;
          const targetDepthX = lerp(0.8, 0.52 + sideSign * (sideSign >= 0 ? 0.07 : 0.1), sideWeight);
          const depthX = clamp(lerp(0.42, targetDepthX, dtDepth), 0.28, 0.84);
          const depthY = lerp(0.36, lerp(0.76, 0.6, sideWeight), dtDepth);

          projectHeadPoint(x, y, depthX, depthY, 0.06, headCtx, out, idx);
          if (follows) {
            out[idx] += followX;
            out[idx+1] += followY;
          }
        });
      }

      // === SOFT CURVING CAT EARS (base glued to scalp, upper tips flex & fold for airplane ears!) ===
      else if (id === 'ear_L' || id === 'ear_R') {
        const isL = id === 'ear_L';
        const sign = isL ? -1 : 1; // L folds left (-), R folds right (+)
        const flatten = clamp(p.earFlatten, 0, 1);
        const twitch = isL ? p.earTwitchL : p.earTwitchR;
        const phys = isL ? earLPhys : earRPhys;
        const baseX = rt.config.pivot.x;
        const baseY = rt.config.pivot.y;
        sampleHeadWarpAt(baseX, baseY, this.tmpVec);
        const gx = this.tmpVec[0] * 0.55;
        const gy = this.tmpVec[1] * 0.45;

        rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
          // v=1 is ear base (locked to scalp), v=0 is ear tip (bends freely!)
          const tip = Math.pow(clamp((0.88 - v) / 0.88, 0, 1), 1.48);
          const angle = sign * (flatten * 0.46 - twitch * 0.26) + phys * 0.46;
          // Progressive bend: base rotates 0, tip rotates full angle
          const localAng = angle * (0.15 + 0.85 * tip);
          const dx = rx - baseX;
          const dy = ry - baseY;
          const c = Math.cos(localAng);
          const s = Math.sin(localAng);
          let x = baseX + dx * c - dy * s + gx * (1 - tip * 0.4);
          // Subtle downward droop on airplane ears
          let y = baseY + dx * s + dy * c + flatten * 14 * scale * tip + gy * (1 - tip * 0.4);

          // Far ear compresses and tucks behind skull; near ear stays prominent for 3D depth!
          const isFar = ax * sign > 0;
          const earDepthX = isFar ? lerp(0.32, 0.12, Math.abs(ax)) : lerp(0.32, 0.48, Math.abs(ax));
          const earScaleX = isFar ? 1 - Math.abs(ax) * 0.14 : 1 + Math.abs(ax) * 0.04;
          x = baseX + (x - baseX) * earScaleX;

          projectHeadPoint(x, y, earDepthX, 0.3, 0.1, headCtx, out, idx);
          if (follows) {
            out[idx] += followX;
            out[idx+1] += followY;
          }
        });
      }

      // === VELVET HAIR BOW + GRAVITY-DRAPING FLUTTERING RIBBON TAILS ===
      else if (id === 'hair_bow' || id === 'xmas_ribbon') {
        const knotX = rt.config.pivot.x;
        const knotY = rt.config.pivot.y;
        sampleHeadWarpAt(knotX, knotY, this.tmpVec);
        const gx = this.tmpVec[0] * 0.45;
        const gy = this.tmpVec[1] * 0.35;
        const useGravityDrape = this.options.physicsEnabled;

        rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
          // Upper pearl orb & knot (v <= 0.38) stay planted; lower ribbon tails hang straight down under gravity!
          const rib = Math.pow(clamp((v - 0.38) / 0.62, 0, 1), 1.45);
          const mid = Math.sin(rib * Math.PI * 0.85) * rib;
          let x = rx;
          let y = ry;
          if (useGravityDrape) {
            const ribHangW = smoothstep01((v - 0.38) / 0.36);
            const hangRot = -totalHeadRot * 0.84 * ribHangW;
            if (Math.abs(hangRot) > 0.0005) {
              const hx = x - knotX;
              const hy = y - knotY;
              const hc = Math.cos(hangRot);
              const hs = Math.sin(hangRot);
              x = knotX + hx * hc - hy * hs;
              y = knotY + hx * hs + hy * hc;
            }
          }
          x += (bowA.upper * 15 * mid + bowA.lower * 30 * rib) * scale + gx;
          y += (-Math.abs(bowA.lower) * 5.5 + hairBounceVal * 8) * scale * rib + gy;

          projectHeadPoint(x, y, 0.56, 0.5, 0.08, headCtx, out, idx);
          if (follows) {
            out[idx] += followX;
            out[idx+1] += followY;
          }
        });
      }

      // === NON-SQUASHING ANATOMICAL EYES ===
      else if (id === 'eye_white_L' || id === 'eye_white_R') {
        const isL = id === 'eye_white_L';
        const openVal = isL ? openL : openR;
        const socket = isL ? leftSocket : rightSocket;
        const closeAmt = openVal < 0.14 ? clamp((0.14 - openVal) / 0.08, 0, 1) : 0;
        const visAlpha = clamp(1 - closeAmt * 1.15, 0, 1);

        rt.softMesh.mesh.visible = visAlpha > 0.01;
        rt.softMesh.mesh.alpha = visAlpha;

        // Upper lid sweeps down to 68% lower-lid meeting line (bottom stays anchored!)
        const closeLineY = bbox.y + bbox.height * 0.68;
        const openScale = 0.03 + Math.max(0.01, openVal) * 0.97;
        const smileLift = limitScleraLift
          ? scleraSmileLift(p.mouthSmile, scale, openScale, bbox.height)
          : Math.max(0, p.mouthSmile) * 3.8 * scale;

        rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
          const y = scleraY(ry, u, v, closeLineY, openScale, smileLift);
          projectEyePoint(rx, y, socket, headCtx, out, idx);
        });
      } else if (
        id === 'iris_L' ||
        id === 'iris_R' ||
        (rt.config.slot === 'overlay' &&
          (rt.config.parent === 'eye_L' || rt.config.parent === 'eye_R') &&
          Boolean(rt.config.maskBy))
      ) {
        const isL = id === 'iris_L' || rt.config.parent === 'eye_L';
        const refIris = this.layers.get(isL ? 'iris_L' : 'iris_R') ?? rt;
        const irisBbox = refIris.config.bbox;
        const openVal = isL ? openL : openR;
        const socket = isL ? leftSocket : rightSocket;
        const closeAmt = openVal < 0.14 ? clamp((0.14 - openVal) / 0.08, 0, 1) : 0;
        const visAlpha = clamp(1 - closeAmt * 1.15, 0, 1);

        rt.softMesh.mesh.visible = visAlpha > 0.01;
        rt.softMesh.mesh.alpha = visAlpha;

        // Natural anime gaze travel + subtle liquid eye-jelly bounce — clipped cleanly inside curved almond sclera!
        const gazeMult = tuning.eyeGazeScale ?? 1.0;
        const maxGazeX = Math.min(18 * gazeMult, Math.max(11 * gazeMult, irisBbox.width * 0.19));
        const maxGazeUp = Math.min(12 * gazeMult, Math.max(7 * gazeMult, irisBbox.height * 0.14));
        const maxGazeDown = Math.min(8 * gazeMult, Math.max(5 * gazeMult, irisBbox.height * 0.1));
        const rawGazeX = effEyeBallX * maxGazeX + jellyX * 1.4 * scale;
        const rawGazeY =
          (p.eyeBallY >= 0 ? -p.eyeBallY * maxGazeUp : -p.eyeBallY * maxGazeDown) + jellyY * 1.1 * scale;
        const gazeX = clamp(rawGazeX, -maxGazeX * 1.05, maxGazeX * 1.05);
        const gazeY = clamp(rawGazeY, -maxGazeUp * 1.05, maxGazeDown * 1.05);
        const surpriseShrink = openVal > 1.03 ? 1 - (openVal - 1.03) * 0.18 : 1;
        const cx = refIris.center.x;
        const cy = refIris.center.y;

        // Roll the iris over the globe. Its disc contracts at the edge of a
        // glance but stays rounder than the surrounding far eyelids.
        const globeRadius = Math.max(2 * maxGazeX, socket.halfWidth * .8);
        const gazeAngle = gazeX / globeRadius;
        const irisX = cx + globeRadius * Math.sin(gazeAngle);
        const irisScale = surpriseShrink * Math.cos(gazeAngle) / Math.sqrt(socket.width);
        rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
          const x = irisX + (rx - cx) * irisScale;
          const y = cy + (ry - cy) * surpriseShrink + gazeY;
          projectEyePoint(x, y, socket, headCtx, out, idx);
        });

        // Redraw curved almond Graphics stencil mask synced 1:1 with deformed eye_white_L/R!
        if (rt.maskGraphics && rt.maskContour && rt.maskScratch && rt.config.maskBy) {
          const sclera = this.layers.get(rt.config.maskBy);
          if (sclera) {
            const sbb = sclera.config.bbox;
            const closeLineY = sbb.y + sbb.height * 0.68;
            const openScale = 0.03 + Math.max(0.01, openVal) * 0.97;
            const smileLift = limitScleraLift
              ? scleraSmileLift(p.mouthSmile, scale, openScale, sbb.height)
              : Math.max(0, p.mouthSmile) * 3.8 * scale;
            const pts = rt.maskScratch;
            const contour = rt.maskContour;
            for (let i = 0; i < contour.length; i++) {
              const cp = contour[i];
              const my = scleraY(cp.y, cp.u, cp.v, closeLineY, openScale, smileLift);
              projectEyePoint(cp.x, my, socket, headCtx, this.tmpPair, 0);
              pts[i * 2] = this.tmpPair[0];
              pts[i * 2 + 1] = this.tmpPair[1];
            }
            rt.maskGraphics.clear().poly(pts, true).fill(0xffffff);
            rt.maskGraphics.visible = sclera.softMesh.mesh.visible;
          }
        }
      } else if (id === 'eyelid_L' || id === 'eyelid_R') {
        const isL = id === 'eyelid_L';
        const openVal = isL ? openL : openR;
        const socket = isL ? leftSocket : rightSocket;
        const closeAmt = openVal < 0.14 ? clamp((0.14 - openVal) / 0.08, 0, 1) : 0;
        // Zero-grey handoff: keep open lashes solid until closed lashes reach full opacity!
        const openKeep = clamp(1 - Math.max(0, (closeAmt - 0.45) / 0.55), 0, 1);

        rt.softMesh.mesh.visible = openKeep > 0.01;
        rt.softMesh.mesh.alpha = openKeep;

        const eyeWhite = this.layers.get(isL ? 'eye_white_L' : 'eye_white_R');
        const eyeH = eyeWhite?.config.bbox.height ?? 65;

        rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
          const y = eyelidY(ry, u, v, openVal, p.mouthSmile, scale, eyeH, rt.softMesh.frame.height);

          projectEyePoint(rx, y, socket, headCtx, out, idx);
        });
      } else if (id === 'eyelid_closed_L' || id === 'eyelid_closed_R') {
        const isL = id === 'eyelid_closed_L';
        const openVal = isL ? openL : openR;
        const socket = isL ? leftSocket : rightSocket;
        const hasHappyLayer = this.layers.has(isL ? 'eyelid_happy_L' : 'eyelid_happy_R');
        const happyBlend = hasHappyLayer ? smoothstep01((p.mouthSmile - 0.35) / 0.35) : 0;

        const closeAmt = openVal < 0.14 ? clamp((0.14 - openVal) / 0.07, 0, 1) : 0;
        const alpha = closeAmt * (1 - happyBlend);
        rt.softMesh.mesh.visible = alpha > 0.01;
        rt.softMesh.mesh.alpha = alpha;

        if (alpha > 0.01) {
          // When smiling without dedicated happy layer, gently arch the closed lash upward into a cute smile curve!
          const smileArch = !hasHappyLayer ? Math.max(0, p.mouthSmile) : 0;
          rt.softMesh.updateVertices((rx, ry, u, _v, out, idx) => {
            const arch = evalBezier1D(u, 0.15, 1.08, 1.08, 0.15);
            const y = ry - smileArch * 10.5 * scale * arch;
            projectEyePoint(rx, y, socket, headCtx, out, idx);
          });
        }
      } else if (id === 'eyelid_happy_L' || id === 'eyelid_happy_R') {
        const isL = id === 'eyelid_happy_L';
        const openVal = isL ? openL : openR;
        const socket = isL ? leftSocket : rightSocket;
        const closeAmt = openVal < 0.14 ? clamp((0.14 - openVal) / 0.07, 0, 1) : 0;
        const happyBlend = smoothstep01((p.mouthSmile - 0.35) / 0.35);
        const alpha = closeAmt * happyBlend;
        rt.softMesh.mesh.visible = alpha > 0.01;
        rt.softMesh.mesh.alpha = alpha;

        if (alpha > 0.01) {
          // Seat happy crescent lashes cleanly inside the eye socket (per-skin tunable)
          const happySeatDropY = tuning.happyEyelidDropY ?? 16;
          const happyCompactX = 0.94;
          rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
            const preX = socket.centerX + (rx - socket.centerX) * happyCompactX;
            projectEyePoint(preX, ry + happySeatDropY, socket, headCtx, out, idx);
          });
        }
      }

      // === EXPRESSIVE EYEBROWS (curved arch bending + cylindrical foreshortening synced with eye socket) ===
      else if (id === 'brow_L' || id === 'brow_R') {
        const browId = id;
        const isL = id === 'brow_L';
        const socket = isL ? leftSocket : rightSocket;
        const lift = -(p.browY + browDip) * 14;
        // Inner end (near nose: u=1 for L, u=0 for R) tilts down on tsundere (+), up on worried (-)
        const form = p.browForm;

        rt.softMesh.updateVertices((rx, ry, u, _v, out, idx) => {
          const innerT = isL ? u : 1 - u; // 0 = outer tip, 1 = inner near nose
          const formOffset = form * (innerT - 0.42) * 15;
          const archOffset = Math.max(0, p.browY) * evalBezier1D(u, 0, 1, 1, 0) * -4;
          const y = ry + lift + formOffset + archOffset;
          projectEyePoint(rx, y, socket, headCtx, out, idx, browId);
        });
      }

      // === UNIFIED-ANCHOR 2D SPEAKING MOUTH BLENDING (4-STATE LEGACY & 7-STATE EXPANDED) ===
      else if (
        id === 'mouth_closed' ||
        id === 'mouth_smile' ||
        id === 'mouth_tiny_u' ||
        id === 'mouth_small_o' ||
        id === 'mouth_half_e' ||
        id === 'mouth_mid_a' ||
        id === 'mouth_open_fang'
      ) {
        const mouthBlend = computeMouthBlend(
          p.mouthOpen,
          p.mouthSmile,
          p.mouthFang,
          {
            hasSmile: this.layers.has('mouth_smile'),
            hasTinyU: this.layers.has('mouth_tiny_u'),
            hasSmallO: this.layers.has('mouth_small_o'),
            hasHalfE: this.layers.has('mouth_half_e'),
            hasMidA: this.layers.has('mouth_mid_a'),
            hasOpenFang: this.layers.has('mouth_open_fang'),
          },
          tuning
        );
        const state = mouthBlend[id as MouthLayerId];
        const alpha = state.alpha;
        rt.softMesh.mesh.visible = alpha > 0.01;
        rt.softMesh.mesh.alpha = alpha;

        if (alpha > 0.01) {
          const closedMouth = this.layers.get('mouth_closed');
          const closedMb = closedMouth?.mouthBounds;
          const rtMb = rt.mouthBounds;
          const anchorX = closedMb?.centerX ?? closedMouth?.center.x ?? rt.center.x;
          const closedAnchorY = closedMb?.centerY ?? closedMouth?.center.y ?? rt.center.y;
          const anchorY = closedAnchorY + state.anchorOffsetY;
          const srcCenterX = rtMb?.centerX ?? rt.center.x;
          const srcTopY = rtMb?.topY ?? bbox.y;
          const srcHeight = rtMb ? Math.max(1, rtMb.bottomY - rtMb.topY) : bbox.height;
          const srcAnchorY = srcTopY + srcHeight * state.srcAnchorFracY;

          if (id === 'mouth_closed') {
            rt.softMesh.updateVertices((rx, ry, u, _v, out, idx) => {
              const x = anchorX + (rx - srcCenterX) * state.sx;
              // Gentle cubic Bezier corner bend so neutral lip curves softly into smile or pout
              const cornerLift =
                p.mouthSmile * 5.2 * scale * evalBezier1D(u, 1.0, -0.22, -0.22, 1.0);
              const y = ry - cornerLift;
              projectHeadPoint(x, y, 0.76, 0.7, 0.06, headCtx, out, idx, 'mouth', x, closedAnchorY);
            });
          } else {
            const smileCornerLift =
              id === 'mouth_open_fang' || id === 'mouth_mid_a' || id === 'mouth_half_e'
                ? p.mouthSmile * 1.8 * scale
                : 0;
            rt.softMesh.updateVertices((rx, ry, u, v, out, idx) => {
              const x = anchorX + (rx - srcCenterX) * state.sx;
              let y = anchorY + (ry - srcAnchorY) * state.sy;
              if (smileCornerLift !== 0) {
                y -= smileCornerLift * evalBezier1D(u, 1.0, -0.1, -0.1, 1.0) * (1 - v * 0.65);
              }
              projectHeadPoint(x, y, 0.76, 0.7, 0.06, headCtx, out, idx, 'mouth', x, closedAnchorY);
            });
          }
        }
      }

      // === PARENT-AWARE EXTENSIBLE ACCESSORY / OVERLAY / OUTFIT LAYER ===
      else {
        const parent = rt.config.parent;
        if (parent === 'root') {
          rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
            out[idx] = rx;
            out[idx + 1] = ry;
          });
        } else if (parent === 'body') {
          const hasSway = Boolean(rt.config.physics);
          rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
            let x = rx;
            let y = ry;
            if (hasSway && this.options.physicsEnabled) {
              const swing = Math.pow(clamp(v, 0, 1), 1.45);
              x += (backA.upper * 8 + backA.lower * 14) * swing * scale;
              y += (-Math.abs(backA.lower) * 2.5 + hairBounceVal * 4.5) * swing * scale;
            }
            transformBodyPoint(x, y, out, idx);
          });
        } else if (parent === 'ear_L' || parent === 'ear_R') {
          const isL = parent === 'ear_L';
          const sign = isL ? -1 : 1;
          const earRt = this.layers.get(parent);
          const baseX = earRt?.config.pivot.x ?? rt.config.pivot.x;
          const baseY = earRt?.config.pivot.y ?? rt.config.pivot.y;
          const earBbox = earRt?.config.bbox ?? bbox;
          const flatten = clamp(p.earFlatten, 0, 1);
          const twitch = isL ? p.earTwitchL : p.earTwitchR;
          const phys = isL ? earLPhys : earRPhys;
          const isFar = ax * sign > 0;
          const earDepthX = isFar ? lerp(0.32, 0.12, Math.abs(ax)) : lerp(0.32, 0.48, Math.abs(ax));
          const earScaleX = isFar ? 1 - Math.abs(ax) * 0.14 : 1 + Math.abs(ax) * 0.04;
          sampleHeadWarpAt(baseX, baseY, this.tmpVec);
          const gx = this.tmpVec[0] * 0.55;
          const gy = this.tmpVec[1] * 0.45;
          rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
            const ev = clamp((ry - earBbox.y) / Math.max(1, earBbox.height), 0, 1);
            const tip = Math.pow(clamp((0.88 - ev) / 0.88, 0, 1), 1.48);
            const angle = sign * (flatten * 0.46 - twitch * 0.26) + phys * 0.46;
            const localAng = angle * (0.15 + 0.85 * tip);
            const dx = rx - baseX;
            const dy = ry - baseY;
            const c = Math.cos(localAng);
            const s = Math.sin(localAng);
            let x = baseX + dx * c - dy * s + gx * (1 - tip * 0.4);
            const y = baseY + dx * s + dy * c + flatten * 14 * scale * tip + gy * (1 - tip * 0.4);
            x = baseX + (x - baseX) * earScaleX;
            projectHeadPoint(x, y, earDepthX, 0.3, 0.1, headCtx, out, idx);
          });
        } else if (parent === 'eye_L' || parent === 'eye_R') {
          const socket = parent === 'eye_L' ? leftSocket : rightSocket;
          rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
            projectEyePoint(rx, ry, socket, headCtx, out, idx);
          });
        } else if (parent === 'mouth') {
          rt.softMesh.updateVertices((rx, ry, _u, _v, out, idx) => {
            projectHeadPoint(rx, ry, .76, .7, .06, headCtx, out, idx);
          });
        } else {
          // Head accessories & expression overlays (glasses, ribbons, pendants, sweat drop, etc.)
          const depthX = clamp(0.68 + ((rt.config.parallax?.x ?? 0) / 100), 0.2, 0.92);
          const depthY = clamp(0.64 + ((rt.config.parallax?.y ?? 0) / 100), 0.2, 0.88);
          const hasSway = Boolean(rt.config.physics);
          const pivX = rt.config.pivot.x;
          const pivY = rt.config.pivot.y;
          rt.softMesh.updateVertices((rx, ry, _u, v, out, idx) => {
            let x = rx;
            let y = ry;
            if (hasSway && this.options.physicsEnabled) {
              const hangW = smoothstep01((v - 0.25) / 0.45);
              const hangRot = -totalHeadRot * 0.72 * hangW;
              if (Math.abs(hangRot) > 0.0005) {
                const hx = x - pivX;
                const hy = y - pivY;
                const hc = Math.cos(hangRot);
                const hs = Math.sin(hangRot);
                x = pivX + hx * hc - hy * hs;
                y = pivY + hx * hs + hy * hc;
              }
              const swing = Math.pow(clamp(v, 0, 1), 1.5);
              x += bowA.lower * 20 * swing * scale;
              y += (-Math.abs(bowA.lower) * 3.5 + hairBounceVal * 6) * swing * scale;
            }
            projectHeadPoint(x, y, depthX, depthY, 0.08, headCtx, out, idx);
            out[idx] += followX;
            out[idx + 1] += followY;
          });
        }
      }

      // Sync pivot debug handle position
      const dbg = this.debugHandles.get(id);
      if (dbg && this.options.showPivotDebugger) {
        dbg.position.set(rt.config.pivot.x, rt.config.pivot.y);
      }
    }

    this.updateFringe(headCtx);

    // 7. Position subtle cheek blush on head projection (rises naturally with smiling cheeks!)
    this.updateCheekBlush(headCtx, p, openL, openR);
  }

  private initFringe(source?: Texture) {
    const head = this.layers.get('head_base');
    const l = this.layers.get('hair_front_L'), r = this.layers.get('hair_front_R');
    if (!head || !l || !r || !this.layers.has('hair_front_C')) return;
    const mesh = head.softMesh, f = mesh.frame;
    const image = (head.maskedTexture ?? source)?.source.resource as CanvasImageSource | undefined;
    if (!image) return;
    const canvas = document.createElement('canvas');
    canvas.width = f.width;
    canvas.height = f.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (head.maskedTexture) ctx.drawImage(image, 0, 0);
    else ctx.drawImage(image, -f.x, -f.y);
    const pixels = ctx.getImageData(0, 0, f.width, f.height).data;
    const alpha = (x: number, y: number) => pixels[(y*f.width+x)*4+3];
    const left = traceCheek(f, mesh.verticesX, mesh.verticesY, -1, alpha);
    const right = traceCheek(f, mesh.verticesX, mesh.verticesY, 1, alpha);
    if (!left || !right) return;
    head.cheeks = [left, right];
    for (const rt of [l,r]) {
      const g = new Graphics();
      g.visible = false;
      rt.fringeMask = g;
      this.layerContainer.addChild(g);
    }
  }

  private resetFringe() {
    this.fringe.update(0);
    for (const rt of this.layers.values()) {
      if (!rt.fringeMask) continue;
      rt.softMesh.mesh.mask = null;
      rt.fringeMask.visible = false;
      rt.fringeMask.clear();
    }
  }

  private updateFringe(ctx: HeadProjectionCtx) {
    const head = this.layers.get('head_base');
    if (!head?.cheeks || !this.rig) return;
    const cfg = ctx.calibration?.occlusion;
    this.fringe.update(ctx.turn.t, head.softMesh.mesh.visible ? cfg : null);
    const xy = head.softMesh.mesh.geometry.getBuffer('aPosition').data as Float32Array;
    for (let i=0; i<2; i++) {
      const rt = this.layers.get(i ? 'hair_front_R' : 'hair_front_L');
      const g = rt?.fringeMask;
      if (!rt || !g) continue;
      const side = i ? 1 : -1;
      if (side !== this.fringe.side || !rt.softMesh.mesh.visible) {
        if (g.visible) {
          rt.softMesh.mesh.mask = null;
          g.visible = false;
          g.clear();
        }
        continue;
      }
      const polygon = fringePolygon(head.cheeks[i], xy, side, this.fringe.strength,
        ctx.totalHeadRot, this.rig.canvas.width, cfg?.contourInsetPx ?? 2);
      g.clear().poly(polygon, true).fill(0xffffff);
      if (!g.visible) {
        g.visible = true;
        rt.softMesh.mesh.mask = g;
      }
    }
  }

  private updateCheekBlush(headCtx: HeadProjectionCtx, p: AvatarParams, openL: number, openR: number): void {
    const eyeL = this.layers.get('eye_white_L');
    const eyeR = this.layers.get('eye_white_R');
    if (!this.blushL || !this.blushR || !eyeL || !eyeR) return;

    const tuning = this.getActiveSkinTuning();
    const blushOffY = tuning.blushOffsetY ?? 42;
    const blushMul = tuning.blushScale ?? 1.0;

    const place = (sprite: Sprite, anchor: Vec2, xNudge: number, eyeOpen: number) => {
      // When smiling (especially squinting/happy closed eyes), apples of cheeks & blush rise right under the eye arc!
      const smile = Math.max(0, p.mouthSmile);
      const squint = (1 - clamp(eyeOpen, 0, 1)) * smile;
      const liftY = (smile * 11 + squint * 14) * blushMul;
      projectHeadPoint(anchor.x + xNudge * blushMul, anchor.y + blushOffY - liftY, 0.72, 0.68, 0.08, headCtx, this.tmpPair, 0);
      sprite.position.set(this.tmpPair[0], this.tmpPair[1]);
      sprite.rotation = headCtx.totalHeadRot;
      // Softly broaden the rosy flush slightly on happy smile so there's no hollow gap under the eye
      sprite.scale.set((0.78 + squint * 0.14) * blushMul, (0.44 + squint * 0.08) * blushMul);
      sprite.alpha = clamp(p.blush * 0.58 + squint * 0.12, 0, 0.66);
      sprite.visible = sprite.alpha > 0.01;
    };

    place(this.blushL, eyeL.center, -8, openL);
    place(this.blushR, eyeR.center, 8, openR);
  }

  private updateCameraTransform(dtSec: number): void {
    if (!this.app || !this.rig) return;
    const vw = this.app.screen.width;
    const vh = this.app.screen.height;
    const cw = this.rig.canvas.width;
    const ch = this.rig.canvas.height;

    const ease = 1 - Math.exp(-dtSec * 10);
    this.smoothZoom = lerp(this.smoothZoom, this.options.cameraZoom, ease);
    this.smoothOffsetY = lerp(this.smoothOffsetY, this.options.cameraOffsetY, ease);

    const fitScale = Math.min((vw * 0.92) / cw, (vh * 0.94) / ch);
    const scale = fitScale * this.smoothZoom;

    this.rootContainer.scale.set(scale);
    this.rootContainer.position.set(
      vw * 0.5 - cw * 0.5 * scale + this.panX,
      vh * 0.5 - ch * 0.5 * scale + this.smoothOffsetY * 1.45 * scale + this.panY
    );
  }

  private applyBackgroundClass(): void {
    this.hostEl.dataset.bgMode = this.options.backgroundMode;
  }

  private notify(): void {
    const paramsCopy = { ...this.params };
    const optionsCopy = { ...this.options };
    for (const listener of this.subscribers) {
      listener(paramsCopy, optionsCopy);
    }
  }

  // ===== AvatarStageController Implementation =====

  public getParams(): AvatarParams {
    return { ...this.params };
  }

  public setParams(partial: Partial<AvatarParams>): void {
    Object.assign(this.params, partial);
    this.notify();
  }

  public resetParams(): void {
    cancelAnimationFrame(this.presetAnimFrame);
    this.presetAnimFrame = 0;
    this.params = { ...DEFAULT_AVATAR_PARAMS };
    const skin = this.getActiveSkinEntry();
    if (skin?.overlays) {
      for (const ov of skin.overlays) {
        this.overlayVisibility.set(ov.id, ov.defaultVisible ?? false);
      }
      this.rebuildDisabledLayerSet();
    }
    this.baseTailModeBeforePreset = null;
    if (this.options.tailMode !== 'idle') {
      this.options = { ...this.options, tailMode: 'idle' };
    }
    this.panX = 0;
    this.panY = 0;
    this.hairBackChain.reset();
    this.hairSideLeftChain.reset();
    this.hairSideRightChain.reset();
    this.tailChain.reset();
    this.bowRibbonChain.reset();
    this.bangsSpring.reset();
    this.hairBounceSpring.reset();
    this.earLSpring.reset();
    this.earRSpring.reset();
    this.eyeJellyX.reset();
    this.eyeJellyY.reset();
    this.headMotion.reset();
    this.pointerFollow.reset();
    this.tailHappyPhase = 0;
    this.smoothVelYaw = 0;
    this.smoothVelPitch = 0;
    this.smoothVelRoll = 0;
    this.smoothVelSway = 0;
    this.prevVelYaw = 0;
    this.layers.get('tail')?.tailSpineRig?.reset(DEFAULT_AVATAR_PARAMS.tailTipCurl);
    this.notify();
  }

  public getOptions(): StageOptions {
    return { ...this.options };
  }

  public setOptions(partial: Partial<StageOptions>): void {
    if (partial.headPoseCalibrationEnabled === false) this.resetFringe();
    if (partial.tailMode !== undefined) this.baseTailModeBeforePreset = null;
    const prevBg = this.options.backgroundMode;
    const prevMode = this.options.trackingMode;
    Object.assign(this.options, partial);
    if (this.options.backgroundMode !== prevBg) {
      this.applyBackgroundClass();
    }
    if (prevMode !== 'mouse' && this.options.trackingMode === 'mouse') {
      this.pointerFollow.reset();
    }
    if (prevMode !== 'manual' && this.options.trackingMode === 'manual') {
      // Leaving mouse/webcam tracking smoothly returns tracked parameters to neutral
      if (prevMode === 'webcam') {
        Object.assign(this.params, DEFAULT_AVATAR_PARAMS);
      } else {
        this.params.headYaw = DEFAULT_AVATAR_PARAMS.headYaw;
        this.params.headPitch = DEFAULT_AVATAR_PARAMS.headPitch;
        this.params.headRoll = DEFAULT_AVATAR_PARAMS.headRoll;
        this.params.bodySway = DEFAULT_AVATAR_PARAMS.bodySway;
        this.params.eyeBallX = DEFAULT_AVATAR_PARAMS.eyeBallX;
        this.params.eyeBallY = DEFAULT_AVATAR_PARAMS.eyeBallY;
      }
    }
    if (partial.cameraZoom !== undefined && partial.cameraOffsetY !== undefined) {
      this.panX = 0;
      this.panY = 0;
    }
    this.debugOverlay.visible = this.options.showPivotDebugger;
    this.notify();
  }

  public getRigConfig(): RigConfig | null {
    return this.rig ? structuredClone(this.rig) : null;
  }

  public updateLayerPivot(layerId: string, pivot: Vec2): void {
    const runtime = this.layers.get(layerId);
    if (!runtime) return;
    runtime.config.pivot = { x: Math.round(pivot.x * 10) / 10, y: Math.round(pivot.y * 10) / 10 };
    if (this.rig) {
      const target = this.rig.layers.find((l) => l.id === layerId);
      if (target) target.pivot = { ...runtime.config.pivot };
    }
    const dbg = this.debugHandles.get(layerId);
    if (dbg) dbg.position.set(runtime.config.pivot.x, runtime.config.pivot.y);
    this.notify();
  }

  public exportRigConfigJson(): string {
    return JSON.stringify(this.rig ?? {}, null, 2);
  }

  public getManifest(): AvatarManifest | null {
    return this.manifest ? structuredClone(this.manifest) : null;
  }

  public getWardrobeState(): WardrobeState {
    return {
      skinId: this.activeSkinId,
      outfitId: this.activeOutfitId,
      accessories: Object.fromEntries(this.accessoryVisibility.entries()),
      overlays: Object.fromEntries(this.overlayVisibility.entries()),
    };
  }

  public getCameraPresets(): CameraPreset[] {
    const skin = this.getActiveSkinEntry();
    return skin?.cameraPresets && skin.cameraPresets.length > 0
      ? skin.cameraPresets.map((c) => ({ ...c }))
      : DEFAULT_CAMERA_PRESETS.map((c) => ({ ...c }));
  }

  public getExpressionPresets(): ExpressionPreset[] {
    const skin = this.getActiveSkinEntry();
    const extras = skin?.extraExpressions ?? [];
    return [...DEFAULT_EXPRESSION_PRESETS, ...extras].map((p) => ({
      ...p,
      params: { ...p.params },
      overlays: p.overlays ? [...p.overlays] : undefined,
    }));
  }

  public async setSkin(skinId: string): Promise<void> {
    if (!this.manifest) return;
    await this.loadSkinInternal(skinId, undefined, true);
  }

  public async setOutfit(outfitId: string): Promise<void> {
    if (!this.manifest) return;
    await this.loadSkinInternal(this.activeSkinId, outfitId, false);
  }

  public setAccessoryVisible(accessoryId: string, visible: boolean): void {
    this.accessoryVisibility.set(accessoryId, visible);
    this.rebuildDisabledLayerSet();
    this.notify();
  }

  public setOverlayVisible(overlayId: string, visible: boolean): void {
    this.overlayVisibility.set(overlayId, visible);
    this.rebuildDisabledLayerSet();
    this.notify();
  }

  public applyExpressionPreset(presetId: string): void {
    const preset = this.getExpressionPresets().find((p) => p.id === presetId);
    if (!preset) return;
    cancelAnimationFrame(this.presetAnimFrame);
    this.presetAnimFrame = 0;

    if (this.options.trackingMode !== 'manual') {
      this.setOptions({ trackingMode: 'manual' });
    }

    // Sync expression overlays (presets without overlays clear active expression overlays cleanly)
    const targetSet = new Set(preset.overlays ?? []);
    if (this.overlayVisibility.size > 0) {
      for (const key of this.overlayVisibility.keys()) {
        this.overlayVisibility.set(key, targetSet.has(key));
      }
      this.rebuildDisabledLayerSet();
    }
    if (preset.tailMode) {
      if (preset.id === 'cool_default') {
        this.baseTailModeBeforePreset = null;
      } else if (this.baseTailModeBeforePreset === null) {
        this.baseTailModeBeforePreset = this.options.tailMode;
      }
      if (this.options.tailMode !== preset.tailMode) {
        this.options = { ...this.options, tailMode: preset.tailMode };
      }
    } else if (this.baseTailModeBeforePreset !== null) {
      const restored = this.baseTailModeBeforePreset;
      this.baseTailModeBeforePreset = null;
      if (this.options.tailMode !== restored) {
        this.options = { ...this.options, tailMode: restored };
      }
    }

    const from = { ...this.params };
    const target: AvatarParams = { ...DEFAULT_AVATAR_PARAMS, ...preset.params };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.setParams(target);
      return;
    }

    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 180));
      if (t >= 1) {
        this.presetAnimFrame = 0;
        this.setParams(target);
        return;
      }
      const ease = t * t * (3 - 2 * t);
      const next: Partial<AvatarParams> = {};
      for (const k of Object.keys(DEFAULT_AVATAR_PARAMS) as (keyof AvatarParams)[]) {
        next[k] = from[k] + (target[k] - from[k]) * ease;
      }
      this.setParams(next);
      this.presetAnimFrame = requestAnimationFrame(step);
    };
    this.presetAnimFrame = requestAnimationFrame(step);
  }

  public flipTailTip(): void {
    const next = this.params.tailTipCurl >= 0.5 ? 0 : 1;
    this.setParams({ tailTipCurl: next });
  }

  public triggerTailFlick(): void {
    const tailRt = this.layers.get('tail');
    if (tailRt?.tailSpineRig) {
      tailRt.tailSpineRig.triggerFlick();
    } else {
      this.tailChain.omega1 += 3.2;
      this.tailChain.omega2 -= 4.6;
    }
  }

  public subscribe(listener: Subscriber): () => void {
    this.subscribers.add(listener);
    listener({ ...this.params }, { ...this.options });
    return () => {
      this.subscribers.delete(listener);
    };
  }

  public destroy(): void {
    this.resetFringe();
    this.headPose.begin();
    cancelAnimationFrame(this.presetAnimFrame);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    document.removeEventListener('pointerleave', this.onDocumentPointerLeave);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    for (const rt of this.layers.values()) {
      rt.tailSpineRig?.destroy();
      (rt.knitPair?.shared ?? rt.softMesh).destroy();
      rt.knitPair?.baseline.destroy();
      rt.knitPair?.baselineMask?.destroy(true);
      rt.maskedTexture?.destroy(true);
      rt.maskGraphics?.destroy();
      rt.fringeMask?.destroy();
    }
    if (this.app) {
      this.app.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
      this.app.canvas.removeEventListener('wheel', this.onWheel);
      this.app.destroy(true, { children: true, texture: true });
      this.app = null;
    }
    this.subscribers.clear();
  }
}
