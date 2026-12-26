import type { Battle, Fighter } from '../../../shared/battle';

export function spectatorFocus(b: Battle, previous?: Fighter, cycle = false): Fighter {
  const me = b.me;
  if (!me.dead || b.rank || b.fastForward || b.caseFile?.down[me.id]) return me;
  if (!b.teamGame) {
    return b.fighters.find(f => !f.dead && f.team === me.team) ||
      (!b.screened && b.fighters.find(f => !f.dead)) || me;
  }
  const allies = b.fighters.filter(f => f.team === me.team && !f.dead && !f.hidden);
  if (!allies.length) return me;
  if (previous && allies.includes(previous)) {
    return cycle ? allies[(allies.indexOf(previous) + 1) % allies.length] : previous;
  }
  const distance = (f: Fighter) => Math.hypot(f.x - me.x, f.y - me.y);
  return allies.reduce((best, f) => distance(f) < distance(best) ? f : best);
}
