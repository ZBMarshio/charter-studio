import './styles/app.css';
import './shared/desktopTypes';
import { AvatarStage } from './engine/AvatarStage';
import { mountStageContextMenu } from './stageContextMenu';
import {
  DEFAULT_AVATAR_PARAMS,
  DEFAULT_EXPRESSION_PRESETS,
  type AvatarParams,
  type AvatarStageController,
  type StageBackgroundMode,
  type TailMotionMode,
  type TrackingMode,
} from './shared/types';
import {
  DEFAULT_WEBCAM_SETTINGS,
  type ExternalTrackingModule,
  type WebcamTracker,
  type WebcamTrackerTelemetry,
} from './shared/trackingTypes';

const PREFS_STORAGE_KEY = 'charter-studio:prefs:v1';
const LEGACY_PREFS_STORAGE_KEY = 'charter-live2d:prefs:v1';

interface SavedPrefs {
  uiHidden?: boolean;
  hudHidden?: boolean;
  backgroundMode?: StageBackgroundMode;
  tailMode?: TailMotionMode;
  cameraZoom?: number;
  cameraOffsetY?: number;
  skinId?: string;
  outfitId?: string | null;
  accessoriesBySkin?: Record<string, Record<string, boolean>>;
  mirrored?: boolean;
  privacyMode?: boolean;
}

function loadSavedPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY) ?? localStorage.getItem(LEGACY_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedPrefs;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePrefsPatch(patch: Partial<SavedPrefs>): void {
  try {
    const next = { ...loadSavedPrefs(), ...patch };
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

interface WebcamHudHandle {
  calibrate: () => void;
  setStealth: (hidden: boolean) => void;
  isStealth: () => boolean;
}

interface ExternalUIModule {
  mountStudioUI?: (container: HTMLElement, controller: AvatarStageController) => { destroy(): void };
}

/**
 * Automatically discovers Codex's web/src/ui/index.ts and web/src/tracking/index.ts
 * with zero merge conflicts and graceful fallback before each task completes.
 */
const uiModules = import.meta.glob<ExternalUIModule>('./ui/index.ts', { eager: true });
const trackingModules = import.meta.glob<ExternalTrackingModule>('./tracking/index.ts', { eager: true });

function mountStarterDock(container: HTMLElement, controller: AvatarStageController): void {
  const panel = document.createElement('aside');
  panel.className = 'starter-panel';
  panel.innerHTML = `
    <div class="starter-header">
      <span class="starter-title">CHARTER · STAGE</span>
      <span class="starter-pill">引擎预览模式</span>
    </div>
    <div class="starter-card">
      <div class="starter-card-title">驱动与视角</div>
      <div class="starter-btn-grid" data-group="modes">
        <button class="starter-btn" data-mode="manual">手动滑块</button>
        <button class="starter-btn" data-mode="mouse">鼠标跟随</button>
        <button class="starter-btn" data-zoom="0.95" data-off="0">全身构图</button>
        <button class="starter-btn" data-zoom="2.25" data-off="640">脸部特写</button>
      </div>
    </div>
    <div class="starter-card">
      <div class="starter-card-title">快捷表情预览</div>
      <div class="starter-btn-grid" data-group="presets"></div>
    </div>
    <div class="starter-card">
      <div class="starter-card-title">核心参数试玩</div>
      <div data-group="sliders"></div>
    </div>
    <div class="starter-card" style="font-size:11px;color:#5c6784;line-height:1.55;">
      当前为引擎内置轻量调试栏。Codex 完成 <code>web/src/ui/</code> 任务包 #2 后将自动无缝切换为完整「星穹瓷白画室」控制台。
    </div>
  `;
  container.appendChild(panel);

  const presetsHost = panel.querySelector('[data-group="presets"]')!;
  for (const preset of DEFAULT_EXPRESSION_PRESETS) {
    const btn = document.createElement('button');
    btn.className = 'starter-btn';
    btn.textContent = `${preset.hotkey}. ${preset.name}`;
    btn.onclick = () => {
      controller.setOptions({ trackingMode: 'manual' });
      controller.setParams({ ...DEFAULT_AVATAR_PARAMS, ...preset.params });
    };
    presetsHost.appendChild(btn);
  }

  const quickSliders: Array<{ key: keyof AvatarParams; label: string; min: number; max: number }> = [
    { key: 'headYaw', label: '转头左右 (Yaw)', min: -1, max: 1 },
    { key: 'headPitch', label: '抬头低头 (Pitch)', min: -1, max: 1 },
    { key: 'headRoll', label: '歪头角度 (Roll)', min: -1, max: 1 },
    { key: 'eyeOpenL', label: '左眼开合 (暖金)', min: 0, max: 1.15 },
    { key: 'eyeOpenR', label: '右眼开合 (冰蓝)', min: 0, max: 1.15 },
    { key: 'mouthOpen', label: '张嘴露小虎牙', min: 0, max: 1 },
    { key: 'blush', label: '害羞腮红', min: 0, max: 1 },
    { key: 'earFlatten', label: '飞机耳压平', min: 0, max: 1 },
    { key: 'tailSwing', label: '铃铛猫尾摆动', min: -1, max: 1 },
  ];

  const slidersHost = panel.querySelector('[data-group="sliders"]')!;
  const inputs = new Map<keyof AvatarParams, { input: HTMLInputElement; val: HTMLElement }>();
  for (const item of quickSliders) {
    const row = document.createElement('div');
    row.className = 'starter-slider-row';
    row.innerHTML = `
      <div class="starter-slider-top">
        <span>${item.label}</span>
        <span class="starter-slider-val">0.00</span>
      </div>
      <input type="range" min="${item.min}" max="${item.max}" step="0.01" />
    `;
    const input = row.querySelector('input')!;
    const val = row.querySelector('.starter-slider-val') as HTMLElement;
    input.oninput = () => {
      controller.setOptions({ trackingMode: 'manual' });
      controller.setParams({ [item.key]: Number(input.value) });
    };
    slidersHost.appendChild(row);
    inputs.set(item.key, { input, val });
  }

  panel.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.onclick = () => controller.setOptions({ trackingMode: btn.dataset.mode as 'manual' | 'mouse' });
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((btn) => {
    btn.onclick = () =>
      controller.setOptions({
        cameraZoom: Number(btn.dataset.zoom),
        cameraOffsetY: Number(btn.dataset.off),
      });
  });

  controller.subscribe((params, options) => {
    for (const [key, ref] of inputs) {
      ref.input.value = String(params[key]);
      ref.val.textContent = params[key].toFixed(2);
    }
    panel.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === options.trackingMode);
    });
  });
}

