import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startLocal } from './local';
import { rules } from '../../shared/simulation/version';
import type { Settlement } from '../../shared/cloud';
import { routes } from '../../shared/routes';

const origin = 'http://127.0.0.1:5173',
  admin = crypto.randomUUID();
const local = await startLocal({ origin, admin, measure: true, deferGame: true });
const key = 'a'.repeat(64),
  name = '样本一';
const ticks = process.platform === 'linux' ? Number(execFileSync('getconf', ['CLK_TCK'])) : 0;
// Whole workerd processes incl. local SQL, DO and transport. Not CF billing CPU.
function cpu(pid: number): number {
  if (!ticks) return 0;
  try {
    const stat = readFileSync('/proc/' + pid + '/stat', 'utf8').split(' ');
    const own = stat[1] === '(workerd)' ? Number(stat[13]) + Number(stat[14]) : 0;
    const children = readFileSync('/proc/' + pid + '/task/' + pid + '/children', 'utf8')
      .trim()
      .split(' ')
      .filter(Boolean);
    return (own * 1000) / ticks + children.reduce((n, id) => n + cpu(+id), 0);
  } catch {
    return 0;
  }
}
async function call(path: string, body?: object) {
  const result = await fetch(local.endpoint + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      origin,
      'x-sample': local.secret,
      authorization: 'Bearer ' + (path.startsWith('/admin/') ? admin : local.secret),
    },
    body: JSON.stringify(body),
  });
  if (!result.ok) throw Error(path + ' ' + result.status);
  return (await result.json()) as { stats: { read: number; write: number; sql: number }; bytes?: number; session?: string };
}
type Reply = Awaited<ReturnType<typeof call>>;
async function sample(label: string, run: () => Promise<Reply>, count = 1) {
  const before = cpu(local.pid);
  let read = 0,
    write = 0,
    sql = 0;
  for (let i = 0; i < count; i++) {
    const { stats } = await run();
    read += stats.read;
    write += stats.write;
    sql += stats.sql;
  }
  const used = cpu(local.pid) - before;
  console.log(
    [
      label,
      count,
      read / count,
      write / count,
      sql / count,
      count >= 10 && used ? (used / count).toFixed(2) : '-',
    ].join(','),
  );
}
function finished(size: number): Settlement {
  const uuid = crypto.randomUUID(),
    played = Date.now(),
    ids = Array.from({ length: size }, (_, i) => i + 1);
  return {
    uuid,
    played,
    seconds: 240,
    mode: 'tower',
    participants: size,
    roster: {
      room: 'ABCDEFGH',
      capacity: 10,
      source: 'quick',
      arena: 0,
      reason: null,
      members: ids.map((player) => ({ player, power: player, slot: player - 1, takeover: 0 })),
    },
    rows: ids.map((id) => [
      id,
      {
        uuid,
        played,
        mode: 'tower',
        power: id,
        arena: 0,
        online: 1,
        rank: 2 - (id % 2),
        won: id % 2,
        mvp: +(id === 1),
        kills: 1,
        deaths: 1,
        assists: 0,
        damage: 500,
      },
    ]),
    details: ids.map((id) => [
      id,
      {
        team: 2 - (id % 2),
        journey: { gifts: 0, dodges: 1, reversals: 1 },
        feat: true,
        rated: size === 10,
        win: id % 2 === 1,
      },
    ]),
  };
}
try {
  const profile = (action: string, fields: object = {}) => call(routes.profile, { action, name, ...fields });
  console.log('scenario,count,rows_read,rows_written,statements,local_process_cpu_ms');
  await sample('register', () => profile('register', { key }));
  for (const n of [0, 200, 1000]) {
    const seed = await call('/seed?n=' + n); console.error("Database bytes", n, seed.bytes);
    let token: string | undefined;
    await sample('login-' + n, async () => {
      const r = await profile('history', { login: true, key });
      token = r.session;
      return r;
    });
    if (!token) throw Error('No token');
    if (n === 200) {
      await sample('password', () => profile('history', { key }), 12);
      await sample('token', () => profile('history', { token }), 12);
      await sample(
        'heartbeat',
        () => call('/internal/heartbeat', { rules, rooms: [], directory: [], incidents: [], uptime: 100 }),
        20,
      );
      await sample('adminOverview', () => call('/admin/api/overview'), 15);
      await sample('adminLive', () => call('/admin/api/live'), 15);
      await sample('adminTrafficLive', () => call('/admin/api/network?live=1'), 15);
      await sample('cards', () => call(routes.cards + '?manifest=1'), 15);
    }
    await call('/age');
    await sample('pulse-' + n, () => profile('pulse', { token }));
    await sample('history-' + n, () => profile('history', { token }));
    await sample('admit-' + n, () => profile('admit', { token }));
    if (n === 1000) {
      const game = { kind: 'private', mode: 'tower', power: 6 };
      await sample('activityStart', () => profile('pulse', { token, activity: { revision: 1, game } }));
      await sample('adminActivity', () => call('/admin/api/players/live'));
      await sample('activityStop', () => profile('pulse', { token, activity: { revision: 2, game: null } }));
      const controls = { device: 'touch', layout: { move: { x: 1000, y: 6500, size: 105 } } };
      await sample('saveControls', () => profile('controls', { token, controls }));
      await sample('adminCredentials', () => call('/admin/api/players/1/details'));
    }
    await sample('seat-' + n, () => call('/seat'));
    await sample('career-' + n, () => profile('career', { token, power: 1 }));
    for (const action of ['leaders', 'rivals', 'rewards'])
      await sample(action + '-' + n, () => profile(action, { token, power: 1 }));
    await sample('festival-' + n, () => profile('festival', { token }));
    await sample('adminHistory-' + n, () => call('/admin/api/history'));
    if (n === 1000) {
      await sample('settle10', () => call('/internal/settle', finished(10)));
      await sample('settle1', () => call('/internal/settle', finished(1)));
      const buckets = Array.from({ length: 10 }, (_, i) => ({
        hour: 1,
        kind: 'test' + i,
        room: 'ABCDEFGH',
        mode: 'tower',
        up: 100,
        down: 200,
        rx: 8,
        tx: 4,
      }));
      const update = () =>
        call('/internal/heartbeat', {
          rules,
          rooms: [],
          directory: [],
          incidents: [],
          uptime: 100,
          traffic: { buckets },
        });
      await sample('trafficNew', update);
      await sample('trafficUpdate', update);
    }
    await sample('leave-' + n, () => profile('pulse', { token, leave: true }));
  }
} finally {
  await local.stop();
}
