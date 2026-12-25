import type { GameHeartbeat } from '../../shared/cloud';
import type { trafficReport } from '../src/admin/network';
export type Data = Awaited<ReturnType<typeof trafficReport>> & Omit<NonNullable<GameHeartbeat['traffic']>,'buckets'>;
const el = (id: string) => document.getElementById(id)!;
const format = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 3 });
function node(tag: string, value: string) {
  const n = document.createElement(tag);
  n.textContent = value;
  return n;
}
export function renderTraffic(data: Data) {
  const { total, today, recent, budget, peak, p95, p99, rtt } = data;
  const used = (total.up + total.down) / 1e6;
  const rates = el('rates');
  rates.replaceChildren();
  for (const [key, value] of [
    ['收到 · 10s', format(recent.up * 0.0008) + ' Kbps'],
    ['发出 · 10s', format(recent.down * 0.0008) + ' Kbps'],
    ['今日', format((today.up + today.down) / 1e6) + ' MB'],
    ['本月', format(used) + ' MB'],
    ['预估剩余', format(Math.max(0, budget - used)) + ' MB'],
  ]) {
    const a = node('article', key);
    a.append(node('b', value));
    rates.append(a);
  }
  el('timing').textContent =
    `收 / 发 ${recent.rx / 10} / ${recent.tx / 10} 包每秒　·　RTT 中位 ${rtt ?? '—'} ms　·　逻辑帧 P95 / P99　${p95 ?? '—'} / ${p99 ?? '—'} ms　·　单连接积压峰值 ${format(peak)} B`;
  const graph = el('trafficTrend'),
    max = Math.max(1, ...data.hours.map((t) => t.up + t.down));
  graph.replaceChildren();
  for (const t of data.hours) {
    const bar = node('div', '');
    bar.title = `收 ${t.up} B / ${t.rx} 包，发 ${t.down} B / ${t.tx} 包`;
    for (const bytes of [t.down, t.up]) {
      const i = node('i', '');
      i.style.height = (bytes / max) * 100 + 'px';
      bar.append(i);
    }
    bar.append(node('small', String((t.hour + 8) % 24).padStart(2, '0')));
    graph.append(bar);
  }
  function list(id: string, title: string, values: Data['rooms']) {
    const table = document.createElement('table');
    for (const label of [title, '收 MB', '发 MB', '收包', '发包']) {
      if (!table.rows.length) table.insertRow();
      table.rows[0].append(node('th', label));
    }
    for (const t of values) {
      const row = table.insertRow();
      for (const v of [t.name, format(t.up / 1e6), format(t.down / 1e6), t.rx, t.tx])
        row.insertCell().textContent = String(v);
    }
    el(id).replaceChildren(table);
  }
  list('usage', '分类', [{ name: '今日', ...today }, { name: '本月', ...total }, ...data.kinds]);
  list('byMode', '本月模式', data.modes);
  list('byRoom', '本月房间 · 前 50', data.rooms);
}