function mountWebcamHud(
  stageHost: HTMLElement,
  controller: AvatarStageController,
  initialPrefs: SavedPrefs
): WebcamHudHandle {
  const externalTracking = trackingModules['./tracking/index.ts'];
  const hasTracker = Boolean(externalTracking?.createWebcamTracker);

  const hud = document.createElement('section');
  hud.className = 'webcam-hud';
  hud.hidden = true;
  hud.innerHTML = `
    <div class="webcam-hud-head">
      <span class="webcam-status-dot" data-state="idle"></span>
      <span class="webcam-status-text">准备启动本地面捕…</span>
      <button type="button" class="webcam-icon-btn" data-action="toggle-preview" title="折叠或展开摄像头小窗">隐藏画面</button>
    </div>
    <div class="webcam-preview-wrap" data-role="preview-wrap">
      <video class="webcam-video mirrored" data-role="video" autoplay muted playsinline></video>
      <canvas class="webcam-overlay" data-role="overlay" width="320" height="240"></canvas>
      <div class="webcam-preview-empty" data-role="empty" hidden>等待摄像头画面</div>
    </div>
    <div class="webcam-error" data-role="error" hidden></div>
    <div class="webcam-actions">
      <button type="button" class="webcam-btn primary" data-action="calibrate" title="自然正脸睁眼时点击，同步校准头部零点与戴眼镜/个人眼型基准 (快捷键 C)">回正基准面</button>
      <button type="button" class="webcam-btn active" data-action="mirror" title="镜像翻转左右方向">镜像</button>
      <button type="button" class="webcam-btn" data-action="privacy" title="隐藏真实人像，仅保留极简特征线框">隐私线框</button>
      <button type="button" class="webcam-btn" data-action="retry" hidden>重试</button>
    </div>
  `;
  hud.addEventListener('pointerdown', (e) => e.stopPropagation());
  hud.addEventListener('wheel', (e) => e.stopPropagation());
  stageHost.appendChild(hud);

  const dotEl = hud.querySelector('.webcam-status-dot') as HTMLElement;
  const textEl = hud.querySelector('.webcam-status-text') as HTMLElement;
  const previewWrap = hud.querySelector('[data-role="preview-wrap"]') as HTMLElement;
  const videoEl = hud.querySelector('[data-role="video"]') as HTMLVideoElement;
  const overlayEl = hud.querySelector('[data-role="overlay"]') as HTMLCanvasElement;
  const emptyEl = hud.querySelector('[data-role="empty"]') as HTMLElement;
  const errorEl = hud.querySelector('[data-role="error"]') as HTMLElement;
  const togglePreviewBtn = hud.querySelector('[data-action="toggle-preview"]') as HTMLButtonElement;
  const calibrateBtn = hud.querySelector('[data-action="calibrate"]') as HTMLButtonElement;
  const mirrorBtn = hud.querySelector('[data-action="mirror"]') as HTMLButtonElement;
  const privacyBtn = hud.querySelector('[data-action="privacy"]') as HTMLButtonElement;
  const retryBtn = hud.querySelector('[data-action="retry"]') as HTMLButtonElement;

  let previewVisible = true;
  let stealthHidden = Boolean(initialPrefs.hudHidden);
  let active = false;
  let tracker: WebcamTracker | null = null;
  let settings = {
    ...DEFAULT_WEBCAM_SETTINGS,
    mirrored: initialPrefs.mirrored ?? DEFAULT_WEBCAM_SETTINGS.mirrored,
    privacyMode: initialPrefs.privacyMode ?? DEFAULT_WEBCAM_SETTINGS.privacyMode,
  };

  const syncSettingsUI = () => {
    mirrorBtn.classList.toggle('active', settings.mirrored);
    privacyBtn.classList.toggle('active', settings.privacyMode);
    videoEl.classList.toggle('mirrored', settings.mirrored);
    previewWrap.hidden = !previewVisible;
    togglePreviewBtn.textContent = previewVisible ? '隐藏画面' : '显示画面';
    hud.classList.toggle('hud-stealth', stealthHidden);
  };

  const renderTelemetry = (t: WebcamTrackerTelemetry) => {
    if (t.status === 'loading') {
      dotEl.dataset.state = 'loading';
      textEl.textContent = '正在加载本地面捕模型…';
      emptyEl.hidden = false;
      emptyEl.textContent = '正在初始化 MediaPipe…';
      errorEl.hidden = true;
      retryBtn.hidden = true;
    } else if (t.status === 'running') {
      dotEl.dataset.state = t.faceDetected ? 'locked' : 'searching';
      const del = t.delegate ? ` · ${t.delegate}` : '';
      const calTag = t.calibrated ? ' · 已校准' : '';
      textEl.textContent = t.faceDetected
        ? `本地面捕${del} · ${t.fps} FPS${calTag}`
        : `未检测到人脸${del}`;
      emptyEl.hidden = true;
      errorEl.hidden = true;
      retryBtn.hidden = true;
    } else if (t.status === 'error') {
      dotEl.dataset.state = 'error';
      textEl.textContent = '摄像头面捕启动失败';
      emptyEl.hidden = false;
      emptyEl.textContent = '无法获取摄像头画面';
      errorEl.hidden = false;
      errorEl.textContent = t.errorMessage || '请检查浏览器摄像头权限后点击重试';
      retryBtn.hidden = false;
    } else {
      dotEl.dataset.state = 'idle';
      textEl.textContent = hasTracker ? '摄像头待机' : '等待面捕模块 (Task #3)';
      emptyEl.hidden = false;
      emptyEl.textContent = hasTracker ? '已暂停摄像头' : '等待 Codex 交付 web/src/tracking/';
      errorEl.hidden = true;
      retryBtn.hidden = true;
    }
  };

  if (hasTracker && externalTracking?.createWebcamTracker) {
    tracker = externalTracking.createWebcamTracker(controller, {
      onTelemetry: renderTelemetry,
    });
    tracker.setSettings(settings);
  } else {
    calibrateBtn.disabled = true;
    mirrorBtn.disabled = true;
    privacyBtn.disabled = true;
    renderTelemetry({
      status: 'idle',
      fps: 0,
      faceDetected: false,
      calibrated: false,
      delegate: null,
    });
  }

  const startTracking = async () => {
    if (!tracker) return;
    try {
      await tracker.start(videoEl, overlayEl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      renderTelemetry({
        status: 'error',
        fps: 0,
        faceDetected: false,
        calibrated: false,
        delegate: null,
        errorMessage: msg,
      });
    }
  };

  const stopTracking = () => {
    tracker?.stop();
  };

  togglePreviewBtn.onclick = () => {
    previewVisible = !previewVisible;
    syncSettingsUI();
  };

  calibrateBtn.onclick = () => {
    if (!tracker) return;
    tracker.calibrate();
    calibrateBtn.textContent = '已回正 ✓';
    window.setTimeout(() => {
      calibrateBtn.textContent = '回正基准面';
    }, 900);
  };

  mirrorBtn.onclick = () => {
    settings = { ...settings, mirrored: !settings.mirrored };
    tracker?.setSettings({ mirrored: settings.mirrored });
    savePrefsPatch({ mirrored: settings.mirrored });
    syncSettingsUI();
  };

  privacyBtn.onclick = () => {
    settings = { ...settings, privacyMode: !settings.privacyMode };
    tracker?.setSettings({ privacyMode: settings.privacyMode });
    savePrefsPatch({ privacyMode: settings.privacyMode });
    syncSettingsUI();
  };

  retryBtn.onclick = () => {
    void startTracking();
  };

  window.addEventListener('keydown', (e) => {
    if (!active || !tracker) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'c' || e.key === 'C') {
      calibrateBtn.click();
    }
  });

  window.addEventListener('beforeunload', () => {
    tracker?.destroy();
  });

  syncSettingsUI();

  // If tracking module is already loaded, upgrade the sidebar webcam notice cleanly
  if (hasTracker) {
    const sidebarNote = document.querySelector('.sp-webcam');
    if (sidebarNote) {
      sidebarNote.textContent =
        '本地 MediaPipe 面捕已就绪（100% 离线运行，视频不上传）。请使用左下角面捕浮窗回正基准面或切换隐私线框。';
    }
  }

  controller.subscribe((_params, options) => {
    const shouldRun = options.trackingMode === 'webcam';
    hud.hidden = !shouldRun;
    stageHost.classList.toggle('has-webcam-hud', shouldRun && !stealthHidden);
    if (shouldRun && !active) {
      active = true;
      void startTracking();
    } else if (!shouldRun && active) {
      active = false;
      stopTracking();
    }
  });

  return {
    calibrate() {
      calibrateBtn.click();
    },
    setStealth(hidden: boolean) {
      stealthHidden = hidden;
      savePrefsPatch({ hudHidden: hidden });
      syncSettingsUI();
      stageHost.classList.toggle('has-webcam-hud', active && !stealthHidden);
    },
    isStealth() {
      return stealthHidden;
    },
  };
}

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  appRoot.innerHTML = `
    <div class="studio-shell" id="studio-shell">
      <main class="stage-viewport" id="stage-viewport" data-bg-mode="studio">
        <div class="stage-badge">
          <span class="stage-badge-dots">
            <span class="stage-badge-dot amber"></span>
            <span class="stage-badge-dot cyan"></span>
          </span>
          <span id="stage-badge-title">CHARTER STUDIO · 2K ATELIER</span>
        </div>
        <div class="stage-hint">滚轮缩放 · 拖拽平移 · 右键快捷菜单 · H 隐藏界面</div>
      </main>
      <div class="panel-host" id="studio-panel-host"></div>
    </div>
  `;

  const shellEl = document.getElementById('studio-shell')!;
  const stageHost = document.getElementById('stage-viewport')!;
  const panelHost = document.getElementById('studio-panel-host')!;
  const badgeTitle = document.getElementById('stage-badge-title')!;

  const savedPrefs = loadSavedPrefs();
  const query = new URLSearchParams(window.location.search);
  const desktop = window.charterDesktop;
  const isDesktopWidget = Boolean(desktop?.isDesktop);

  if (isDesktopWidget) {
    document.documentElement.classList.add('desktop-widget');
    document.body.classList.add('desktop-widget');
  }

  const stage = new AvatarStage(stageHost);
  if (isDesktopWidget) {
    stage.setCanvasPanEnabled(false);
  }
  try {
    await stage.init('/assets/avatar_manifest.json');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const errDiv = document.createElement('div');
    errDiv.className = 'stage-error';
    errDiv.innerHTML = `<div class="stage-error-card"><strong>舞台初始化失败</strong><br/>${msg}</div>`;
    stageHost.appendChild(errDiv);
  }

  // Restore saved/URL skin, outfit, and per-skin accessories cleanly if available
  const reqSkin = query.get('skin') ?? savedPrefs.skinId;
  if (reqSkin && reqSkin !== stage.getWardrobeState().skinId) {
    await stage.setSkin(reqSkin);
  }
  const reqOutfit = query.get('outfit') ?? savedPrefs.outfitId;
  if (reqOutfit && reqOutfit !== stage.getWardrobeState().outfitId) {
    await stage.setOutfit(reqOutfit);
  }

  let restoringAccessories = false;
  const applySavedAccessories = (skinId: string, sourcePrefs?: SavedPrefs): void => {
    const savedAcc = (sourcePrefs ?? loadSavedPrefs()).accessoriesBySkin?.[skinId];
    if (!savedAcc || typeof savedAcc !== 'object') return;
    const skin = stage.getManifest()?.skins.find((s) => s.id === skinId);
    if (!skin?.accessories?.length) return;
    const current = stage.getWardrobeState().accessories;
    restoringAccessories = true;
    try {
      for (const acc of skin.accessories) {
        const wanted = savedAcc[acc.id];
        if (typeof wanted === 'boolean' && current[acc.id] !== wanted) {
          stage.setAccessoryVisible(acc.id, wanted);
        }
      }
    } finally {
      restoringAccessories = false;
    }
  };
  applySavedAccessories(stage.getWardrobeState().skinId, savedPrefs);
  let lastPersistedSkinId = stage.getWardrobeState().skinId;

  const externalUI = uiModules['./ui/index.ts'];
  if (externalUI?.mountStudioUI) {
    externalUI.mountStudioUI(panelHost, stage);
  } else {
    mountStarterDock(panelHost, stage);
  }

  const hudQuery = query.get('hud');
  const initialHudHidden =
    hudQuery !== null
      ? hudQuery === '0'
      : isDesktopWidget
        ? true
        : Boolean(savedPrefs.hudHidden);
  const webcamHud = mountWebcamHud(stageHost, stage, { ...savedPrefs, hudHidden: initialHudHidden });

  // Clean UI visibility state (Desktop Widget starts pure floating character with no window/panel)
  let uiHidden = isDesktopWidget
    ? true
    : query.get('clean') === '1'
      ? true
      : Boolean(savedPrefs.uiHidden);
  const syncCleanTransparentBody = () => {
    const isTransparentClean =
      isDesktopWidget || (uiHidden && stage.getOptions().backgroundMode === 'transparent');
    document.documentElement.classList.toggle('clean-transparent', isTransparentClean);
    document.body.classList.toggle('clean-transparent', isTransparentClean);
  };
  const setUiHidden = (hidden: boolean) => {
    uiHidden = hidden;
    shellEl.classList.toggle('ui-hidden', hidden);
    if (!isDesktopWidget) {
      savePrefsPatch({ uiHidden: hidden });
    } else {
      desktop?.setPanelOpen(!hidden);
    }
    syncCleanTransparentBody();
    window.dispatchEvent(new Event('resize'));
  };
  setUiHidden(uiHidden);

  // Restore background, camera framing, and optional URL tracking mode
  const validBgs: StageBackgroundMode[] = ['studio', 'dark', 'greenscreen', 'transparent'];
  const qBg = query.get('bg') as StageBackgroundMode | null;
  const initBg: StageBackgroundMode | undefined = isDesktopWidget
    ? 'transparent'
    : qBg && validBgs.includes(qBg)
      ? qBg
      : savedPrefs.backgroundMode;
  if (initBg && validBgs.includes(initBg)) {
    stage.setOptions({ backgroundMode: initBg });
  }
  const validTailModes: TailMotionMode[] = ['idle', 'manual', 'happy', 'impatient'];
  if (savedPrefs.tailMode && validTailModes.includes(savedPrefs.tailMode)) {
    stage.setOptions({ tailMode: savedPrefs.tailMode });
  }

  const qCam = query.get('cam');
  const camPresets = stage.getCameraPresets();
  const camMatch = qCam ? camPresets.find((c) => c.id === qCam) : undefined;
  if (camMatch) {
    stage.setOptions({ cameraZoom: camMatch.zoom, cameraOffsetY: camMatch.offsetY });
  } else if (
    typeof savedPrefs.cameraZoom === 'number' &&
    typeof savedPrefs.cameraOffsetY === 'number'
  ) {
    stage.setOptions({
      cameraZoom: savedPrefs.cameraZoom,
      cameraOffsetY: savedPrefs.cameraOffsetY,
    });
  } else if (isDesktopWidget) {
    // Default desktop widget to compact face close-up on first launch
    const facePreset = camPresets.find((c) => c.id === 'face');
    if (facePreset) {
      stage.setOptions({ cameraZoom: facePreset.zoom, cameraOffsetY: facePreset.offsetY });
    }
  }

  const detectFramingPreset = (zoom: number, offsetY: number): 'full' | 'half' | 'face' | null => {
    for (const preset of stage.getCameraPresets()) {
      if (
        (preset.id === 'full' || preset.id === 'half' || preset.id === 'face') &&
        Math.abs(zoom - preset.zoom) < 0.025 &&
        Math.abs(offsetY - preset.offsetY) < 6
      ) {
        return preset.id;
      }
    }
    return null;
  };

  let lastDesktopFraming: 'full' | 'half' | 'face' | null = null;
  let lastDesktopSkin: string | null = null;
  const syncDesktopSkin = (skinId: string) => {
    if (!desktop?.isDesktop) return;
    if (skinId !== lastDesktopSkin) {
      lastDesktopSkin = skinId;
      desktop.setSkinId(skinId);
    }
  };
  const syncDesktopFraming = (zoom: number, offsetY: number) => {
    if (!desktop?.isDesktop) return;
    const matched = detectFramingPreset(zoom, offsetY);
    if (matched && matched !== lastDesktopFraming) {
      lastDesktopFraming = matched;
      desktop.setFramingPreset(matched);
    }
  };

  if (isDesktopWidget) {
    syncDesktopSkin(stage.getWardrobeState().skinId);
    const curOpts = stage.getOptions();
    // Snap initial desktop widget window size to active framing (or nearest band if custom zoom)
    const exact = detectFramingPreset(curOpts.cameraZoom, curOpts.cameraOffsetY);
    const fallback =
      curOpts.cameraZoom >= 1.5 ? 'face' : curOpts.cameraZoom >= 1.18 ? 'half' : 'full';
    lastDesktopFraming = exact ?? fallback;
    desktop!.setFramingPreset(lastDesktopFraming);
  }

  const qMode = query.get('mode') as TrackingMode | null;
  if (qMode === 'webcam' || qMode === 'mouse' || qMode === 'manual') {
    stage.setOptions({ trackingMode: qMode });
  }

  // Persist user preferences & update corner badge with active skin
  stage.subscribe((_params, options) => {
    if (restoringAccessories) return;
    const manifest = stage.getManifest();
    let wardrobe = stage.getWardrobeState();
    if (wardrobe.skinId !== lastPersistedSkinId) {
      lastPersistedSkinId = wardrobe.skinId;
      applySavedAccessories(wardrobe.skinId);
      wardrobe = stage.getWardrobeState();
    }
    const activeSkin = manifest?.skins.find((s) => s.id === wardrobe.skinId);
    const badgeSuffix = activeSkin?.badge ? `${activeSkin.badge} ATELIER` : '2K ATELIER';
    const nextTitle = `CHARTER STUDIO · ${badgeSuffix}`;
    if (badgeTitle.textContent !== nextTitle) {
      badgeTitle.textContent = nextTitle;
    }
    syncCleanTransparentBody();
    syncDesktopSkin(wardrobe.skinId);
    syncDesktopFraming(options.cameraZoom, options.cameraOffsetY);
    const prevAccessoriesBySkin = loadSavedPrefs().accessoriesBySkin ?? {};
    const patch: Partial<SavedPrefs> = {
      tailMode: options.tailMode,
      cameraZoom: options.cameraZoom,
      cameraOffsetY: options.cameraOffsetY,
      skinId: wardrobe.skinId,
      outfitId: wardrobe.outfitId,
      accessoriesBySkin: {
        ...prevAccessoriesBySkin,
        [wardrobe.skinId]: { ...wardrobe.accessories },
      },
    };
    if (!isDesktopWidget) {
      patch.backgroundMode = options.backgroundMode;
    }
    savePrefsPatch(patch);
  });

  // Right-click context menu on character & stage
  let contextMenuOpen = false;
  mountStageContextMenu({
    stageHost,
    controller: stage,
    desktop,
    getUiHidden: () => uiHidden,
    setUiHidden,
    getHudHidden: () => webcamHud.isStealth(),
    setHudHidden: (hidden) => webcamHud.setStealth(hidden),
    calibrateWebcam: () => webcamHud.calibrate(),
    onOpenChange: (open) => {
      contextMenuOpen = open;
      if (desktop && open) {
        desktop.setIgnoreMouse(false);
      }
    },
  });

  // Desktop transparent widget: pixel-accurate click-through + silky OS window drag + tray actions
  if (desktop?.isDesktop) {
    let lastIgnore = true;
    let draggingWidget = false;

    const applyIgnore = (ignore: boolean) => {
      if (ignore === lastIgnore) return;
      lastIgnore = ignore;
      desktop.setIgnoreMouse(ignore);
    };

    const isOverVisibleHud = (clientX: number, clientY: number): boolean => {
      const hudEl = stageHost.querySelector('.webcam-hud') as HTMLElement | null;
      if (!hudEl || hudEl.hidden || hudEl.classList.contains('hud-stealth') || uiHidden) return false;
      const r = hudEl.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    };

    window.addEventListener('pointermove', (e) => {
      if (draggingWidget) {
        desktop.updateDrag();
        return;
      }
      const interactive =
        contextMenuOpen ||
        !uiHidden ||
        isOverVisibleHud(e.clientX, e.clientY) ||
        stage.isPointOnAvatar(e.clientX, e.clientY);
      applyIgnore(!interactive);
    });

    document.addEventListener('pointerleave', () => {
      if (!draggingWidget && !contextMenuOpen && uiHidden) {
        applyIgnore(true);
      }
    });

    stageHost.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || contextMenuOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.webcam-hud, .stage-ctx-menu')) return;
      if (!stage.isPointOnAvatar(e.clientX, e.clientY)) return;
      draggingWidget = true;
      applyIgnore(false);
      desktop.startDrag();
    });

    const stopWidgetDrag = () => {
      if (!draggingWidget) return;
      draggingWidget = false;
      desktop.endDrag();
    };
    window.addEventListener('pointerup', stopWidgetDrag);
    window.addEventListener('blur', stopWidgetDrag);

    desktop.onTrayAction((action) => {
      if (action === 'toggle-ui') {
        setUiHidden(!uiHidden);
        if (!uiHidden) applyIgnore(false);
      } else if (action === 'toggle-webcam') {
        const cur = stage.getOptions().trackingMode;
        stage.setOptions({ trackingMode: cur === 'webcam' ? 'manual' : 'webcam' });
      } else if (action === 'calibrate') {
        webcamHud.calibrate();
      }
    });

    // Global OS-level cursor tracking in mouse-follow mode so gaze continues smoothly outside the transparent widget box
    let lastGlobalCursorTracking = false;
    const syncGlobalCursorTracking = (mode: TrackingMode) => {
      const enabled = mode === 'mouse';
      stage.setExternalPointerMode(enabled);
      if (enabled !== lastGlobalCursorTracking) {
        lastGlobalCursorTracking = enabled;
        desktop.setGlobalCursorTracking(enabled);
      }
    };
    desktop.onGlobalCursor((nx, ny, active) => {
      stage.setPointerTarget(nx, ny, active);
    });
    stage.subscribe((_params, options) => {
      syncGlobalCursorTracking(options.trackingMode);
    });
    syncGlobalCursorTracking(stage.getOptions().trackingMode);
    window.addEventListener('beforeunload', () => {
      desktop.setGlobalCursorTracking(false);
    });
  }

  // Global H hotkey & sidebar custom event to toggle clean UI mode
  window.addEventListener('charter:toggle-ui', () => setUiHidden(!uiHidden));
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.isContentEditable ||
        target.closest('input:not([type="range"]), textarea, select, [role="textbox"]'))
    ) {
      return;
    }
    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      setUiHidden(!uiHidden);
    }
  });
}

void bootstrap();
