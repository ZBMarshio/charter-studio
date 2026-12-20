import {
  AVATAR_PARAM_SPECS, DEFAULT_AVATAR_PARAMS, DEFAULT_EXPRESSION_PRESETS, TAIL_MOTION_MODES,
  type AvatarParams, type AvatarStageController, type ParamGroup,
  type StageBackgroundMode, type StageOptions, type TrackingMode,
} from '../shared/types';
import { emblem, expression, framing, icon } from './artwork';
import { button, el, heading, iconButton, pressed, slider, toggle } from './controls';
import { PivotEditor } from './PivotEditor';

const TABS = [
  ['control', '操控'], ['stage', '舞台'], ['pivot', '支点'],
] as const;
type Tab = typeof TABS[number][0];
const MODES: Record<TrackingMode, string> = {
  manual: '手动滑块', mouse: '鼠标跟随', webcam: '摄像头面捕',
};
const GROUPS: [ParamGroup, string][] = [
  ['pose', '头身姿态'], ['eyes', '眉眼与视线'], ['mouth', '嘴部与小虎牙'], ['extras', '猫耳、腮红与猫尾'],
];
const SHOTS = [
  ['全身构图', 0.94, 0], ['半身展示', 1.72, 385], ['脸部特写', 2.35, 660],
] as const;
const BACKGROUNDS: [StageBackgroundMode, string][] = [
  ['studio', '画室白'], ['dark', '深暮暗夜'], ['greenscreen', 'OBS 绿幕'], ['transparent', '透明棋盘'],
];
const SWITCHES = [
  ['headPoseCalibrationEnabled', '头部转向校正'],
  ['autoBreath', '自然呼吸'], ['autoBlink', '自动眨眼'], ['physicsEnabled', '二阶弹簧物理'],
] as const;
const PRESETS = DEFAULT_EXPRESSION_PRESETS.map(preset => ({
  ...preset, params: { ...DEFAULT_AVATAR_PARAMS, ...preset.params },
}));

let instance = 0;

export class StudioPanel {
  private readonly panel = el('aside', 'sp-panel');
  private readonly expand = iconButton('expand', '展开侧边栏');
  private readonly badge = el('span', 'sp-badge');
  private readonly tabs = new Map<Tab, HTMLButtonElement>();
  private readonly pages: Record<Tab, HTMLElement>;
  private readonly pivot: PivotEditor;
  private readonly params = new Map<keyof AvatarParams, ReturnType<typeof slider>>();
  private readonly optionViews: ((options: StageOptions) => void)[] = [];
  private readonly presets = new Map<string, HTMLButtonElement>();
  private readonly curls = new Map<number, HTMLButtonElement>();
  private readonly events = new AbortController();
  private readonly unsubscribe: () => void;
  private tab: Tab = 'control';
  private animation = 0;
  private poll = 0;
  private rigFrame = 0;
  private applying?: string;

  constructor(container: HTMLElement, private readonly controller: AvatarStageController) {
    const prefix = `charter-studio-${++instance}`;
    this.pivot = new PivotEditor(controller, this.events.signal);
    this.pages = { control: this.controls(), stage: this.stage(), pivot: this.pivot.node };
    this.panel.id = prefix;
    this.panel.setAttribute('aria-label', 'CHARTER · STUDIO');
    this.panel.append(this.header(), this.tabBar(prefix), ...Object.values(this.pages), this.shortcuts());
    this.expand.classList.add('sp-expand');
    this.expand.setAttribute('aria-controls', prefix);
    this.expand.hidden = true;
    this.onClick(this.expand, () => this.collapse(false));
    container.replaceChildren(this.panel, this.expand);
    this.select('control');
    this.pivot.refresh();
    this.renderOptions(controller.getOptions());
    this.unsubscribe = controller.subscribe((params, options) => {
      this.renderParams(params, options);
      this.renderOptions(options);
      if (this.tab === 'pivot' && !this.panel.hidden && !this.rigFrame) {
        this.rigFrame = requestAnimationFrame(() => {
          this.rigFrame = 0;
          this.pivot.refresh();
        });
      }
      this.followAnimation(options);
    });
    window.addEventListener('keydown', this.onShortcut, { signal: this.events.signal });
    // Pixi resizes to its host on window resize, including when this dock takes up space.
    window.dispatchEvent(new Event('resize'));
  }

