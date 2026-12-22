import { validName } from '../../shared/accounts';
import { manage, type AccountContext } from './accounts';
import { createHash, randomUUID } from 'node:crypto';

export type PlayerRow = {
  id: number;
  name: string;
  disabled: number;
  until: number;
  manager: number;
  online: number;
  login: number | null;
  duration: number;
  created: number;
};
const sorts = {
  id: 'p.id',
  name: 'p.name',
  state: 'p.disabled,until',
  online: 'online',
  login: 'login',
  duration: 'duration',
  created: 'created',
};
export function listPlayers(a: AccountContext, q: Record<string, string>) {
  const offset = Number(q.offset || 0);
  if (!Number.isSafeInteger(offset) || offset < 0) throw Object.assign(Error('无效页码'), { statusCode: 400 });
  const order = Object.hasOwn(sorts, q.sort) ? sorts[q.sort as keyof typeof sorts] : sorts.id;
  const dir = q.dir === 'desc' ? 'DESC' : 'ASC';
  const search = String(q.q || '')
    .trim()
    .slice(0, 32);
  a.online!.sample();
  const now = Date.now();
  const rows = a.db.many<PlayerRow>(
    `SELECT p.id,p.name,p.created,p.disabled,
 CASE WHEN p.banned_until>? THEN p.banned_until ELSE 0 END AS until,
 p.id=? AND p.name=? COLLATE BINARY AS manager,c.id IS NOT NULL AS online,
 p.last_login AS login,p.online_ms+coalesce(max(0,?-c.since),0) AS duration
 FROM players p LEFT JOIN connected c ON c.id=p.id
 WHERE instr(lower(p.name),lower(?))>0 OR CAST(p.id AS TEXT)=?
 ORDER BY ${order
   .split(',')
   .map((key) => key + ' ' + dir)
   .join(',')},p.id LIMIT 51 OFFSET ?`,
    now,
    a.adminId || '',
    a.adminName || '',
    now,
    search,
    search,
    offset,
  );
  return { players: rows.slice(0, 50), more: rows.length > 50 };
}
export type Operation = { id?: number; ids?: number[]; action?: string; name?: string };
export async function operate(a: AccountContext, body: Operation) {
  const ids = body.ids ?? [body.id!],
    action = body.action || '';
  const fail = (error: string) => ({ status: 400, value: { error } });
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 200 ||
    new Set(ids).size !== ids.length ||
    ids.some((i) => !Number.isSafeInteger(i) || i < 1) ||
    !['disable', 'enable', 'unban', 'kick', 'rename', 'reset'].includes(action)
  )
    return fail('请选择 1 至 200 个账号和操作');
  const { db } = a;
  const rows = db.many<Pick<PlayerRow, 'name' | 'id' | 'disabled'>>(
    'SELECT id,name,disabled FROM players WHERE id IN (' + ids.map(() => '?').join(',') + ')',
    ...ids,
  );
  if (rows.length !== ids.length) return fail('账号不存在，请刷新');
  if (rows.some((p) => String(p.id) === a.adminId && p.name === a.adminName)) return fail('管理员账号受保护');
  const id = ids[0];
  if (action === 'reset' || action === 'rename') {
    if (ids.length !== 1) return fail('请只选择一个账号');
    if (action === 'reset') return manage(a, { id, issue: true });
    const name = body.name;
    if (!validName(name) || name === rows[0].name || name === a.adminName)
      return fail('请填写其他昵称，限 2–12 个汉字、字母或数字');
    if (rows[0].disabled) return fail('请先恢复账号');
    const code = randomUUID().replaceAll('-', '').toUpperCase(),
      until = Date.now() + 900000;
    const result = db.run(
      'UPDATE OR IGNORE players SET name=?,verifier=?,reset_hash=?,reset_until=? WHERE id=?',
      name,
      randomUUID(),
      createHash('sha256').update(code).digest('hex'),
      until,
      id,
    );
    if (!result.changes) return fail('昵称已被占用');
    a.kick?.(id);
    a.online?.revoke(id);
    return { status: 200, value: { code, until } };
  }
  if (action !== 'kick') {
    const set =
      action === 'unban'
        ? 'banned_until=0'
        : action === 'disable'
          ? 'disabled=1,reset_hash=NULL,reset_until=NULL'
          : 'disabled=0';
    db.run('UPDATE players SET ' + set + ' WHERE id IN (' + ids.map(() => '?').join(',') + ')', ...ids);
  }
  for (const player of ids) {
    if (action === 'unban') a.clear?.(player);
    if (action === 'kick' || action === 'disable') a.kick?.(player);
  }
  if (action === 'disable') a.online?.revoke(...ids);
  return { status: 200, value: { ok: true } };
}
