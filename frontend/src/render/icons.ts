// Single-stroke marks in a 24×24 view box. Keys match the UI action, never its translated text.
export const outlines: Record<string, string> = {
  single: 'M12 3a4 4 0 1 0 .01 0M4 21v-2a8 6 0 0 1 16 0v2z',
  multi: 'M8 4a3 3 0 1 0 .01 0M2 20v-2a6 5 0 0 1 12 0v2zM15 4a3 3 0 1 1 0 6m1 3q6 0 6 6v1h-4',
  sound: 'M3 9v6h4l5 4V5L7 9zM16 9q2.5 3 0 6m3-9q5 6 0 12',
  mute: 'M3 9v6h4l5 4V5L7 9zM16 10l5 5m0-5-5 5',
  full: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  advanced: 'M2 6h8m4 0h8M2 12h3m4 0h13M2 18h13m4 0h3M10 4h4v4h-4zM5 10h4v4H5zM15 16h4v4h-4z',
  settings: 'M4 5l8-3 8 3 2 8-5 8H7l-5-8zM12 8a4 4 0 1 0 .01 0',
  bindings: 'M2 5h20v14H2zM6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M8 15h8',
  close: 'M5 5l14 14M5 19L19 5',
  help: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  localHistory: 'M4 19h16M6 15V9m6 6V4m6 11v-3',
  notice: 'M3 9h4l12-5v15L7 14H3zM7 14l2 6h3',
  changelog: 'M5 2h10l4 4v16H5zM14 2v5h5M8 11h8M8 15h8M8 19h5',
  previous: 'M20 12H4m7-7-7 7 7 7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  start: 'M6 3v18l15-9z',
  host: 'M4 12h16M12 4v16',
  pause: 'M8 5v14m8-14v14',
  browseQuick: 'M4 6l6 6-6 6m9-12 6 6-6 6',
  manual: 'M11 6l2-2a5 5 0 0 1 7 7l-3 3M7 10l-3 3a5 5 0 0 0 7 7l3-3m-6 0 9-9',
  direct: 'M2 10h5v5H2zM17 10h5v5h-5zM7 12.5h10',
  online: 'M4 4h16v6H4zM4 14h16v6H4zM7 7h2m-2 10h2',
  private: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  public: 'M12 2a10 10 0 1 0 .01 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C1 8 7-3 12 8C17-3 23 8 12 8',
  duel: 'M3 3l5 1 12 16m-6-2 4-4M21 3l-5 1L4 20m2-6 4 4',
  solo: 'M12 4a8 8 0 1 0 .01 0M12 1v6m0 10v6M1 12h6m10 0h6',
  tower: 'M5 21l2-9-3-2V4h4v3h2V4h4v3h2V4h4v6l-3 2 2 9zM11 21v-6h2v6',
  bomb: 'M10 7a7 7 0 1 0 .01 0M15 9l4-4M19 1v2m2 2h2',
  spy: 'M2 11l2 7 5 1 3-3 3 3 5-1 2-7zM6 8l2-5h8l2 5M7 14h1m8 0h1',
  freight: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  maps: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  shop: 'M2 4h3l3 12h11l3-9H6M9 20h1m7 0h1',
  suggestions: 'M4 16L16 4l4 4L8 20H4zM13 7l4 4M12 20h9',
  storyTitle: 'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3',
  chat: 'M3 4h18v13H11l-6 4v-4H3zM7 9h10m-10 4h6',
  home: 'M2 12l10-9 10 9M5 10v11h14V10',
  check: 'M4 12l5 5 11-11',
  theme: 'M12 2a10 10 0 1 0 .01 0v20M12 7l5 5-5 5',
  peek: 'M2 12q10-14 20 0-10 14-20 0zM12 9a3 3 0 1 0 .01 0',
  refresh: 'M20 10a8 8 0 1 0 0 5m0-10v5h-5',
  input: 'M5 5v14M2 5h6M2 19h6m2-7h12',
};
const aliases: Record<string, string> = {
  career: 'tower',
  accounts: 'single',
  tutorialPracticeStart: 'help',
  courseTree: 'previous',
  courseSkip: 'browseQuick',
  courseRetry: 'start',
  tutorialPracticeNext: 'next',
  tutorialPracticeExit: 'close',
  back: 'previous',
  resume: 'start',
  lockRole: 'check',
  ready: 'check',
  match: 'browseQuick',
  manualRoutes: 'manual',
  quick: 'browseQuick',
  onlineMenu: 'online',
  join: 'next',
  rtcJoin: 'next',
  create: 'host',
  rtcHost: 'host',
  prepareDirect: 'direct',
  publicJoin: 'next',
  competitive: 'duel',
  casual: 'multi',
  handbook: 'storyTitle',
  galleryBack: 'previous',
  confirmBuy: 'check',
  presence: 'multi',
  moves: 'storyTitle',
  signIn: 'next',
  register: 'host',
  resetKeys: 'refresh',
  checkServer: 'refresh',
  backendReset: 'refresh',
  themeToggle: 'theme',
  themeKey: 'peek',
  themeMode: 'peek',
};
const cache = new Map<string, Path2D>();
export function icon(c: CanvasRenderingContext2D, key: string, x: number, y: number, size: number) {
  const id = aliases[key] ?? key;
  if (!Object.hasOwn(outlines, id)) return false;
  let shape = cache.get(id);
  if (!shape) {
    shape = new Path2D(outlines[id]);
    cache.set(id, shape);
  }
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 24, size / 24);
  c.lineWidth = 1.65;
  c.stroke(shape);
  c.restore();
  return true;
}

// Distinct, stable emblems for powers, items, maps and controls without a dedicated icon.
export function emblem(c: CanvasRenderingContext2D, seed: number, x: number, y: number, r: number) {
  const n = 3 + (seed % 6);
  c.save();
  c.translate(x, y);
  c.rotate(((Math.floor(seed / 6) % 2) * Math.PI) / n);
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n;
    c.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
  }
  c.closePath();
  c.stroke();
  c.beginPath();
  if (Math.floor(seed / 12) % 2) c.rect(-r * 0.28, -r * 0.28, r * 0.56, r * 0.56);
  else c.arc(0, 0, r * 0.29, 0, Math.PI * 2);
  if (seed % 2) c.stroke();
  else c.fill();
  c.restore();
}
