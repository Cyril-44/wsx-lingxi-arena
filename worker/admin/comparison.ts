import type { ModeSummary } from '../src/admin/mode-stats';
import { modeNames } from '../../shared/modes';

type Mode = ModeSummary['mode'];
type Metric = 'games' | 'participants' | 'seconds' | 'average';
const modes = Object.keys(modeNames) as Mode[];
const titles = {
  games: '局数占比',
  participants: '人次占比',
  seconds: '已知时长占比',
  average: '相对最长局均',
};
const el = (id: string) => document.getElementById(id)!;
function duration(s: number, timed: number) {
  if (!timed) return '—';
  const n = Math.round(s);
  return (
    (n >= 3600 ? Math.floor(n / 3600) + '时' : '') +
    (n >= 60 ? (Math.floor(n / 60) % 60) + '分' : '') +
    (n % 60) +
    '秒'
  );
}
function text(tag: string, value: string) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}
export function modeComparison() {
  const selected = new Set(modes);
  const metric = el('metric') as HTMLSelectElement;
  const choices = new Map<Mode, HTMLInputElement>();
  let data: ModeSummary[] = [];
  for (const mode of modes) {
    const line = document.createElement('div'),
      label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = true;
    check.value = mode;
    check.onchange = () => {
      if (check.checked) selected.add(mode);
      else selected.delete(mode);
      draw();
    };
    choices.set(mode, check);
    label.append(check, modeNames[mode]);
    const only = text('button', '单选');
    only.setAttribute('aria-label', '仅查看' + modeNames[mode]);
    only.onclick = () => {
      selected.clear();
      selected.add(mode);
      draw();
    };
    line.append(label, only);
    el('modePicker').append(line);
  }
  el('allModes').onclick = () => {
    for (const mode of modes) selected.add(mode);
    draw();
  };
  metric.onchange = draw;
  function draw() {
    for (const [mode, input] of choices) {
      input.checked = selected.has(mode);
      input.disabled = input.checked && selected.size === 1;
    }
    const key = metric.value as Metric;
    const rows = data
      .filter((r) => selected.has(r.mode))
      .map((r) => ({ ...r, average: r.timed ? r.seconds / r.timed : 0 }))
      .sort((a, b) => b[key] - a[key] || b.games - a.games);
    const total = rows.reduce(
      (t, r) => ({
        games: t.games + r.games,
        participants: t.participants + r.participants,
        seconds: t.seconds + r.seconds,
        timed: t.timed + r.timed,
      }),
      { games: 0, participants: 0, seconds: 0, timed: 0 },
    );
    const base = key === 'average' ? rows[0]?.average : total[key];
    el('selection').textContent = '已选 ' + selected.size + ' / ' + modes.length;
    el('barTitle').textContent = titles[key];
    const metrics = el('metrics');
    metrics.replaceChildren();
    for (const [title, value] of [
      ['完成局数', total.games.toLocaleString()],
      ['参赛人次', total.participants.toLocaleString()],
      ['对战总时长', duration(total.seconds, total.timed)],
      ['局均时长', duration(total.seconds / total.timed, total.timed)],
    ]) {
      const card = document.createElement('div');
      card.append(text('span', title), text('strong', value));
      metrics.append(card);
    }
    const body = el('modeRows') as HTMLTableSectionElement;
    body.replaceChildren();
    for (const [index, r] of rows.entries()) {
      const tr = body.insertRow();
      tr.dataset.mode = r.mode;
      tr.insertCell().append(text('small', String(index + 1).padStart(2, '0')), modeNames[r.mode]);
      const bar = document.createElement('progress');
      bar.max = 1;
      const fraction = base ? r[key] / base : 0;
      bar.value = fraction;
      bar.setAttribute('aria-label', modeNames[r.mode] + titles[key]);
      const ratio = text(
        'span',
        base && (!(key === 'seconds' || key === 'average') || r.timed)
          ? (fraction * 100).toFixed(1) + '%'
          : '—',
      );
      tr.insertCell().append(bar, ratio);
      for (const [k, v] of [
        ['games', r.games.toLocaleString()],
        ['participants', r.participants.toLocaleString()],
        ['seconds', duration(r.seconds, r.timed)],
        ['average', duration(r.average, r.timed)],
      ]) {
        const td = tr.insertCell();
        td.textContent = v;
        if (k === key) td.className = 'highlight';
      }
    }
    el('coverage').textContent =
      (!total.games
        ? '所选模式暂无已完成对局。'
        : total.timed < total.games
          ? '时长仅覆盖 ' + total.timed + ' / ' + total.games + ' 局。'
          : '') + '仅统计常驻服已结束的对局，按结束时间归档。每局时长只计一次。';
  }
  return (rows: ModeSummary[]) => {
    data = rows;
    draw();
  };
}
