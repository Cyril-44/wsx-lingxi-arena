import { defaultTouch, pads, minSize, maxSize, type Pad } from '../../shared/controls';
import { editControls, mobile } from './control-profile';
import { clamp, layout, padLabels, position } from './pad-layout';
import './touch-settings.css';

export function touchSettings() {
  return `<div id="padEditor">
    <div class="padBar"><strong>摇杆布局</strong><small role="status"></small>
      <button id="resetPads">恢复默认</button><button id="discardPads">舍弃</button>
      <button id="savePads">保存</button></div>
    <div class="padArea">${pads.map((id) => '<button class="padHandle" data-pad="' + id + '">' + padLabels[id] + '</button>').join('')}
      <label id="padScale"><span></span><input id="padSize" aria-label="选中控件大小" type="range"
        min="${minSize}" max="${maxSize}" step="1"><output></output></label>
    </div>
  </div>`;
}

export function bindPads(exit: () => void) {
  const root = document.querySelector<HTMLElement>('#padEditor')!;
  const area = root.querySelector<HTMLElement>('.padArea')!;
  const scale = root.querySelector<HTMLElement>('#padScale')!;
  const size = scale.querySelector('input')!;
  const note = root.querySelector('small')!;
  const editor = editControls();
  let draft = structuredClone(mobile);
  const nodes = pads.map(
    (id) => [id, area.querySelector<HTMLButtonElement>('[data-pad=' + id + ']')!] as const,
  );
  let selected: Pad = 'move';
  let drag: { id: number; x: number; y: number; pad: Pad } | undefined;
  const instruction = '拖动定位 · 点选调大小';
  note.textContent = instruction;
  function render() {
    const w = area.clientWidth,
      h = area.clientHeight;
    const placed = layout(w, h, draft);
    for (const [id, node] of nodes) {
      position(node, placed[id]);
      node.setAttribute('aria-pressed', String(selected === id));
    }
    const n = draft.layout[selected]?.size ?? 100;
    size.value = String(n);
    scale.querySelector('span')!.textContent = padLabels[selected];
    scale.querySelector('output')!.textContent = n + '%';
    const { x, y, r } = placed[selected];
    scale.hidden = !!drag;
    if (!drag && !size.matches(':active')) {
      // Prefer the nearest free space without covering the next button to tap.
      const sw = scale.offsetWidth,
        sh = scale.offsetHeight;
      const candidates = [
        [x - sw / 2, y - r - sh - 12],
        [x - sw / 2, y + r + 12],
        [x - r - sw - 12, y - sh / 2],
        [x + r + 12, y - sh / 2],
      ];
      for (let t = 0; t <= h - sh; t += 20) candidates.push([x - sw / 2, t]);
      let best = Infinity;
      for (const [left, top] of candidates) {
        const l = clamp(left, 0, w - sw),
          t = clamp(top, 0, h - sh);
        let score = Math.hypot(l + sw / 2 - x, t + sh / 2 - y);
        for (const id of pads) {
          const p = placed[id];
          const d = Math.hypot(p.x - clamp(p.x, l, l + sw), p.y - clamp(p.y, t, t + sh));
          if (d < p.r + 6) score += id === selected ? 10000 : 1000;
        }
        if (score < best) {
          scale.style.left = l + 'px';
          scale.style.top = t + 'px';
          best = score;
        }
      }
    }
  }
  for (const [pad, node] of nodes) {
    node.onpointerdown = (e) => {
      if (drag || !e.isPrimary || e.button !== 0) return;
      selected = pad;
      const rect = node.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        pad,
        x: e.clientX - rect.left - rect.width / 2,
        y: e.clientY - rect.top - rect.height / 2,
      };
      node.setPointerCapture(e.pointerId);
      render();
    };
    node.onpointermove = (e) => {
      if (drag?.id !== e.pointerId || drag.pad !== pad) return;
      const rect = area.getBoundingClientRect();
      const r = node.offsetWidth / 2;
      const fraction = (v: number, extent: number) => Math.round((clamp(v, r, extent - r) * 10000) / extent);
      draft.layout[pad] = {
        size: draft.layout[pad]?.size ?? 100,
        x: fraction(e.clientX - rect.left - drag.x, rect.width),
        y: fraction(e.clientY - rect.top - drag.y, rect.height),
      };
      note.textContent = instruction;
      render();
    };
    node.onlostpointercapture =
      node.onpointerup =
      node.onpointercancel =
        (e) => {
          if (drag?.id !== e.pointerId) return;
          drag = undefined;
          render();
        };
    node.onclick = () => {
      selected = pad;
      render();
    };
  }
  size.onchange = render;
  size.oninput = () => {
    draft.layout[selected] = { ...draft.layout[selected], size: size.valueAsNumber };
    note.textContent = instruction;
    render();
  };
  root.querySelector<HTMLButtonElement>('#resetPads')!.onclick = () => {
    draft = defaultTouch();
    note.textContent = '已重置，保存后生效';
    render();
  };
  root.querySelector<HTMLButtonElement>('#discardPads')!.onclick = exit;
  const submit = root.querySelector<HTMLButtonElement>('#savePads')!;
  submit.title = editor.target;
  submit.onclick = async () => {
    const placed = layout(area.clientWidth, area.clientHeight, draft);
    for (const [i, id] of pads.entries())
      for (const other of pads.slice(i + 1)) {
        const a = placed[id],
          b = placed[other];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 0.78 * (a.r + b.r)) {
          note.textContent = padLabels[id] + '与' + padLabels[other] + '重叠，请移开';
          return;
        }
      }
    root.inert = true;
    note.textContent = '保存中…';
    try {
      await editor.save(draft);
      if (root.isConnected) exit();
    } catch (e) {
      root.inert = false;
      note.textContent = e instanceof Error ? e.message : '保存失败，请重试';
    }
  };
  const observer = new ResizeObserver(render);
  observer.observe(area);
  render();
  return () => observer.disconnect();
}
