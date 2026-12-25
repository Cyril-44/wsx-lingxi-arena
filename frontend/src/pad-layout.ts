import { pads, type Pad, type TouchControls } from '../../shared/controls';
import { mobile, touchDevice } from './control-profile';

export const padLabels = {
  move: '移动',
  attack: '普攻',
  q: 'Q',
  e: 'E',
  r: 'R',
  t: '觉醒',
  dodge: '闪避',
  interact: '互动',
};
const selectors = {
  move: '#stick',
  attack: '[data-input=attack]',
  q: '[data-input=q]',
  e: '[data-input=e]',
  r: '[data-input=r]',
  t: '[data-input=t]',
  dodge: '[data-input=" "]',
  interact: '#interact',
};
// Default center offsets from the bottom right, in units of one skill button.
const anchors: Record<Pad, number[]> = {
  move: [0, 1.56],
  attack: [0.845, 0.945],
  q: [3.48, 0.59],
  e: [2.94, 1.66],
  r: [1.89, 2.39],
  t: [0.62, 2.5],
  dodge: [2.3, 0.5],
  interact: [3.5, 2.95],
};
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
export function layout(width: number, height: number, profile: TouchControls) {
  const portrait = height > width;
  const unit = portrait
    ? clamp(width * 0.125, 40, 60)
    : clamp(Math.min(width * 0.072, height * 0.14), 42, 74);
  const placed: Record<string, { x: number; y: number; r: number }> = {};
  for (const id of pads) {
    const pos = profile.layout[id];
    const diameter = id === 'move' ? 2.22 : id === 'attack' ? 1.45 : 1;
    const r = Math.max(36, (unit * diameter * (pos?.size ?? 100)) / 100) / 2;
    const [dx, dy] = anchors[id];
    const x =
      pos?.x !== undefined
        ? (width * pos.x) / 10000
        : id === 'move'
          ? unit * 1.11 + (portrait ? 0 : width * 0.04)
          : width - dx * unit;
    const y = pos?.y !== undefined ? (height * pos.y) / 10000 : height - dy * unit;
    placed[id] = { x: clamp(x, r, width - r), y: clamp(y, r, height - r), r };
  }
  return placed;
}

export function position(node: HTMLElement, { x, y, r }: { x: number; y: number; r: number }) {
  node.style.left = x - r + 'px';
  node.style.top = y - r + 'px';
  node.style.width = node.style.height = 2 * r + 'px';
  node.style.setProperty('--diameter', 2 * r + 'px');
}

export function initPads() {
  if (!touchDevice) return;
  const area = document.getElementById('touch')!;
  function update() {
    const { clientWidth: w, clientHeight: h } = area;
    if (!w || !h) return;
    const placed = layout(w, h, mobile);
    for (const id of pads) position(area.querySelector<HTMLElement>(selectors[id])!, placed[id]);
  }
  new ResizeObserver(update).observe(area);
  window.addEventListener('controls-changed', update);
  update();
}
