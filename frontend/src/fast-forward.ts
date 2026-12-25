import './fast-forward.css';
import { touchDevice } from './control-profile';

const button = document.getElementById('fastHold')!;
const mist = document.getElementById('timeMist')!;
let pointer: number | undefined;
let since: number | undefined;
let current = 1;

button.onpointerdown = (e) => {
  if (pointer !== undefined || e.button !== 0) return;
  e.preventDefault();
  pointer = e.pointerId;
  button.setPointerCapture(pointer);
};
button.onpointercancel =
  button.onpointerup =
  button.onlostpointercapture =
    (e) => {
      if (e.pointerId === pointer) resetSpeed();
    };
button.oncontextmenu = (e) => e.preventDefault();

function display(speed: number) {
  if (current === speed) return;
  current = speed;
  mist.hidden = speed === 1;
  mist.textContent = '» ' + speed + '×';
  mist.style.setProperty('--intensity', String(speed / 10));
}
export function resetSpeed() {
  pointer = since = undefined;
  display(1);
}
export function localSpeed(now: number, enabled: boolean, keyboard: boolean) {
  const hide = !enabled || !touchDevice;
  if (button.hidden !== hide) button.hidden = hide;
  if (!enabled || (!keyboard && pointer === undefined)) resetSpeed();
  else {
    since ??= now;
    const elapsed = now - since;
    display(elapsed < 230 ? 1 : Math.min(10, 2 + Math.floor((elapsed - 230) / 450)));
  }
  return current;
}
