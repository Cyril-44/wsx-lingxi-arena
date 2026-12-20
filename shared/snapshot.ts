import type { Battle } from './battle.ts';
import type { Frame } from './protocol.ts';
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
] as const satisfies readonly (keyof Battle)[];
export type WorldFrame = Frame &
  Pick<Battle, 'fx' | 'fields' | 'items' | 'news' | 'towers' | 'minions' | 'caseFile' | 'personal'> & {
    state: Pick<Battle, (typeof worldFields)[number] | 'readySeats'>;
    clock: number;
    doubles: DoubleView[];
    stories: Array<{ visited: number; safe: number; actions: number; done: number }>;
    shots: Array<[number, number, number, number, number, string]>;
    blocks: Array<[number, number, number, number, string, number, number, number, number]>;
    mvp: number | null;
    silver: number | null;
    towerTakes?: number[];
  };
export function isWorldFrame(frame: Frame): frame is WorldFrame {
  return (
    ['shots', 'blocks', 'fx', 'fields', 'items', 'news', 'people', 'stories'].every((k) =>
      Array.isArray(Reflect.get(frame, k)),
    ) && Number.isFinite(Reflect.get(frame, 'clock'))
  );
}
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
  const shots = b.shots.map((s) => [s.x, s.y, s.vx, s.vy, s.r, s.color]);
  const fx = b.fx.slice(-46).map(({ type, x, y, r, color, life, d, msg, dx, to }) => ({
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
// 可靠有序通道。路径只允许修改上一帧已有的自有键，数组长度变化时替换整段。
function changes(old: unknown, next: unknown): unknown[] | undefined {
  if (old === next) return undefined;
  const array = Array.isArray(next);
  if (
    !old ||
    !next ||
    typeof old !== 'object' ||
    typeof next !== 'object' ||
    Array.isArray(old) !== array ||
    (array
      ? !Array.isArray(old) || old.length !== next.length
      : Object.keys(old).length !== Object.keys(next).length)
  )
    return [next];
  const patch = [];
  for (const k of Object.keys(next)) {
    if (!Object.prototype.hasOwnProperty.call(old, k)) return [next];
    const diff = changes(Reflect.get(old, k), Reflect.get(next, k));
    if (diff) patch.push(array ? Number(k) : k, diff);
  }
  if (patch.length) return patch;
}
function applyChanges(base: unknown, patch: unknown, depth = 0): unknown {
  if (!Array.isArray(patch) || depth > 12) throw Error();
  if (patch.length === 1) return patch[0];
  if (patch.length % 2 || !base || typeof base !== 'object') throw Error();
  for (let n = 0; n < patch.length; n += 2) {
    const k = patch[n];
    if (
      !['number', 'string'].includes(typeof k) ||
      ['__proto__', 'constructor', 'prototype', 'length'].includes(k) ||
      !Object.prototype.hasOwnProperty.call(base, k)
    )
      throw Error();
    const record = base as Record<string, unknown>;
    record[k] = applyChanges(record[k], patch[n + 1], depth + 1);
  }
  return base;
}
export { worldFields, fighterFields, publicCase, encodeWorld, changes, applyChanges };
