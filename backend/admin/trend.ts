import type { trackOnline } from '../src/online';
export type Trend = ReturnType<ReturnType<typeof trackOnline>['stats']>;
export const stamp = (time: number) => new Date(time + 28800000).toISOString().slice(0, 19).replace('T', ' ');
export function chart(canvas: HTMLCanvasElement, note: HTMLElement) {
  let data: Trend['points'] = [],
    index = 0,
    daily = false;
  function draw() {
    if (!data.length || !canvas.clientWidth) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      r = devicePixelRatio;
    canvas.width = w * r;
    canvas.height = h * r;
    const c = canvas.getContext('2d')!;
    c.scale(r, r);
    c.font = '12px system-ui';
    const max = Math.max(4, Math.ceil(Math.max(...data.map((p) => p.peak ?? 0)) / 4) * 4);
    const dx = (w - 42) / data.length;
    for (let i = 0; i <= 4; i++) {
      const y = 12 + (i * (h - 42)) / 4;
      c.fillStyle = '#e8ebf5';
      c.fillRect(35, y, w - 42, 1);
      c.fillStyle = '#626d90';
      c.fillText(String((max * (4 - i)) / 4), 0, y + 4);
    }
    data.forEach(({ time, peak }, i) => {
      const x = 35 + i * dx,
        height = peak == null ? 3 : Math.max(3, (peak / max) * (h - 42));
      if (i === index) {
        c.fillStyle = '#e6e8ff';
        c.fillRect(x, 8, dx, h - 34);
      }
      c.fillStyle = peak == null ? '#bcc5d8' : i === index ? '#252699' : '#5963df';
      c.fillRect(x + dx * 0.11, h - 30 - height, dx * 0.78, height);
      if (i % Math.ceil(82 / dx) === 0 && x < w - 65) {
        c.fillStyle = '#637291';
        c.fillText(daily ? stamp(time).slice(5, 10) : stamp(time).slice(5, 13) + '时', x, h - 7);
      }
    });
    const p = data[index];
    note.textContent = daily
      ? stamp(p.time).slice(0, 10) + ' · ' + p.peak + ' 个活跃账号'
      : stamp(p.time).slice(0, 13) + ' 时 · ' + (p.peak == null ? '未统计' : p.peak + ' 人同时在线（峰值）');
  }
  canvas.onpointermove = canvas.onpointerdown = (e) => {
    index = Math.max(
      0,
      Math.min(data.length - 1, Math.floor(((e.offsetX - 35) * data.length) / (canvas.clientWidth - 42))),
    );
    draw();
  };
  canvas.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      index = Math.max(0, Math.min(data.length - 1, index + (e.key === 'ArrowLeft' ? -1 : 1)));
      draw();
    }
  };
  new ResizeObserver(draw).observe(canvas);
  return (points: Trend['points'], byDay = false) => {
    if (byDay !== daily || points.length !== data.length || points[0]?.time !== data[0]?.time)
      index = points.length - 1;
    daily = byDay;
    data = points;
    draw();
  };
}
