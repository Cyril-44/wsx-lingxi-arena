import {
  defaultKeyboard,
  defaultTouch,
  validControls,
  type Controls,
  type KeyboardControls,
  type TouchControls,
} from '../../shared/controls';
import { pref } from './preferences';

export const touchDevice = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
export const device = touchDevice ? 'touch' : 'keyboard';
const guestKey = 'lx.controls.' + device;
function guest() {
  try {
    const saved = JSON.parse(localStorage.getItem(guestKey) || 'null');
    if (validControls(saved) && saved.device === device) return saved;
    if (!touchDevice) {
      const old = { device, keys: JSON.parse(pref('bindings', 'null')), lens: pref('lensKey', 'Backquote') };
      if (validControls(old)) return old;
    }
  } catch {}
  return touchDevice ? defaultTouch() : defaultKeyboard();
}
export let keyboard: KeyboardControls = defaultKeyboard();
export let mobile: TouchControls = defaultTouch();
type Sync = (value: Controls) => Promise<void>;
let upload: Sync | undefined;
function apply(value: Controls) {
  if (value.device === 'touch') mobile = value;
  else keyboard = value;
  window.dispatchEvent(new Event('controls-changed'));
}
apply(guest());

export function loadControls(profiles?: Controls[], sync?: Sync) {
  upload = sync;
  const found = Array.isArray(profiles) && profiles.find((c) => validControls(c) && c.device === device);
  apply(found || (sync ? (touchDevice ? defaultTouch() : defaultKeyboard()) : guest()));
}

export function editControls() {
  const account = upload;
  return {
    target: account ? '保存到账号' : '保存到本机',
    async save(value: Controls) {
      if (account !== upload || !validControls(value) || value.device !== device)
        throw Error('账号或配置已变化，请重新打开设置。');
      if (account) await account(value);
      else {
        try {
          localStorage.setItem(guestKey, JSON.stringify(value));
        } catch {
          throw Error('无法保存，请允许本机存储。');
        }
      }
      if (account !== upload) throw Error('账号已变化，请重新打开设置。');
      apply(value);
    },
  };
}
