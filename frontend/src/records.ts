import type { PerformanceRow } from '../../shared/accounts';
import { modeNames } from '../../shared/modes';
import { cardLabel } from './portraits';
import { portrait } from './render/lineup';

const palette = ['#baff49', '#56d9eb', '#bc9bff', '#ffb765', '#ff8499', '#65efbc'];
const percent = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1).replace(/\.0$/, '') + '%' : '—');
function node(tag: string, text = '', css = '') {
  const el = document.createElement(tag);
  el.className = css;
  el.textContent = text;
  return el;
}
function sum(rows: PerformanceRow[], field: Exclude<keyof PerformanceRow, 'mode' | 'power'>) {
  return rows.reduce((v, r) => v + r[field], 0);
}
export function performanceCharts(root: HTMLElement, rows: PerformanceRow[]) {
  const modes = node('section'),
    heroes = node('section');
  root.replaceChildren(modes, heroes);
  modes.append(node('h3', '模式胜率'), node('small', '选择赛制，查看对应角色与场均表现'));
  const buttons: HTMLButtonElement[] = [];
  function select(index: number, subset: PerformanceRow[]) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    const games = sum(subset, 'games');
    heroes.replaceChildren(node('h3', buttons[index].dataset.label + ' · 角色选用'));
    if (!games) {
      heroes.append(node('p', '暂无正式对局，完成竞技匹配或服务器自建房后查看。'));
      return;
    }
    const chart = node('div', '', 'pickChart'),
      ring = node('div', '', 'pickRing'),
      legend = node('div', '', 'pickLegend');
    const groups = [...new Set(subset.map((r) => r.power))]
      .map((p) => {
        const matches = subset.filter((r) => r.power === p);
        return { p, count: sum(matches, 'games'), wins: sum(matches, 'wins') };
      })
      .sort((a, b) => b.count - a.count);
    let start = 0;
    const slices = groups.map(({ p, count, wins }, i) => {
      const color = palette[i] ?? `hsl(${(i * 137.5) % 360} 74% 70%)`;
      const row = node('div', '', 'pickRow');
      row.style.setProperty('--accent', color);
      const name = cardLabel(p);
      row.append(
        portrait(p, name),
        node('span', name),
        node('b', percent(count, games)),
        node('small', count + ' 场 · 胜率 ' + percent(wins, count)),
      );
      legend.append(row);
      const end = start + (count * 100) / games;
      const slice = color + ' ' + start + '% ' + end + '%';
      start = end;
      return slice;
    });
    ring.style.background = slices.length === 1 ? palette[0] : 'conic-gradient(' + slices.join(',') + ')';
    ring.append(node('b', groups.length + ' 位角色'));
    chart.append(ring, legend);
    const avg = node('div', '', 'recordAvg');
    for (const [field, label] of [
      ['kills', '击败'],
      ['deaths', '阵亡'],
      ['assists', '助攻'],
      ['damage', '伤害'],
    ] as const) {
      const item = node('span', '场均' + label);
      item.prepend(node('b', (sum(subset, field) / games).toFixed(field === 'damage' ? 0 : 1)));
      avg.append(item);
    }
    heroes.append(chart, avg);
  }
  const filters = ['all', 'solo', 'bomb', 'tower', 'freight', 'duel', 'gift'] as const;
  filters.forEach((key, i) => {
    const label = key === 'all' ? '全部模式' : modeNames[key];
    const subset = rows.filter((r) => key === 'all' || r.mode === key);
    const games = sum(subset, 'games'),
      wins = sum(subset, 'wins');
    const b = document.createElement('button');
    b.dataset.label = label;
    const track = node('span', '', 'rateTrack'),
      fill = node('i');
    fill.style.width = (games ? (wins / games) * 100 : 0) + '%';
    fill.style.background = palette[i] ?? '#ffda55';
    track.append(fill);
    b.append(
      node('strong', label),
      node('span', games + ' 场 · ' + wins + ' 胜'),
      track,
      node('b', percent(wins, games)),
    );
    b.onclick = () => select(i, subset);
    buttons.push(b);
    modes.append(b);
  });
  select(0, rows);
}
