import { icon, type Icon } from './artwork';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(className: string, label: string, symbol?: Icon): HTMLButtonElement {
  const node = el('button', className);
  node.type = 'button';
  if (symbol) node.append(icon(symbol));
  node.append(label);
  return node;
}

export function iconButton(symbol: Icon, label: string): HTMLButtonElement {
  const node = button('sp-icon-button', '', symbol);
  node.setAttribute('aria-label', label);
  node.title = label;
  return node;
}

export function heading(label: string, symbol: Icon): HTMLHeadingElement {
  const title = el('h2', 'sp-heading');
  title.append(icon(symbol), label);
  return title;
}

export function pressed(node: HTMLButtonElement, active: boolean): void {
  const state = String(active);
  if (node.getAttribute('aria-pressed') !== state) node.setAttribute('aria-pressed', state);
}

export function toggle(label: string, onChange: (checked: boolean) => void, signal: AbortSignal) {
  const node = button('sp-toggle', label);
  node.setAttribute('role', 'switch');
  node.append(el('span', 'sp-switch'));
  node.addEventListener('click', () => onChange(node.getAttribute('aria-checked') !== 'true'), { signal });
  return {
    node,
    sync(value: boolean) {
      if (node.getAttribute('aria-checked') !== String(value)) node.setAttribute('aria-checked', String(value));
    },
  };
}

interface RangeSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue?: number;
  unit?: string;
}

export function slider(spec: RangeSpec, write: (value: number) => void, signal: AbortSignal) {
  const row = el('div', 'sp-slider');
  row.dataset.key = spec.key;
  const caption = el('div', 'sp-caption');
  const [label, extra] = spec.label.split(' (');
  const name = el('span', 'sp-label', label);
  if (extra) name.append(el('span', 'sp-qualifier', ` (${extra}`));
  const reading = el('span', 'sp-value');
  caption.append(name, reading);

  const range = el('input', 'sp-range');
  range.type = 'range';
  range.name = spec.key;
  range.setAttribute('aria-label', spec.label);
  range.min = String(spec.min);
  range.max = String(spec.max);
  range.step = String(spec.step);
  row.append(caption, range);

  let previous = '';
  function sync(value: number) {
    const text = value.toFixed(spec.step === 1 ? 0 : 2);
    if (text === previous) return;
    previous = text;
    if (range.valueAsNumber !== Number(text)) range.value = text;
    const fill = 100 * (range.valueAsNumber - spec.min) / (spec.max - spec.min);
    range.style.setProperty('--progress', `${fill}%`);
    reading.textContent = text + (spec.unit ?? '');
  }

  range.addEventListener('input', () => {
    sync(range.valueAsNumber);
    write(range.valueAsNumber);
  }, { signal });

  const initial = spec.defaultValue;
  if (initial !== undefined) {
    caption.title = `双击复位到 ${initial.toFixed(2)}`;
    caption.addEventListener('dblclick', () => write(initial), { signal });
  }
  return { row, sync };
}
