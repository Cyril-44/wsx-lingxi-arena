import type { Battle, Fighter, Point } from './battle.ts';
import { copies, UDON } from './doubles.ts';
import * as sim from './simulation/math.ts';

// 只记录实际施法产生的公开几何信息。不发送玩家预瞄坐标或追踪目标。
export function beginCast(b: Battle, f: Fighter) {
  return { x: f.x, y: f.y, effects: b.fx.length, shots: b.shots.length, fields: b.fields.length, blocks: b.blocks.length };
}
const place = [0,2,5,8,11,20,26,29,40,47,53,56,59];
const moves = [4,7,12,15,17,30,42,43,45,48,50,52,58,63];
export function release(b: Battle, f: Fighter, code: number, color: string, start: ReturnType<typeof beginCast>) {
  const slot = code % 3;
  const power = Math.floor(code / 3);
  const duration = [0.46, 0.58, 1.05][slot];
  const effects = b.fx.slice(start.effects);
  const ring = effects.find(e => e.type === 'ring' && e.x === f.x && e.y === f.y);
  const moving = moves.includes(code) && (start.x !== f.x || start.y !== f.y);
  const shot = b.shots[start.shots];
  const heading = shot ? sim.atan2(shot.vy, shot.vx) : moving ? sim.atan2(f.y - start.y, f.x - start.x) : 0;
  // 分身和真身使用同一个施法阶段，复制者另有镜面折射。
  for (const actor of power === UDON ? [f, ...copies(b, f)] : [f]) {
    b.effect('sigil', actor, f.p === 7 ? f.color : color, 0, [0.36, 0.48, 0.76][slot], {
      subject: actor.id, msg: f.p * 3 + slot,
    });
    if (f.p === 7) b.effect('spell', actor, f.color, 62, duration, { subject: actor.id, msg: 21 + slot });
    if (power === UDON) b.effect('spell', actor, color, 48, duration, { subject: actor.id, msg: code });
  }
  if (power === UDON) return;
  if (place.includes(code)) {
    const zone = b.fields.slice(start.fields).find(z => z.f === f);
    if (zone) b.effect('spell', zone, color, zone.r, duration, { msg: code });
    return;
  }
  if (code === 28 && b.blocks.length > start.blocks) {
    const wall = b.blocks[b.blocks.length - 1];
    b.effect('spell', wall, color, Math.max(wall.h, wall.w) / 2, duration, {
      msg: code, dx: wall.h > wall.w ? Math.PI / 2 : 0,
    });
    return;
  }
  if (code === 72 || code === 74 || code === 64 || code === 65) {
    const shape = effects.find(e => ['eagle','stampede','sweep','shoulder'].includes(e.type));
    if (shape) b.effect('spell', shape, color, shape.r, duration, { msg: code, dx: shape.dx ?? 0 });
    return;
  }
  if (code === 73) {
    const wolf = b.beasts.find(v => v.owner === f.id && v.beast === 'wolf');
    if (wolf) b.effect('spell', wolf, color, 45, duration, { msg: code, subject: wolf.id });
    return;
  }
  if (code === 44 || code === 49) {
    const blast = effects.find(e => e.type === 'ring' && e.color === color);
    if (blast) b.effect('spell', blast, color, blast.r, duration, { msg: code });
    return;
  }
  const link = effects.find(e => e.type === 'line' || e.type === 'lightning');
  let to: Point | undefined;
  if (moving) to = { x: start.x, y: start.y };
  else if (link?.to && [6,51,55,57].includes(code)) {
    const end = code === 55 ? link : link.to;
    to = { x: end.x, y: end.y };
  }
  b.effect('spell', f, color, ring?.r ?? 0, duration, {
    msg: code, subject: f.id, to, dx: heading,
  });
}