  destroy(): void {
    if (this.events.signal.aborted) return;
    this.events.abort();
    this.unsubscribe();
    this.stopPreset();
    cancelAnimationFrame(this.poll);
    cancelAnimationFrame(this.rigFrame);
    this.panel.remove();
    this.expand.remove();
    window.dispatchEvent(new Event('resize'));
  }

  private onClick(node: HTMLElement, action: () => void) {
    node.addEventListener('click', action, { signal: this.events.signal });
  }

  private header() {
    const header = el('header', 'sp-header');
    const brand = el('strong', 'sp-brand', 'CHARTER · STUDIO');
    const reset = iconButton('reset', '一键复位 (R)');
    reset.setAttribute('aria-keyshortcuts', 'R');
    this.onClick(reset, () => this.reset());
    const fold = iconButton('fold', '收起侧边栏');
    this.onClick(fold, () => this.collapse(true));
    header.append(emblem(), brand, this.badge, reset, fold);
    this.optionViews.push(({ trackingMode }) => {
      const mode = MODES[trackingMode];
      if (this.badge.textContent !== mode) this.badge.textContent = mode;
    });
    return header;
  }

  private collapse(hidden: boolean) {
    this.panel.hidden = hidden;
    this.expand.hidden = !hidden;
    if (hidden) {
      this.expand.focus({ preventScroll: true });
      this.followAnimation(this.controller.getOptions());
    } else {
      this.select(this.tab);
      this.tabs.get(this.tab)?.focus({ preventScroll: true });
    }
    window.dispatchEvent(new Event('resize'));
  }

