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
    new Date().toLocaleString('zh-CN'),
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
  const summary = document.createElement('div');
  summary.className = 'stats localStats';
  const bySource = new Map<string, number>();
  let wins = 0;
  for (const text of rows) {
    const row = document.createElement('article');
    const [date, source, mode, map, result, score] = text.split(' · ');
    if (score) {
      bySource.set(source, (bySource.get(source) ?? 0) + 1);
      const won = result === '胜利' || result === '第 1 名';
      if (won) wins++;
      row.dataset.outcome = won ? 'win' : result === '平局' ? 'draw' : 'loss';
      const title = document.createElement('strong');
      title.textContent = result + '　' + mode + ' · ' + map;
      const detail = document.createElement('small');
      detail.textContent = date + ' · ' + source;
      row.append(title, document.createTextNode(score), detail);
    } else row.textContent = text;
    list.append(row);
  }
  if (!rows.length) return;
  const stats = [
    ['最近对局', rows.length], ['单人', bySource.get('单人') ?? 0],
    ['胜利 / 第一名', wins], ['好友直连', bySource.get('好友直连') ?? 0],
  ] as const;
  for (const [label,value] of stats) {
    const tile = document.createElement('div');
    const count = document.createElement('b');
    count.textContent = String(value);
    tile.append(count,label);
    summary.append(tile);
  }
  list.prepend(summary);
}
