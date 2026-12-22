import type { Battle } from '../../shared/battle';
import { modeNames } from '../../shared/modes';
import { arenas } from '../../shared/maps';
import { pref, save } from './preferences';

const key = 'practice';
function entries(): string[] {
  try {
    const rows = JSON.parse(pref(key, '[]'));
    if (Array.isArray(rows)) return rows.filter((x) => typeof x === 'string').slice(0, 50);
  } catch {}
  return [];
}
export function recordLocal(game: Battle, direct: boolean) {
  const me = game.me;
  const result = game.mode === 'duel' && game.winner === -1 ? '平局' : game.mode === 'solo' ? '第 ' + game.rank + ' 名' : game.rank === 1 ? '胜利' : '失利';
  const line = [
    new Date().toLocaleString(),
    direct ? '好友直连' : '单人',
    modeNames[game.mode],
    arenas[game.map].name,
    result,
    me.kills + ' 击败 / ' + me.deaths + ' 阵亡 / ' + me.assists + ' 助攻',
  ].join(' · ');
  save(key, JSON.stringify([line, ...entries()].slice(0, 50)));
}
export function localHistory(list: HTMLElement) {
  const rows = entries();
  list.textContent = rows.length ? '仅此浏览器最近 50 场单人和好友直连对局。' : '还没有本机战绩。';
  for (const text of rows) {
    const row = document.createElement('article');
    row.textContent = text;
    list.append(row);
  }
}
