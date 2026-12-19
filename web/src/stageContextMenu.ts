import {
  TAIL_MOTION_MODES,
  type AvatarStageController,
  type StageBackgroundMode,
  type TailMotionMode,
  type TrackingMode,
} from './shared/types';
import type { CharterDesktopBridge, DesktopWidgetState, WidgetSizePreset } from './shared/desktopTypes';

export interface StageContextMenuDeps {
  stageHost: HTMLElement;
  controller: AvatarStageController;
  desktop?: CharterDesktopBridge;
  getUiHidden: () => boolean;
  setUiHidden: (hidden: boolean) => void;
  getHudHidden: () => boolean;
  setHudHidden: (hidden: boolean) => void;
  calibrateWebcam: () => void;
  onOpenChange?: (open: boolean) => void;
}

const MODE_ITEMS: Array<[TrackingMode, string]> = [
  ['webcam', '摄像头面捕'],
  ['mouse', '鼠标跟随'],
  ['manual', '手动'],
];

const BG_ITEMS: Array<[StageBackgroundMode, string]> = [
  ['studio', '画室白'],
  ['dark', '暗夜'],
  ['greenscreen', '绿幕'],
  ['transparent', '透明'],
];

export function mountStageContextMenu(deps: StageContextMenuDeps): { destroy(): void } {
  const menu = document.createElement('div');
  menu.className = 'stage-ctx-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.appendChild(menu);

  let isOpen = false;
  let anchorX = 0;
  let anchorY = 0;
  let desktopState: DesktopWidgetState = { alwaysOnTop: true, sizePreset: 'md' };

  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    menu.hidden = true;
    deps.onOpenChange?.(false);
  };

  const positionMenu = (x: number, y: number) => {
    const pad = 10;
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    const rect = menu.getBoundingClientRect();
    const maxX = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxY = Math.max(pad, window.innerHeight - rect.height - pad);
    const clampedX = Math.min(Math.max(pad, x), maxX);
    const clampedY = Math.min(Math.max(pad, y), maxY);
    menu.style.left = `${clampedX}px`;
    menu.style.top = `${clampedY}px`;
  };

  const makeSection = (title: string): HTMLElement => {
    const sec = document.createElement('div');
    sec.className = 'ctx-section';
    const heading = document.createElement('div');
    heading.className = 'ctx-heading';
    heading.textContent = title;
    sec.appendChild(heading);
    return sec;
  };

  const render = () => {
    const opts = deps.controller.getOptions();
    const params = deps.controller.getParams();
    const manifest = deps.controller.getManifest();
    const wardrobe = deps.controller.getWardrobeState();
    const skin = manifest?.skins.find((s) => s.id === wardrobe.skinId) ?? manifest?.skins[0];
    const camPresets = deps.controller.getCameraPresets();
    const exprPresets = deps.controller.getExpressionPresets();
    const uiHidden = deps.getUiHidden();
    const hudHidden = deps.getHudHidden();

    menu.replaceChildren();

    // 1. Tracking mode
    const modeSec = makeSection('驱动模式');
    const modeRow = document.createElement('div');
    modeRow.className = 'ctx-seg-row';
    for (const [mode, label] of MODE_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-chip';
      btn.classList.toggle('active', opts.trackingMode === mode);
      btn.textContent = label;
      btn.onclick = () => {
        deps.controller.setOptions({ trackingMode: mode });
        close();
      };
      modeRow.appendChild(btn);
    }
    modeSec.appendChild(modeRow);

    if (opts.trackingMode === 'webcam') {
      const camRow = document.createElement('div');
      camRow.className = 'ctx-btn-row';

      const calBtn = document.createElement('button');
      calBtn.type = 'button';
      calBtn.className = 'ctx-chip primary';
      calBtn.textContent = '回正基准面 (C)';
      calBtn.onclick = () => {
        deps.calibrateWebcam();
        close();
      };

      const hudBtn = document.createElement('button');
      hudBtn.type = 'button';
      hudBtn.className = 'ctx-chip';
      hudBtn.classList.toggle('active', !hudHidden);
      hudBtn.textContent = hudHidden ? '显示摄像头窗' : '隐藏摄像头窗';
      hudBtn.onclick = () => {
        deps.setHudHidden(!hudHidden);
        render();
      };

      camRow.append(calBtn, hudBtn);
      modeSec.appendChild(camRow);
    }
    menu.appendChild(modeSec);

    // 2. Expressions
    const exprSec = makeSection('快捷表情');
    const exprGrid = document.createElement('div');
    exprGrid.className = 'ctx-grid-2';
    for (const preset of exprPresets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-item';
      btn.innerHTML = `<span>${preset.name}</span><kbd>${preset.hotkey}</kbd>`;
      btn.onclick = () => {
        deps.controller.applyExpressionPreset(preset.id);
        close();
      };
      exprGrid.appendChild(btn);
    }
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ctx-item muted';
    resetBtn.innerHTML = `<span>复位姿态</span><kbd>R</kbd>`;
    resetBtn.onclick = () => {
      deps.controller.resetParams();
      close();
    };
    exprGrid.appendChild(resetBtn);
    exprSec.appendChild(exprGrid);
    menu.appendChild(exprSec);

    // 2b. Flexible cat tail motion & tip curl orientation (menu-only, zero hotkeys)
    const tailSec = makeSection('猫尾动态');
    const tailModeRow = document.createElement('div');
    tailModeRow.className = 'ctx-wrap-row';
    for (const item of TAIL_MOTION_MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-chip';
      btn.classList.toggle('active', opts.tailMode === item.id);
      btn.textContent = item.label;
      btn.onclick = () => {
        deps.controller.setOptions({ tailMode: item.id });
        render();
      };
      tailModeRow.appendChild(btn);
    }

    const tailCurlRow = document.createElement('div');
    tailCurlRow.className = 'ctx-wrap-row';
    const curlPresets: Array<[number, string, boolean]> = [
      [1, '尾尖卷起', params.tailTipCurl >= 0.5],
      [0, '自然舒展', params.tailTipCurl < 0.5],
    ];
    for (const [val, label, active] of curlPresets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-chip';
      btn.classList.toggle('active', active);
      btn.textContent = label;
      btn.onclick = () => {
        deps.controller.setParams({ tailTipCurl: val });
        render();
      };
      tailCurlRow.appendChild(btn);
    }

    const flickBtn = document.createElement('button');
    flickBtn.type = 'button';
    flickBtn.className = 'ctx-chip';
    flickBtn.textContent = '轻甩一下';
    flickBtn.onclick = () => {
      deps.controller.triggerTailFlick();
    };

    tailCurlRow.appendChild(flickBtn);
    tailSec.append(tailModeRow, tailCurlRow);
    menu.appendChild(tailSec);

    // 3. Camera framing
    const camSec = makeSection('展示比例');
    const camRow = document.createElement('div');
    camRow.className = 'ctx-seg-row';
    for (const preset of camPresets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-chip';
      const isCurrent =
        Math.abs(opts.cameraZoom - preset.zoom) < 0.02 &&
        Math.abs(opts.cameraOffsetY - preset.offsetY) < 4;
      btn.classList.toggle('active', isCurrent);
      btn.textContent = preset.name;
      btn.onclick = () => {
        deps.controller.setOptions({ cameraZoom: preset.zoom, cameraOffsetY: preset.offsetY });
        close();
      };
      camRow.appendChild(btn);
    }
    camSec.appendChild(camRow);
    menu.appendChild(camSec);

    // 4. Wardrobe & extensible slots (Skins / Outfits / Accessories / Overlays)
    const hasMultiSkins = (manifest?.skins.length ?? 0) > 1;
    const hasMultiOutfits = (skin?.outfits?.length ?? 0) > 1;
    const accessories = skin?.accessories ?? [];
    const overlays = skin?.overlays ?? [];
    if (hasMultiSkins || hasMultiOutfits || accessories.length > 0 || overlays.length > 0) {
      const wardSec = makeSection('形态与装扮');
      if (hasMultiSkins && manifest) {
        const row = document.createElement('div');
        row.className = 'ctx-wrap-row';
        for (const s of manifest.skins) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ctx-chip';
          btn.classList.toggle('active', s.id === wardrobe.skinId);
          btn.textContent = s.name;
          btn.onclick = () => {
            void deps.controller.setSkin(s.id).then(() => render());
          };
          row.appendChild(btn);
        }
        wardSec.appendChild(row);
      }
      if (hasMultiOutfits && skin?.outfits) {
        const row = document.createElement('div');
        row.className = 'ctx-wrap-row';
        for (const o of skin.outfits) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ctx-chip';
          btn.classList.toggle('active', o.id === wardrobe.outfitId);
          btn.textContent = o.name;
          btn.onclick = () => {
            void deps.controller.setOutfit(o.id).then(() => render());
          };
          row.appendChild(btn);
        }
        wardSec.appendChild(row);
      }
      if (accessories.length > 0 || overlays.length > 0) {
        const row = document.createElement('div');
        row.className = 'ctx-wrap-row';
        for (const acc of accessories) {
          const on = wardrobe.accessories[acc.id] ?? acc.defaultVisible;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ctx-chip';
          btn.classList.toggle('active', on);
          btn.textContent = `${on ? '✓ ' : ''}${acc.name}`;
          btn.onclick = () => {
            deps.controller.setAccessoryVisible(acc.id, !on);
            render();
          };
          row.appendChild(btn);
        }
        for (const ov of overlays) {
          const on = wardrobe.overlays[ov.id] ?? ov.defaultVisible ?? false;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ctx-chip';
          btn.classList.toggle('active', on);
          btn.textContent = `${on ? '✦ ' : ''}${ov.name}`;
          btn.onclick = () => {
            deps.controller.setOverlayVisible(ov.id, !on);
            render();
          };
          row.appendChild(btn);
        }
        wardSec.appendChild(row);
      }
      menu.appendChild(wardSec);
    }

    // 5. Desktop widget controls (when running inside Electron transparent shell) OR Background & motion
    if (deps.desktop?.isDesktop) {
      const deskSec = makeSection('桌面挂件');
      const sizeRow = document.createElement('div');
      sizeRow.className = 'ctx-seg-row';
      const sizes: Array<[WidgetSizePreset, string]> = [
        ['sm', '小号'],
        ['md', '中号'],
        ['lg', '大号'],
      ];
      for (const [preset, label] of sizes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctx-chip';
        btn.classList.toggle('active', desktopState.sizePreset === preset);
        btn.textContent = label;
        btn.onclick = () => {
          desktopState = { ...desktopState, sizePreset: preset };
          void deps.desktop?.setSizePreset(preset);
          render();
        };
        sizeRow.appendChild(btn);
      }

      const deskRow = document.createElement('div');
      deskRow.className = 'ctx-seg-row';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'ctx-chip';
      pinBtn.classList.toggle('active', desktopState.alwaysOnTop);
      pinBtn.textContent = `${desktopState.alwaysOnTop ? '✓ ' : ''}置顶`;
      pinBtn.onclick = () => {
        const next = !desktopState.alwaysOnTop;
        desktopState = { ...desktopState, alwaysOnTop: next };
        void deps.desktop?.setAlwaysOnTop(next);
        render();
      };

      const posBtn = document.createElement('button');
      posBtn.type = 'button';
      posBtn.className = 'ctx-chip';
      posBtn.textContent = '重置位置';
      posBtn.onclick = () => {
        deps.desktop?.resetPosition();
        close();
      };

      const quitBtn = document.createElement('button');
      quitBtn.type = 'button';
      quitBtn.className = 'ctx-chip danger';
      quitBtn.textContent = '退出挂件';
      quitBtn.onclick = () => {
        deps.desktop?.quit();
      };

      deskRow.append(pinBtn, posBtn, quitBtn);
      deskSec.append(sizeRow, deskRow);
      menu.appendChild(deskSec);
    }

    const stageSec = makeSection(deps.desktop?.isDesktop ? '自然动态' : '背景与动态');
    if (!deps.desktop?.isDesktop) {
      const bgRow = document.createElement('div');
      bgRow.className = 'ctx-seg-row four';
      for (const [bg, label] of BG_ITEMS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ctx-chip';
        btn.classList.toggle('active', opts.backgroundMode === bg);
        btn.textContent = label;
        btn.onclick = () => {
          deps.controller.setOptions({ backgroundMode: bg });
          render();
        };
        bgRow.appendChild(btn);
      }
      stageSec.appendChild(bgRow);
    }
    const motionRow = document.createElement('div');
    motionRow.className = 'ctx-seg-row';
    const switches: Array<['autoBreath' | 'autoBlink' | 'physicsEnabled', string]> = [
      ['autoBreath', '呼吸'],
      ['autoBlink', '眨眼'],
      ['physicsEnabled', '物理'],
    ];
    for (const [key, label] of switches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-chip';
      btn.classList.toggle('active', opts[key]);
      btn.textContent = `${opts[key] ? '✓ ' : ''}${label}`;
      btn.onclick = () => {
        deps.controller.setOptions({ [key]: !opts[key] });
        render();
      };
      motionRow.appendChild(btn);
    }
    stageSec.appendChild(motionRow);
    menu.appendChild(stageSec);

    // 6. Primary UI visibility toggle
    const footer = document.createElement('div');
    footer.className = 'ctx-footer';
    const uiBtn = document.createElement('button');
    uiBtn.type = 'button';
    uiBtn.className = 'ctx-footer-btn';
    uiBtn.innerHTML = `<span>${uiHidden ? '显示侧边控制台' : '隐藏界面（纯净窗口）'}</span><kbd>H</kbd>`;
    uiBtn.onclick = () => {
      deps.setUiHidden(!uiHidden);
      close();
    };
    footer.appendChild(uiBtn);
    menu.appendChild(footer);

    if (isOpen) {
      positionMenu(anchorX, anchorY);
    }
  };

  const buildDesktopPayload = () => {
    const opts = deps.controller.getOptions();
    const params = deps.controller.getParams();
    const manifest = deps.controller.getManifest();
    const wardrobe = deps.controller.getWardrobeState();
    const skin = manifest?.skins.find((s) => s.id === wardrobe.skinId) ?? manifest?.skins[0];
    return {
      trackingMode: opts.trackingMode,
      tailMode: opts.tailMode,
      tailTipCurl: params.tailTipCurl,
      uiHidden: deps.getUiHidden(),
      hudHidden: deps.getHudHidden(),
      autoBreath: opts.autoBreath,
      autoBlink: opts.autoBlink,
      physicsEnabled: opts.physicsEnabled,
      expressions: deps.controller.getExpressionPresets().map((e) => ({
        id: e.id,
        name: e.name,
        hotkey: e.hotkey,
      })),
      cameraPresets: deps.controller.getCameraPresets().map((c) => ({
        id: c.id,
        name: c.name,
        zoom: c.zoom,
        offsetY: c.offsetY,
        active:
          Math.abs(opts.cameraZoom - c.zoom) < 0.02 &&
          Math.abs(opts.cameraOffsetY - c.offsetY) < 4,
      })),
      skins: (manifest?.skins ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        active: s.id === wardrobe.skinId,
      })),
      outfits: (skin?.outfits ?? []).map((o) => ({
        id: o.id,
        name: o.name,
        active: o.id === wardrobe.outfitId,
      })),
      accessories: (skin?.accessories ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        visible: wardrobe.accessories[a.id] ?? a.defaultVisible,
      })),
      overlays: (skin?.overlays ?? []).map((ov) => ({
        id: ov.id,
        name: ov.name,
        visible: wardrobe.overlays[ov.id] ?? ov.defaultVisible ?? false,
      })),
    };
  };

  const unsubMenuAction = deps.desktop?.isDesktop
    ? deps.desktop.onMenuAction((action) => {
        switch (action.type) {
          case 'mode':
            deps.controller.setOptions({ trackingMode: action.value as TrackingMode });
            break;
          case 'calibrate':
            deps.calibrateWebcam();
            break;
          case 'toggle-hud':
            deps.setHudHidden(!deps.getHudHidden());
            break;
          case 'expression':
            deps.controller.applyExpressionPreset(String(action.value));
            break;
          case 'reset':
            deps.controller.resetParams();
            break;
          case 'tail-mode':
            deps.controller.setOptions({ tailMode: action.value as TailMotionMode });
            break;
          case 'tail-curl':
            deps.controller.setParams({ tailTipCurl: Number(action.value) });
            break;
          case 'tail-flip':
            deps.controller.flipTailTip();
            break;
          case 'tail-flick':
            deps.controller.triggerTailFlick();
            break;
          case 'camera': {
            const cam = action.value as { zoom: number; offsetY: number };
            deps.controller.setOptions({ cameraZoom: cam.zoom, cameraOffsetY: cam.offsetY });
            break;
          }
          case 'skin':
            void deps.controller.setSkin(String(action.value));
            break;
          case 'outfit':
            void deps.controller.setOutfit(String(action.value));
            break;
          case 'accessory': {
            const item = action.value as { id: string; visible: boolean };
            deps.controller.setAccessoryVisible(item.id, item.visible);
            break;
          }
          case 'overlay': {
            const item = action.value as { id: string; visible: boolean };
            deps.controller.setOverlayVisible(item.id, item.visible);
            break;
          }
          case 'switch': {
            const sw = action.value as { key: 'autoBreath' | 'autoBlink' | 'physicsEnabled'; value: boolean };
            deps.controller.setOptions({ [sw.key]: sw.value });
            break;
          }
          case 'toggle-ui':
            deps.setUiHidden(!deps.getUiHidden());
            break;
        }
      })
    : null;

  const onContextMenu = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.webcam-hud, .stage-ctx-menu')) return;
    e.preventDefault();
    // In desktop widget mode, use native OS popup menu so it floats cleanly outside tiny 140x200 windows!
    if (deps.desktop?.isDesktop) {
      deps.desktop.popupContextMenu(buildDesktopPayload());
      return;
    }
    anchorX = e.clientX;
    anchorY = e.clientY;
    isOpen = true;
    menu.hidden = false;
    deps.onOpenChange?.(true);
    render();
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!isOpen) return;
    if (menu.contains(e.target as Node)) return;
    close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isOpen && e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  const stopMenuEvent = (e: Event) => e.stopPropagation();

  deps.stageHost.addEventListener('contextmenu', onContextMenu);
  menu.addEventListener('pointerdown', stopMenuEvent);
  menu.addEventListener('wheel', stopMenuEvent);
  menu.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', close);

  return {
    destroy() {
      unsubMenuAction?.();
      deps.stageHost.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', close);
      menu.remove();
    },
  };
}
