import type { GameHeartbeat, TrafficTotals } from '../../shared/cloud';
import type { trafficReport } from '../src/admin/network';

export type Data = Awaited<ReturnType<typeof trafficReport>> & Omit<NonNullable<GameHeartbeat['traffic']>, 'buckets'>;
const el = (id: string) => document.getElementById(id)!;
const format = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 3 });
const mb = (t: TrafficTotals) => (t.up + t.down) / 1e6;
const rate = (bytes: number) => format(bytes * 0.0008) + ' Kbps';
function node(tag: string, value: string) {
  const n = document.createElement(tag);
  n.textContent = value;
  return n;
}
export function renderTraffic(data: Data) {
  const { total, today, rtc, recent, budget, peak, p95, p99, rtt } = data;
  const direct = recent.rtc ?? { up: 0, down: 0, rx: 0, tx: 0 };
  const used = mb(total);
  const combined = used + mb(rtc.total);
  const rates = el('rates');
  rates.replaceChildren();
  for (const [key, wsValue, rtcValue] of [
    ['收到 · 10s', rate(recent.up), rate(direct.up)],
    ['发出 · 10s', rate(recent.down), rate(direct.down)],
    ['今日', format(mb(today)) + ' MB', format(mb(rtc.today)) + ' MB'],
    ['本月', format(used) + ' MB', format(mb(rtc.total)) + ' MB'],
    ['花生壳预估剩余', format(Math.max(0, budget - used)) + ' MB',
      '本月占比 ' + (combined ? (100 * mb(rtc.total) / combined).toFixed(1) + '%' : '—')],
  ]) {
    const a = node('article', key);
    a.append(node('b', 'WS　' + wsValue), node('small', 'RTC　' + rtcValue));
    rates.append(a);
  }
  el('timing').textContent =
    `收 / 发（包每秒） WS ${recent.rx / 10} / ${recent.tx / 10}　RTC ${direct.rx / 10} / ${direct.tx / 10}　·　WS RTT 中位 ${rtt ?? '—'} ms　·　逻辑帧 P95 / P99　${p95 ?? '—'} / ${p99 ?? '—'} ms　·　单连接积压峰值 ${format(peak)} B`;
  const wsButton = el('showWs'), rtcButton = el('showRtc');
  function select(isRtc: boolean) {
    wsButton.setAttribute('aria-pressed', String(!isRtc));
    rtcButton.setAttribute('aria-pressed', String(isRtc));
    renderBreakdown(isRtc ? rtc : data);
  }
  wsButton.onclick = () => select(false);
  rtcButton.onclick = () => select(true);
  select(rtcButton.getAttribute('aria-pressed') === 'true');
}

function renderBreakdown(data: Data['rtc']) {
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
  list('usage', '分类', [{ name: '今日', ...data.today }, { name: '本月', ...data.total }, ...data.kinds]);
  list('byMode', '本月模式', data.modes);
  list('byRoom', '本月房间 · 前 50', data.rooms);
}
