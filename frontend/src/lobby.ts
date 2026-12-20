import { reactive } from 'vue';
import type { Mode } from '../../shared/protocol';
import { modeNames, isMode } from '../../shared/modes';
import { pref } from './preferences';

const mode = pref('format', '');
const firstSide = Number(pref('firstSide', 0));
const spy = Number(pref('spySize', 8));
export const preferences = reactive({
  mode: isMode(mode) ? mode : 'solo',
  firstSide: [0, 1, 2].includes(firstSide) ? firstSide : 0,
  team: pref('size', '3') === '5' ? 5 : 3,
  spy: [5, 6, 7, 8, 9, 10].includes(spy) ? spy : 8,
  get size(): number {
    if (this.mode === 'freight') return 5;
    return this.mode === 'spy' ? this.spy : this.team;
  },
});
export function modeTitle(mode: Mode, n: number) {
  if (mode === 'freight') return '亡命快递 · 4/4/2';
  return mode === 'spy' ? n + ' 人卧底' : mode === 'solo' ? modeNames.solo : n + 'v' + n + ' ' + modeNames[mode];
}

export const navigation = reactive({
  step: 'home' as 'home' | 'modes' | 'ready',
  multi: false,
  enter(multi: boolean) {
    this.multi = multi;
    this.step = 'modes';
  },
  back() {
    this.step = this.step === 'ready' ? 'modes' : 'home';
  },
});
