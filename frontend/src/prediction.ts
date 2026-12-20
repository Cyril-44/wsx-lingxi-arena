import { clamp, type Point, type Battle } from '../../shared/battle.ts';
import type { Input } from '../../shared/protocol.ts';
type Move = Pick<Input, 'mx' | 'my' | 'sprint'>;
export type Prediction = Point & {
  last: number;
  moves: (Move & { at: number })[];
  snapshot?: Point;
  dx: number;
  dy: number;
};
export type Motion = { server: { averagePing?: number }; motionAt: number | null; prediction?: Prediction | null };
type Walker = Point & { to?: Point; stun?: number; root?: number; dead?: boolean; energy?: number; over?: number };
type World<T extends Walker> = Partial<Pick<Battle, 'rank' | 'pauseRound' | 'caseFile'>> & {
  me: T;
  walkSpeed(f: T): number;
  free(p: Point): void;
};
// 只推算本机走位。快照到达后从服务器坐标重放最近一次往返内的移动，
// 逐步消除偏差。绝不回放技能、拾取或伤害，也不改动增量快照的基准。
export function predictWalk<T extends Walker>(
  room: Motion,
  match: World<T>,
  clock: number,
  now: number,
  input: Move,
) {
  const f = match.me,
    ping = room.server?.averagePing,
    age = now - (room.motionAt ?? -Infinity);
  if (
    room.motionAt == null ||
    !f.to ||
    !input ||
    ping == null ||
    clock ||
    match.rank ||
    match.pauseRound ||
    match.caseFile ||
    f.dead ||
    f.root ||
    f.stun ||
    age > 250
  ) {
    room.prediction = null;
    return;
  }
  const p: Prediction = (room.prediction ||= { x: f.x, y: f.y, last: now, moves: [], dx: 0, dy: 0 });
  const dt = clamp(now - p.last, 0, 50);
  p.last = now;
  const moves = p.moves;
  const last = moves[moves.length - 1];
  const { mx, my, sprint } = input;
  if (!last || last.mx !== mx || last.my !== my || last.sprint !== sprint) moves.push({ mx, my, sprint, at: now });
  const speed = match.walkSpeed(f);
  const advance = (point: Point, move: Move | undefined, ms: number) => {
    if (!move || (!move.mx && !move.my) || ms <= 0) return;
    const rate =
      (speed * (move.sprint && (f.energy ?? 0) > 2 && !f.over ? 1.42 : 1)) /
      Math.max(1, Math.hypot(move.mx, move.my)) /
      1000;
    while (ms > 0) {
      const step = Math.min(25, ms);
      point.x += move.mx * rate * step;
      point.y += move.my * rate * step;
      match.free(point);
      ms -= step;
    }
  };
  advance(p, last, dt);
  if (p.snapshot !== f.to) {
    p.snapshot = f.to;
    const start = room.motionAt - Math.min(500, ping);
    while (moves.length > 1 && moves[1].at <= start) moves.shift();
    const target = { ...f.to };
    for (let i = 0; i < moves.length; i++)
      advance(target, moves[i], (moves[i + 1]?.at ?? now) - Math.max(start, moves[i].at));
    p.dx = target.x - p.x;
    p.dy = target.y - p.y;
  }
  const blend = Math.hypot(p.dx, p.dy) > 90 ? 1 : 1 - Math.exp(-dt / 75);
  p.x += p.dx * blend;
  p.y += p.dy * blend;
  p.dx *= 1 - blend;
  p.dy *= 1 - blend;
  match.free(p);
  f.x = p.x;
  f.y = p.y;
}
