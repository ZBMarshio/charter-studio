import type { AvatarStageController, LayerConfig, Vec2 } from '../shared/types';
import { button, el, heading, toggle } from './controls';

function makeRow(layer: LayerConfig) {
  const node = el('article', 'sp-card sp-layer');
  node.dataset.layer = layer.id;
  const title = el('div', 'sp-layer-title');
  const name = el('strong');
  const id = el('code', '', layer.id);
  const z = el('span', 'sp-depth');
  const bone = el('span', 'sp-bone');
  title.append(name, id, z);
  const fields = el('div', 'sp-fields');

  function coordinate(axis: keyof Vec2) {
    const label = el('label', 'sp-field', `Pivot ${axis.toUpperCase()}`);
    const field = el('input');
    field.type = 'number';
    field.step = '1';
    field.dataset.axis = axis;
    field.setAttribute('aria-label', `${layer.id} Pivot ${axis.toUpperCase()}`);
    label.append(field);
    fields.append(label);
    return field;
  }
  const x = coordinate('x');
  const y = coordinate('y');
  node.append(title, bone, fields);

  function sync(next: LayerConfig) {
    if (name.textContent !== next.name) name.textContent = next.name;
    const depth = `Z ${next.zIndex}`;
    if (z.textContent !== depth) z.textContent = depth;
    const parent = `挂载骨骼 · ${next.parent}`;
    if (bone.textContent !== parent) bone.textContent = parent;
    // Preserve the caret, an unfinished minus sign, and decimals while typing.
    for (const field of [x, y]) {
      const value = field === x ? next.pivot.x : next.pivot.y;
      if (document.activeElement !== field && field.valueAsNumber !== value) {
        field.value = String(value);
      }
    }
  }
  return { node, sync };
}

export class PivotEditor {
  readonly node = el('section', 'sp-page sp-pivots');
  private readonly rows = new Map<string, ReturnType<typeof makeRow>>();
  private readonly list = el('div', 'sp-layer-list');
  private readonly count = el('span', 'sp-count');
  private readonly empty = el('p', 'sp-empty', '暂无图层，载入角色配置后将自动显示支点。');
  private readonly copy = button('sp-export sp-primary', '复制 pivot_overrides.json', 'copy');
  private readonly download = button('sp-export', '下载 rig_config.json', 'download');
  private readonly status = el('div', 'sp-notice');
  private readonly overlay;
  private timeout = 0;
  private downloadURL?: string;

  constructor(private controller: AvatarStageController, private signal: AbortSignal) {
    const header = el('div', 'sp-card sp-pivot-header');
    this.overlay = toggle('显示画布支点叠加层', showPivotDebugger => {
      controller.setOptions({ showPivotDebugger });
    }, signal);
    header.append(this.overlay.node, el('p', 'sp-note', '拖动画布上的支点，或直接输入像素坐标。'));
    const label = heading('图层支点', 'layers');
    label.append(this.count);
    const body = el('div', 'sp-scroll');
    body.append(header, label, this.empty, this.list);
    const actions = el('div', 'sp-exports');
    this.status.setAttribute('role', 'status');
    actions.append(this.status, this.copy, this.download);
    this.node.append(body, actions);

    this.list.addEventListener('input', event => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement) || !Number.isFinite(field.valueAsNumber)) return;
      const id = field.closest<HTMLElement>('[data-layer]')?.dataset.layer;
      const axis = field.dataset.axis;
      const layer = controller.getRigConfig()?.layers.find(item => item.id === id);
      if (!layer || (axis !== 'x' && axis !== 'y')) return;
      controller.updateLayerPivot(layer.id, { ...layer.pivot, [axis]: field.valueAsNumber });
    }, { signal });
    this.list.addEventListener('focusout', () => this.refresh(), { signal });
    this.list.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.target.blur();
    }, { signal });
    this.copy.addEventListener('click', () => void this.copyOverrides(), { signal });
    this.download.addEventListener('click', () => this.downloadRig(), { signal });
    signal.addEventListener('abort', () => {
      window.clearTimeout(this.timeout);
      if (this.downloadURL) URL.revokeObjectURL(this.downloadURL);
    }, { once: true });
  }

  syncOverlay(visible: boolean) {
    this.overlay.sync(visible);
  }

  refresh() {
    const rig = this.controller.getRigConfig();
    const layers = rig?.layers ?? [];
    const empty = layers.length === 0;
    if (this.copy.disabled !== empty) this.copy.disabled = empty;
    if (this.download.disabled !== !rig) this.download.disabled = !rig;
    if (this.empty.hidden === empty) this.empty.hidden = !empty;
    const count = `${layers.length} 层`;
    if (this.count.textContent !== count) this.count.textContent = count;

    // The controller returns a fresh deep copy. Only reconcile changed rows, by id.
    const ids = new Set(layers.map(layer => layer.id));
    for (const [id, row] of this.rows) {
      if (!ids.has(id)) {
        row.node.remove();
        this.rows.delete(id);
      }
    }
    layers.forEach((layer, index) => {
      const row = this.rows.get(layer.id) ?? makeRow(layer);
      this.rows.set(layer.id, row);
      row.sync(layer);
      const current = this.list.children.item(index);
      if (current !== row.node) this.list.insertBefore(row.node, current);
    });
  }

  private notify(message: string) {
    if (this.signal.aborted) return;
    this.status.textContent = message;
    window.clearTimeout(this.timeout);
    this.timeout = window.setTimeout(() => { this.status.textContent = ''; }, 2400);
  }

  private async copyOverrides() {
    const layers = this.controller.getRigConfig()?.layers;
    if (!layers?.length) return;
    const points = Object.fromEntries(layers.map(({ id, pivot }) => [id, { x: pivot.x, y: pivot.y }]));
    const json = JSON.stringify(points, null, 2);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        // Local HTTP previews on a LAN may not expose the async clipboard API.
        const text = el('textarea', 'sp-clipboard');
        text.value = json;
        this.node.append(text);
        try {
          text.select();
          if (!document.execCommand('copy')) throw new Error('Copy failed');
        } finally {
          text.remove();
          this.copy.focus();
        }
      }
      this.notify(`已复制 ${layers.length} 个图层的支点`);
    } catch {
      this.notify('复制失败，请检查浏览器剪贴板权限。');
    }
  }

  private downloadRig() {
    const json = this.controller.exportRigConfigJson();
    const file = new Blob([json], { type: 'application/json;charset=utf-8' });
    if (this.downloadURL) URL.revokeObjectURL(this.downloadURL);
    this.downloadURL = URL.createObjectURL(file);
    const link = el('a');
    link.href = this.downloadURL;
    link.download = 'rig_config.json';
    link.click();
  }
}
