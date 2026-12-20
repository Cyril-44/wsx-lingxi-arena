import { reactive } from 'vue';
import type { Mode } from '../../shared/protocol';
export const formats: Record<Mode, string> = { solo: '个人乱斗', bomb: '爆破', tower: '推塔', spy: '卧底', freight: '亡命快递' };
function load(key: string) {
  try {
    return localStorage.getItem('lx.' + key);
  } catch {
    return null;
  }
}
const mode = load('format') as Mode;
export const preferences = reactive({
  mode: Object.hasOwn(formats, mode) ? mode : 'solo',
  firstSide: [0, 1, 2].includes(Number(load('firstSide'))) ? Number(load('firstSide')) : 0,
  team: load('size') === '5' ? 5 : 3,
  spy: [5, 6, 7, 8, 9, 10].includes(Number(load('spySize'))) ? Number(load('spySize')) : 8,
  get size(): number {
    if (this.mode === 'freight') return 5;
    return this.mode === 'spy' ? this.spy : this.team;
  },
});
export function modeTitle(mode: Mode, n: number) {
  if (mode === 'freight') return '亡命快递 · 4/4/2';
  return mode === 'spy' ? n + ' 人卧底' : mode === 'solo' ? formats.solo : n + 'v' + n + ' ' + formats[mode];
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
