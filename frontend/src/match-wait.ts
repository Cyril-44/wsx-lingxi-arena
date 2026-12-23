import { matchWait } from '../../shared/protocol';
import { pref, save } from './preferences';
import './match-wait.css';

export const waitPicker = `
  <div class="matchWait">
    <div><label for="maxWait">最长匹配时间</label><small></small></div>
    <div class="countWheel" aria-hidden="true"><div></div></div>
    <input id="maxWait" type="range" min="${matchWait.min}" step="1" aria-orientation="vertical">
  </div>`;

// The range input holds the value sent to matchmaking. The reel previews its neighbors.
export function bindWait(input: HTMLInputElement, key: string) {
  const row = input.parentElement!;
  const wheel = row.querySelector<HTMLElement>('.countWheel')!;
  const reel = wheel.querySelector('div')!;
  const hint = row.querySelector('small')!;
  const { min, max } = matchWait;
  input.max = String(max);
  const saved = Number(pref(key, matchWait.default));
  input.valueAsNumber = Number.isInteger(saved) && saved >= min && saved <= max ? saved : matchWait.default;
  const values = Array.from({ length: max - min + 1 }, (_, i) => {
    const item = document.createElement('span');
    item.textContent = min + i + ' 秒';
    reel.append(item);
    return item;
  });

  function render() {
    const value = input.valueAsNumber;
    reel.style.transform = 'translateY(' + (1 + min - value) * 100 + '%)';
    values.forEach((el, i) => el.classList.toggle('selected', min + i === value));
    hint.textContent = min + '–' + max + ' 秒 · 满员提前开战';
    input.setAttribute('aria-valuetext', value + ' 秒，' + hint.textContent);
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
