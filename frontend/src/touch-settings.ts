import { pref, save } from './preferences';

export const touchDevice = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
const controls = [
  ['moveSize', '移动摇杆', 80, 115, 100],
  ['attackSize', '攻击与技能', 85, 110, 100],
  ['padLift', '底部留白', 0, 6, 0],
] as const;

function apply([key, , min, max, initial]: (typeof controls)[number], value = Number(pref(key, initial))) {
  const n = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : initial;
  document.documentElement.style.setProperty('--' + key, String(n / 100));
  return n;
}
if (touchDevice) for (const c of controls) apply(c);

export function touchSettings() {
  return (
    `<div class="padPreview" aria-hidden="true"><i>移动</i><b>攻击<span>Q</span><span>E</span><span>R</span></b></div>
  ` +
    controls
      .map((c) => {
        const [key, label, min, max] = c;
        const n = apply(c);
        return `<label class="settingRow">${label}<input id="${key}" type="range" min="${min}" max="${max}" value="${n}"><output>${n}%</output></label>`;
      })
      .join('') +
    '<button id="resetPads" class="secondary">恢复默认</button>'
  );
}
export function bindPads() {
  const reset = document.getElementById('resetPads')!;
  for (const c of controls) {
    const input = document.getElementById(c[0]) as HTMLInputElement;
    const update = () => {
      const n = apply(c, input.valueAsNumber);
      input.nextElementSibling!.textContent = n + '%';
      save(c[0], n);
    };
    input.oninput = update;
    reset.addEventListener('click', () => {
      input.valueAsNumber = c[4];
      update();
    });
  }
}
