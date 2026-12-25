import { reactive, watch } from 'vue';
import type { Mode } from '../../shared/protocol';
import { modeNames, isMode } from '../../shared/modes';
import { directory } from './directory';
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
    if(this.mode==='gift')return 4;
    if (this.mode === 'duel') return 2;
    if (this.mode === 'freight') return 5;
    return this.mode === 'spy' ? this.spy : this.team;
  },
});
export function modeTitle(mode: Mode, n: number) {
  if (mode === 'duel') return '1v1 单挑';
  if (mode === 'freight') return '亡命快递 · 4/4/2';
  return mode === 'spy'
    ? n + ' 人卧底'
    : mode === 'solo'
      ? modeNames.solo
      : n + 'v' + n + ' ' + modeNames[mode];
}

export const navigation = reactive({
  step: 'home' as 'home' | 'servers' | 'manual' | 'modes' | 'ready',
  multi: false,
  intent: 'host' as 'host' | 'quick',
  hosting: 'private' as 'private' | 'public' | 'direct',
  connected: false,
  casual: false,
  rtcOptIn: false,
  assisted: false,
  joinRTC: false,
  get backToRooms(): boolean {
    return this.step === 'manual' || (this.step === 'modes' && this.multi && this.intent === 'host');
  },
  enter(multi: boolean) {
    this.multi = multi;
    this.intent = 'host';
    this.casual = false;
    this.step = multi ? 'servers' : 'modes';
  },
  configure(intent: 'host' | 'quick', casual = false) {
    this.multi = true;
    this.casual = intent === 'quick' && casual;
    this.intent = intent;
    this.rtcOptIn = false;
    this.assisted = false;
    this.hosting = directory.status === 'offline' ? 'direct' : 'private';
    this.step = 'modes';
  },
  back() {
    if (this.step === 'ready') this.step = 'modes';
    else if (this.backToRooms) this.step = 'servers';
    else {
      this.step = 'home';
      this.casual = this.rtcOptIn = false;
    }
  },
});
watch(
  () => navigation.multi && navigation.step !== 'home' && !navigation.connected,
  (open) => {
    directory.browsing = open;
  },
);
watch(
  () => directory.status,
  (status) => {
    if (status !== 'offline' || !directory.browsing) return;
    if (navigation.intent === 'quick' && ['ready', 'modes'].includes(navigation.step))
      navigation.step = 'servers';
    navigation.hosting = 'direct';
  },
);
