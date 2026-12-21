import { pref, save } from './preferences';
import './match-minimum.css';

export const minimumPicker = `
  <div class="minimum">
    <div><label for="minimum">开局最低真人数</label><small></small></div>
    <div class="countWheel" aria-hidden="true"><div></div></div>
    <input id="minimum" type="range" min="2" step="1" aria-orientation="vertical">
  </div>`;

// The range input holds the value sent to matchmaking. The reel previews its neighbors.
export function bindMinimum(input: HTMLInputElement, capacity: number, key: string) {
  const row = input.parentElement!;
  const wheel = row.querySelector<HTMLElement>('.countWheel')!;
  const reel = wheel.querySelector('div')!;
  const hint = row.querySelector('small')!;
  const min = Number(input.min);
  input.max = String(capacity);
  const saved = Number(pref(key, min));
  input.valueAsNumber = Number.isInteger(saved) && saved >= min && saved <= capacity ? saved : min;
  const values = Array.from({ length: capacity - min + 1 }, (_, i) => {
    const item = document.createElement('span');
    item.textContent = min + i + ' 人';
    reel.append(item);
    return item;
  });

  function render() {
    const value = input.valueAsNumber;
    reel.style.transform = 'translateY(' + (1 + min - value) * 100 + '%)';
    values.forEach((el, i) => el.classList.toggle('selected', min + i === value));
    hint.textContent = value === capacity ? '全真人' : '最多 ' + (capacity - value) + ' 名 AI 补位';
    input.setAttribute('aria-valuetext', value + ' 人，' + hint.textContent);
  }
  function change(value: number) {
    const previous = input.valueAsNumber;
    input.valueAsNumber = value;
    if (input.valueAsNumber !== previous) input.dispatchEvent(new Event('input'));
  }
  input.oninput = () => {
    render();
    save(key, input.value);
  };
  render();

  let lastWheel = -Infinity;
  row.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      if (e.timeStamp - lastWheel < 75) return;
      lastWheel = e.timeStamp;
      change(input.valueAsNumber + Math.sign(e.deltaY));
    },
    { passive: false },
  );

  let drag: { id: number; start: number; initial: number; step: number } | undefined;
  wheel.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    input.focus({ preventScroll: true });
    wheel.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, start: e.clientY, initial: input.valueAsNumber, step: wheel.clientHeight / 3 };
  };
  wheel.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    change(drag.initial + Math.round((drag.start - e.clientY) / drag.step));
  };
  wheel.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const { initial, start, step } = drag;
    drag = undefined;
    const dy = start - e.clientY;
    if (Math.abs(dy) < 6) {
      change(initial + Math.floor((start - wheel.getBoundingClientRect().top) / step) - 1);
    } else {
      change(initial + Math.round(dy / step));
    }
  };
  wheel.onpointercancel = wheel.onlostpointercapture = (e) => {
    if (drag?.id !== e.pointerId) return;
    change(drag.initial);
    drag = undefined;
  };
}
