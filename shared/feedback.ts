import type { Battle, Fighter, Point } from './battle.ts';
import { projectileContact } from './ballistics.ts';

// 仅在普通对战的公开击败消息中发送战报。连杀计数随死亡、换边重置。
export interface KillNews {
  time: number;
  label: string;
  color: string;
  by?: string;
  title?: string;
  tier?: number;
  scorer?: number;
  shutdown?: string;
  reversal?: boolean;
}
const titles = ['', '', '双杀', '三杀', '四杀', '五杀'];
export const chainWindow = 6;
export function defeat(b: Battle, victim: Fighter, killer: Fighter | null, cause: string, low: boolean) {
  const name = killer?.name ?? cause;
  const entry: KillNews = {
    time: b.time, label: name + '  ×  ' + victim.name, color: killer?.color ?? '#f87d9b',
  };
  if (killer && killer.team !== victim.team) {
    if (victim.streak >= 2) entry.shutdown = name + ' 终结了 ' + victim.name + ' 的 ' + victim.streak + ' 连杀';
    if (!killer.dead) {
      killer.streak++;
      killer.chain = b.time - killer.lastKill <= chainWindow ? killer.chain + 1 : 1;
      killer.lastKill = b.time;
      entry.scorer = killer.id;
      entry.tier = Math.min(killer.chain, 5);
      if (entry.tier >= 2) entry.title = titles[entry.tier];
      if (low) {
        entry.reversal = true;
        killer.reversals = (killer.reversals ?? 0) + 1;
        b.effect('reversal', killer, '#ffbf59', 92, 0.85, { subject: killer.id });
      }
      if (entry.title || entry.reversal) entry.by = name;
    }
  }
  victim.streak = victim.chain = 0;
  b.news.unshift(entry);
}

// 只检查极限窗口内的起闪点。近战和范围技使用原技能的命中条件。
export function checkDodge(b: Battle, attacker: Fighter, reaches: (origin: Point, f: Fighter) => boolean) {
  for (const f of b.fighters) {
    const start = f.evade;
    if (!start || b.time > start.until || f.dead || !f.ghost || f.team === attacker.team || !reaches(start, f)) continue;
    b.effect('perfect', start, '#7affec', 0, 0.62, {
      subject: f.id, to: { x: f.x, y: f.y }, msg: '完美闪避',
    });
    f.dodges = (f.dodges ?? 0) + 1;
    f.evade = null;
  }
}

// 已撞墙、被吸收、反射或命中其他单位的弹道不会进入此分支。
export function checkProjectile(b: Battle, shot: Point & { r: number; f: Fighter; hitTargets?: Fighter[] }) {
  checkDodge(b, shot.f, (start, f) => !shot.hitTargets?.includes(f) && projectileContact(start, shot, shot.r));
}