  private tabBar(prefix: string) {
    const bar = el('nav', 'sp-tabs');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', '画室工具');
    for (const [key, label] of TABS) {
      const tab = button('sp-tab', label, key);
      const page = this.pages[key];
      tab.id = `${prefix}-${key}`;
      page.id = `${tab.id}-view`;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', page.id);
      page.setAttribute('role', 'tabpanel');
      page.setAttribute('aria-labelledby', tab.id);
      this.onClick(tab, () => this.select(key));
      this.tabs.set(key, tab);
      bar.append(tab);
    }
    bar.addEventListener('keydown', event => {
      const index = TABS.findIndex(([key]) => this.tab === key);
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: TABS.length - 1 };
      if (!Object.hasOwn(next, event.key)) return;
      event.preventDefault();
      const key = TABS[(next[event.key as keyof typeof next] + TABS.length) % TABS.length][0];
      this.select(key);
      this.tabs.get(key)?.focus();
    }, { signal: this.events.signal });
    return bar;
  }

  private select(tab: Tab) {
    this.tab = tab;
    for (const [key, item] of this.tabs) {
      item.setAttribute('aria-selected', String(key === tab));
      item.tabIndex = key === tab ? 0 : -1;
      this.pages[key].hidden = key !== tab;
    }
    if (tab === 'pivot') this.pivot.refresh();
    const options = this.controller.getOptions();
    this.renderParams(this.controller.getParams(), options);
    this.followAnimation(options);
  }

  private controls() {
    const page = el('section', 'sp-page sp-scroll');
    const modes = el('div', 'sp-segments');
    modes.setAttribute('aria-label', '驱动模式');
    modes.setAttribute('role', 'group');
    for (const mode of Object.keys(MODES) as TrackingMode[]) {
      const choice = button('sp-mode', MODES[mode]);
      this.onClick(choice, () => {
        this.stopPreset();
        this.controller.setOptions({ trackingMode: mode });
      });
      this.optionViews.push(options => pressed(choice, options.trackingMode === mode));
      modes.append(choice);
    }
    const cameraNote = el('p', 'sp-note sp-webcam', '等待阶段二摄像头模块接入，当前可先使用手动/鼠标模式');
    this.optionViews.push(options => { cameraNote.hidden = options.trackingMode !== 'webcam'; });
    page.append(modes, cameraNote);

    const presetGrid = el('div', 'sp-presets');
    for (const preset of PRESETS) {
      const tile = button('sp-preset', '');
      tile.setAttribute('aria-label', preset.name);
      tile.setAttribute('aria-keyshortcuts', preset.hotkey);
      tile.title = `${preset.name} (${preset.hotkey})`;
      tile.append(el('kbd', '', preset.hotkey), expression(preset.id), el('span', '', preset.name));
      this.onClick(tile, () => this.applyPreset(preset));
      this.presets.set(preset.id, tile);
      presetGrid.append(tile);
    }
    page.append(heading('表情预设', 'spark'), presetGrid);

    for (const [group, title] of GROUPS) {
      const card = el('details', 'sp-card sp-group');
      card.open = group === 'pose' || group === 'eyes';
      const summary = el('summary', 'sp-heading');
      summary.append(icon(group), title, icon('chevron'));
      const sliders = el('div', 'sp-rows');
      if (group === 'extras') sliders.append(this.tailControls());
      for (const spec of AVATAR_PARAM_SPECS.filter(spec => spec.group === group)) {
        const control = slider(spec, value => {
          if (this.animation) this.stopPreset();
          const options = this.controller.getOptions();
          const independent = spec.key === 'tailSwing' || spec.key === 'tailTipCurl' || spec.key === 'breath';
          if (!independent && options.trackingMode !== 'manual') this.controller.setOptions({ trackingMode: 'manual' });
          if (spec.key === 'breath' && options.autoBreath) this.controller.setOptions({ autoBreath: false });
          this.controller.setParams({ [spec.key]: value });
        }, this.events.signal);
        this.params.set(spec.key, control);
        sliders.append(control.row);
      }
      card.append(summary, sliders);
      page.append(card);
    }
    page.append(el('p', 'sp-note sp-tip', '双击参数名或数值，单独复位该项。'));
    return page;
  }

  private tailControls() {
    const section = el('section', 'sp-tail');
    const modes = el('div', 'sp-tail-row');
    const actions = el('div', 'sp-tail-row sp-tail-actions');
    for (const { id, label } of TAIL_MOTION_MODES) {
      const chip = button('sp-chip', label);
      this.onClick(chip, () => this.controller.setOptions({ tailMode: id }));
      this.optionViews.push(options => pressed(chip, options.tailMode === id));
      modes.append(chip);
    }
    for (const [tailTipCurl, label] of [[1, '尾尖卷起'], [0, '自然舒展']] as const) {
      const chip = button('sp-chip', label);
      this.onClick(chip, () => {
        if (this.animation) this.stopPreset();
        this.controller.setParams({ tailTipCurl });
      });
      this.curls.set(tailTipCurl, chip);
      actions.append(chip);
    }
    const flick = button('sp-chip', '轻甩一下');
    this.onClick(flick, () => this.controller.triggerTailFlick());
    actions.append(flick);
    section.append(el('strong', '', '猫尾动态'), modes, actions);
    return section;
  }

  private stage() {
    const page = el('section', 'sp-page sp-scroll');

    // Dynamic wardrobe card (Skins / Outfits / Accessories / Overlays from avatar_manifest.json)
    const wardrobeCard = el('section', 'sp-card sp-section sp-wardrobe');
    const wardrobeBody = el('div', 'sp-wardrobe-body');
    wardrobeCard.append(heading('形态与装扮', 'spark'), wardrobeBody);

    const renderWardrobe = () => {
      const manifest = this.controller.getManifest();
      const state = this.controller.getWardrobeState();
      const skin = manifest?.skins.find(item => item.id === state.skinId) ?? manifest?.skins[0];
      const hasSkins = (manifest?.skins.length ?? 0) > 1;
      const hasOutfits = (skin?.outfits?.length ?? 0) > 1;
      const accessories = skin?.accessories ?? [];
      const overlays = skin?.overlays ?? [];
      const anyControls = hasSkins || hasOutfits || accessories.length > 0 || overlays.length > 0;
      wardrobeCard.hidden = !anyControls;
      if (!anyControls) return;

      wardrobeBody.replaceChildren();
      const addGroup = (label: string, items: HTMLElement[]) => {
        const block = el('div', 'sp-wardrobe-group');
        block.append(el('span', 'sp-wardrobe-label', label));
        const row = el('div', 'sp-wardrobe-chips');
        row.append(...items);
        block.append(row);
        wardrobeBody.append(block);
      };

      if (hasSkins && manifest) {
        addGroup('角色形态', manifest.skins.map(item => {
          const btn = button('sp-chip', item.name);
          pressed(btn, item.id === state.skinId);
          this.onClick(btn, () => { void this.controller.setSkin(item.id); });
          return btn;
        }));
      }
      if (hasOutfits && skin?.outfits) {
        addGroup('服装槽位', skin.outfits.map(item => {
          const btn = button('sp-chip', item.name);
          pressed(btn, item.id === state.outfitId);
          this.onClick(btn, () => { void this.controller.setOutfit(item.id); });
          return btn;
        }));
      }
      if (accessories.length > 0) {
        addGroup('独立配饰', accessories.map(item => {
          const on = state.accessories[item.id] ?? item.defaultVisible;
          const btn = button('sp-chip', item.name);
          pressed(btn, on);
          this.onClick(btn, () => this.controller.setAccessoryVisible(item.id, !on));
          return btn;
        }));
      }
      if (overlays.length > 0) {
        addGroup('表情贴图', overlays.map(item => {
          const on = state.overlays[item.id] ?? item.defaultVisible ?? false;
          const btn = button('sp-chip', item.name);
          pressed(btn, on);
          this.onClick(btn, () => this.controller.setOverlayVisible(item.id, !on));
          return btn;
        }));
      }
    };
    this.optionViews.push(() => renderWardrobe());

    const camera = el('section', 'sp-card sp-section');
    const shots = el('div', 'sp-shots');
    let lastShotSignature = '';
    const renderShots = (options: StageOptions) => {
      const presets = this.controller.getCameraPresets();
      const sig = presets.map(p => `${p.id}:${p.zoom}:${p.offsetY}`).join('|');
      if (sig !== lastShotSignature) {
        lastShotSignature = sig;
        shots.replaceChildren();
        presets.forEach((preset, index) => {
          const shot = button('sp-shot', preset.name);
          shot.dataset.shotId = preset.id;
          shot.prepend(framing(Math.min(index, 2)));
          this.onClick(shot, () =>
            this.controller.setOptions({ cameraZoom: preset.zoom, cameraOffsetY: preset.offsetY }));
          shots.append(shot);
        });
      }
      presets.forEach((preset, index) => {
        const node = shots.children[index] as HTMLButtonElement | undefined;
        if (node) {
          pressed(node, Math.abs(options.cameraZoom - preset.zoom) < 0.02 &&
            Math.abs(options.cameraOffsetY - preset.offsetY) < 4);
        }
      });
    };
    const zoom = slider({ key: 'cameraZoom', label: '镜头缩放', min: 0.6, max: 2.5, step: 0.01, unit: '×' },
      cameraZoom => this.controller.setOptions({ cameraZoom }), this.events.signal);
    const pan = slider({ key: 'cameraOffsetY', label: '垂直偏移', min: -400, max: 900, step: 1, unit: ' px' },
      cameraOffsetY => this.controller.setOptions({ cameraOffsetY }), this.events.signal);
    const hint = el('p', 'sp-note sp-camera-tip', '脸部偏高时，按住画布向下拖动调整构图。');
    this.optionViews.push(options => {
      renderShots(options);
      zoom.sync(options.cameraZoom);
      pan.sync(options.cameraOffsetY);
      hint.hidden = options.cameraZoom < SHOTS[2][1];
    });
    camera.append(heading('镜头景别', 'camera'), shots, zoom.row, pan.row, hint);

    const backgrounds = el('section', 'sp-card sp-section');
    const swatches = el('div', 'sp-swatches');
    for (const [backgroundMode, name] of BACKGROUNDS) {
      const choice = button('sp-background', name);
      const color = el('span', `sp-swatch sp-${backgroundMode}`);
      color.append(icon('check'));
      choice.prepend(color);
      this.onClick(choice, () => this.controller.setOptions({ backgroundMode }));
      this.optionViews.push(options => pressed(choice, options.backgroundMode === backgroundMode));
      swatches.append(choice);
    }
    backgrounds.append(heading('画布背景', 'backdrop'), swatches);

    const motion = el('section', 'sp-card sp-section sp-motion');
    motion.append(heading('自然动态', 'activity'));
    for (const [key, label] of SWITCHES) {
      const control = toggle(label, value => this.controller.setOptions({ [key]: value }), this.events.signal);
      this.optionViews.push(options => control.sync(options[key]));
      motion.append(control.node);
    }
    page.append(wardrobeCard, camera, backgrounds, motion);
    return page;
  }

  private shortcuts() {
    const bar = el('footer', 'sp-shortcuts');
    const reset = button('sp-shortcut', '复位');
    reset.prepend(el('kbd', '', 'R'));
    this.onClick(reset, () => this.reset());
    const motion = button('sp-shortcut', '呼吸眨眼');
    motion.prepend(el('kbd', '', 'Space'));
    motion.setAttribute('aria-keyshortcuts', 'Space');
    this.onClick(motion, () => this.toggleIdle());
    this.optionViews.push(({ autoBreath, autoBlink }) => {
      const state = autoBlink === autoBreath ? String(autoBlink) : 'mixed';
      if (motion.getAttribute('aria-pressed') !== state) motion.setAttribute('aria-pressed', state);
    });
    const clean = button('sp-shortcut', '隐藏界面');
    clean.prepend(el('kbd', '', 'H'));
    clean.setAttribute('aria-keyshortcuts', 'H');
    this.onClick(clean, () => window.dispatchEvent(new CustomEvent('charter:toggle-ui')));
    bar.append(reset, motion, clean);
    return bar;
  }

  private toggleIdle() {
    const { autoBreath, autoBlink } = this.controller.getOptions();
    const both = !(autoBreath && autoBlink);
    this.controller.setOptions({ autoBreath: both, autoBlink: both });
  }

  private reset() {
    this.stopPreset();
    this.controller.resetParams();
  }

  private readonly onShortcut = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest('input:not([type="range"]), textarea, select, [role="textbox"]'))) return;
    const preset = PRESETS.find(item => item.hotkey === event.key);
    const key = event.key.toLowerCase();
    if (!preset && key !== 'r' && key !== ' ') return;
    event.preventDefault();
    if (event.repeat) return;
    if (preset) this.applyPreset(preset);
    else if (key === 'r') this.reset();
    else this.toggleIdle();
  };

  private stopPreset() {
    cancelAnimationFrame(this.animation);
    this.animation = 0;
    this.applying = undefined;
  }

  private applyPreset(preset: typeof PRESETS[number]) {
    this.stopPreset();
    const from = this.controller.getParams();
    const target = preset.params;
    if (this.controller.getOptions().trackingMode !== 'manual') {
      this.controller.setOptions({ trackingMode: 'manual' });
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.controller.setParams(target);
      return;
    }
    this.applying = preset.id;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 180));
      if (t === 1) {
        this.applying = undefined;
        this.animation = 0;
        this.controller.setParams(target);
        return;
      }
      const progress = t * t * (3 - 2 * t);
      const next = { ...from };
      for (const { key } of AVATAR_PARAM_SPECS) next[key] += (target[key] - from[key]) * progress;
      this.controller.setParams(next);
      this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  private renderOptions(options: StageOptions) {
    for (const sync of this.optionViews) sync(options);
    this.pivot.syncOverlay(options.showPivotDebugger);
  }

  private renderParams(params: AvatarParams, options: StageOptions) {
    if (this.panel.hidden || this.tab !== 'control') return;
    for (const [key, control] of this.params) control.sync(params[key]);
    for (const [value, chip] of this.curls) pressed(chip, Math.abs(params.tailTipCurl - value) < 0.04);
    const current = this.applying ?? PRESETS.find(preset => AVATAR_PARAM_SPECS.every(({ key }) =>
      (key === 'breath' && options.autoBreath) || Math.abs(preset.params[key] - params[key]) < 0.005,
    ))?.id;
    for (const [id, tile] of this.presets) pressed(tile, id === current);
  }

  private followAnimation(options: StageOptions) {
    // The stage also mutates pose and breath between subscription notifications.
    const live = options.autoBreath || options.autoBlink || options.trackingMode !== 'manual';
    if (this.panel.hidden || this.tab !== 'control' || !live) {
      cancelAnimationFrame(this.poll);
      this.poll = 0;
    } else if (!this.poll) {
      this.poll = requestAnimationFrame(() => {
        this.poll = 0;
        const current = this.controller.getOptions();
        this.renderParams(this.controller.getParams(), current);
        this.followAnimation(current);
      });
    }
  }
}
