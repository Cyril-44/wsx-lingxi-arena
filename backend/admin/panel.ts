import type { listenRooms } from '../src/rooms';
import type { Mode } from '../../shared/protocol';
type Overview = ReturnType<ReturnType<typeof listenRooms>['overview']> & { accounts: number; uptime: number };
type Player = { id: number; name: string; disabled: number; manager?: boolean };
const modes: Record<Mode, string> = {
  solo: '个人乱斗',
  bomb: '爆破',
  tower: '推塔',
  spy: '卧底',
  freight: '亡命快递',
};
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const message = el('message');
let token = '',
  tab = '',
  cursor = 0,
  query = '',
  version = 0;
async function request<T>(route: string, body?: object): Promise<T> {
  const response = await fetch('api/' + route, {
    headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    method: body ? (route === 'origins' ? 'PUT' : 'POST') : 'GET',
    redirect: 'error',
    credentials: 'omit',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error || '操作未完成，请重试。');
  return value;
}
function run(task: () => Promise<void>) {
  message.textContent = '';
  void task().catch((e) => {
    message.textContent = e instanceof Error ? e.message : '连接失败，请重试。';
  });
}
const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
function row(parent: HTMLElement, values: (string | number)[]) {
  const r = document.createElement('tr');
  for (const v of values) r.insertCell().textContent = String(v);
  parent.append(r);
  return r;
}
function empty(parent: HTMLElement, text: string, n: number) {
  if (!parent.children.length) row(parent, [text]).cells[0].colSpan = n;
}
function select(name: string) {
  version++;
  tab = name;
  document.querySelectorAll('section').forEach((s) => (s.hidden = s.id !== tab));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]'))
    b.setAttribute('aria-current', String(tab === b.dataset.tab));
}
let loading = false;
async function overview() {
  if (loading) return;
  loading = true;
  try {
    const data = await request<Overview>('overview');
    if (!tab) {
      el('login').hidden = true;
      el('exit').hidden = el('panel').hidden = false;
      select('rooms');
    }
    if (tab !== 'rooms') return;
    const view = el('games');
    view.replaceChildren();
    for (const r of data.rooms)
      row(view, [
        r.code,
        modes[r.mode] + (r.quick ? ' · 匹配' : ''),
        r.map,
        r.status,
        r.online + ' / ' + r.capacity,
        r.away,
        duration(r.seconds),
      ]);
    empty(view, '暂无在线对局', 7);
    el('total').textContent = String(data.rooms.length);
    el('connected').textContent = String(data.rooms.reduce((n, r) => n + r.online, 0));
    el('accounts').textContent = String(data.accounts);
    el('presence').textContent = String(data.presence);
    el('time').textContent = new Date().toLocaleTimeString() + ' 更新';
    el('uptime').textContent = '服务运行 ' + duration(data.uptime) + ' · 每 5 秒刷新';
  } finally {
    loading = false;
  }
}
async function players(append = false) {
  const id = ++version;
  if (!append) {
    query = input('query').value.trim();
    cursor = 0;
  }
  const data = await request<{ players: Player[] }>(
    'players?cursor=' + cursor + '&q=' + encodeURIComponent(query),
  );
  if (id !== version) return;
  const list = el('users');
  if (!append) list.replaceChildren();
  for (const p of data.players) {
    cursor = p.id;
    const actions = row(list, [
      p.id,
      p.name,
      p.manager ? '管理员' : p.disabled ? '已停用' : '正常',
    ]).insertCell();
    if (p.manager) continue;
    function add(text: string, action: string) {
      const b = document.createElement('button');
      b.textContent = text;
      b.onclick = () =>
        run(async () => {
          if (!confirm(text + '「' + p.name + '」？' + (action === 'reset' ? '旧临时码将失效。' : ''))) return;
          b.disabled = true;
          try {
            const reply = await request<{ code?: string }>('players', { id: p.id, action });
            if (reply.code) {
              el('code').textContent = reply.code;
              document.querySelector('dialog')!.showModal();
            } else await players();
          } finally {
            b.disabled = false;
          }
        });
      actions.append(b);
    }
    if (!p.disabled) add('生成重置码', 'reset');
    add(p.disabled ? '恢复' : '停用', p.disabled ? 'enable' : 'disable');
  }
  empty(list, '没有匹配的账号', 4);
  el('more').hidden = data.players.length < 50;
}
const list = el('list') as HTMLTextAreaElement;
async function origins(body?: object) {
  const id = ++version;
  list.disabled = true;
  try {
    const data = await request<{ origins: string[] }>('origins', body);
    if (id !== version) return;
    list.value = data.origins.join('\n');
    if (body) message.textContent = '来源已生效';
  } finally {
    list.disabled = false;
  }
}
document.querySelector('dialog')!.onclose = () => {
  el('code').textContent = '';
};
el('login').onsubmit = (e) => {
  e.preventDefault();
  if (loading) return;
  token = input('token').value.trim();
  input('token').value = '';
  run(overview);
};
el('exit').onclick = () => location.reload();
el('refresh').onclick = () => run(overview);
el('search').onsubmit = (e) => {
  e.preventDefault();
  run(() => players());
};
el('more').onclick = () => run(() => players(true));
el('apply').onclick = () => {
  const values = list.value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!list.disabled && confirm(values.length ? '保存新的允许来源？' : '将拒绝所有新的游戏连接，确认清空？'))
    run(() => origins({ origins: values }));
};
el('reset').onclick = () => {
  if (!list.disabled && confirm('恢复后端启动时配置的来源？')) run(() => origins({ reset: true }));
};
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(
  (b) =>
    (b.onclick = () => {
      select(b.dataset.tab!);
      run(() => (tab === 'rooms' ? overview() : tab === 'players' ? players() : origins()));
    }),
);
setInterval(() => {
  if (tab === 'rooms' && !document.hidden) run(overview);
}, 5000);
