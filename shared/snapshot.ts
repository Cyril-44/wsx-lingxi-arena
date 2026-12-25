import type { Battle } from './battle.ts';
import type { Frame } from './protocol.ts';
import { beastView, type BeastView, type Hunt } from './beasts.ts';
import { doubleView, type DoubleView } from './doubles.ts';
import { timers } from './battle.ts';
import { undercover } from './undercover.ts';
// 可见状态按固定字段排序，跳过 AI 决策、历史队列和循环引用。
const fighterFields =
  'x y vx vy p hp max charge energy angle kills deaths total assists objectives siegeDamage dead stock level combo respawn action ultTime human gold xp gear windup'
    .split(' ')
    .concat(timers);
const worldFields = [
  'time',
  'radius',
  'score',
  'timer',
  'round',
  'pauseRound',
  'fastForward',
  'roundWinner',
  'roundMvp',
  'roundSilver',
  'reason',
  'attacking',
  'bomb',
  'winner',
  'delivery',
  'wave',
  'camps',
  'clouds',
  'grenades',
  'towerReward',
  'freight',
  'gifts',
] as const satisfies readonly (keyof Battle)[];
export type WorldFrame = Frame &
  Pick<Battle, 'fx' | 'fields' | 'items' | 'news' | 'towers' | 'minions' | 'caseFile' | 'personal'> & {
    state: Pick<Battle, (typeof worldFields)[number] | 'readySeats'>;
    clock: number;
    doubles: DoubleView[];
    beasts: BeastView[];
    hunts: Hunt[];
    stories: Array<{ visited: number; safe: number; actions: number; done: number }>;
    shots: Array<[number, number, number, number, number, string, string]>;
    blocks: Array<[number, number, number, number, string, number, number, number, number]>;
    mvp: number | null;
    silver: number | null;
    towerTakes?: number[];
  };
export function isWorldFrame(frame: Frame): frame is WorldFrame {
  return (
    ['shots', 'blocks', 'fx', 'fields', 'items', 'news', 'people', 'stories', 'doubles', 'beasts', 'hunts'].every((k) =>
      Array.isArray(Reflect.get(frame, k)),
    ) && Number.isFinite(Reflect.get(frame, 'clock'))
  );
}
// Retain the same ordering for server visibility checks and the public effect list.
export const recentEffects = (b: Battle) => b.fx.slice(-46);

function publicCase(c: import('./battle.ts').Battle['caseFile'], slot?: number) {
  if (!c?.pack) return c;
  const hidden = c.pack.owner != null && c.pack.owner !== slot;
  return {
    ...c,
    // 携带时其他席位只收到签收站位置，避免用包裹坐标对照玩家坐标。
    pack: hidden ? { ...c.pack, x: c.to.x, y: c.to.y, owner: -1 } : c.pack,
    progress: c.progress.map((v: number, i: number) => (i === slot ? v : 0)),
  };
}
function encodeWorld(b: import('./battle.ts').Battle, clock: number, slot?: number) {
  const state: Record<string, unknown> = { readySeats: b.readySeats };
  for (const k of worldFields) state[k] = b[k];
  const people = b.fighters.map((f) => [
    ...fighterFields.map((k) => f[k]),
    ...f.cd,
    f.history[0]?.x,
    f.history[0]?.y,
  ]);
  const shots = b.shots.map((s) => [s.x, s.y, s.vx, s.vy, s.r, s.color, s.type]);
  const fx = recentEffects(b).map(({ type, x, y, r, color, life, d, msg, dx, to }) => ({
    type,
    x,
    y,
    r,
    color,
    life,
    d,
    msg,
    dx,
    to: to && { x: to.x, y: to.y },
  }));
  const fields = b.fields.map(({ f, ...z }) => z);
  const blocks = b.blocks
    .filter((o) => o.hp)
    .map((o) => [o.x, o.y, o.w, o.h, o.type, o.hp, o.max, o.style, o.flash]);
  return JSON.stringify(
    {
      type: 'frame',
      caseFile: publicCase(b.caseFile, slot),
      personal: b.caseFile && slot != null ? undercover.brief(b, slot) : undefined,
      clock,
      state,
      people,
      doubles: b.doubles.map(doubleView),
      beasts: b.beasts.map(beastView),
      hunts: b.hunts,
      stories: b.fighters.map((f) => f.story),
      shots,
      fx,
      blocks,
      fields,
      items: b.items,
      news: b.news,
      towers: b.towers,
      minions: b.minions,
      mvp: b.rank ? b.bestPlayer()?.id : null,
      silver: b.rank ? b.bestPlayer(false, true)?.id : null,
      towerTakes: b.rank && b.mode === 'tower' ? b.fighters.map((f) => f.towerTakes) : undefined,
      result: b.rank ? b.fighters.map((f) => (b.teamGame ? (b.winner === f.team ? 1 : 2) : f.rank)) : null,
    },
    (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v),
  );
}
export { worldFields, fighterFields, publicCase, encodeWorld };
