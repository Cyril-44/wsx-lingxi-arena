import type { Database } from './database';
import { balance, type Balance } from './wallet';

export type Grant = Balance & { request: string; name: string; reason: string };
type Entry = Omit<Grant, 'request'> & { id: number; created: number; coinsAfter: number; diamondsAfter: number };
export type Ledger = Balance & { name: string; history: Entry[]; more: boolean };
const fail = (status: number, error: string) => ({ status, value: { error } });
const number = (v: string) => typeof v === 'string' && /^[1-9]\d*$/.test(v) && Number.isSafeInteger(Number(v));
const amount = (n: number) => Number.isSafeInteger(n) && n >= 0;
const account = (db: Database, id: number) => db.one<{name: string}>('SELECT name FROM players WHERE id=?', id);

export function ledger(db: Database, raw: string, before?: string) {
  if (!number(raw) || (before !== undefined && !number(before))) return fail(400, '无效的账号或记录编号');
  const player = Number(raw);
  const target = account(db, player);
  if (!target) return fail(404, '找不到账号');
  const rows = db.many<Entry>(`SELECT id,name,created,coins,diamonds,reason,
    coins_after AS coinsAfter,diamonds_after AS diamondsAfter
    FROM wallet_grants WHERE player=? AND id<? ORDER BY id DESC LIMIT 21`,
    player, before ? Number(before) : Number.MAX_SAFE_INTEGER);
  const value: Ledger = { ...target, ...balance(db, player), history: rows.slice(0, 20), more: rows.length > 20 };
  return { status: 200, value };
}

export function grant(db: Database, raw: string, body: Grant) {
  if (!number(raw) || !body || typeof body.name !== 'string' || typeof body.request !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.request))
    return fail(400, '发放请求无效，请重新打开钱包');
  const { request, coins, diamonds, name } = body;
  if (!amount(coins) || !amount(diamonds) || !(coins || diamonds))
    return fail(400, '请填写非负整数，至少发放一种货币');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > 120) return fail(400, '请填写 1 至 120 字的发放原因');
  const player = Number(raw);
  let committed = false;
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    const prior = db.one<Grant & {player: number; id: number}>('SELECT * FROM wallet_grants WHERE request=?', request);
    if (prior) {
      if (prior.player !== player || prior.coins !== coins || prior.diamonds !== diamonds ||
          prior.name !== name || prior.reason !== reason) return fail(409, '请求编号已用于其他发放');
      return { status: 200, value: { id: prior.id } };
    }
    const target = account(db, player);
    if (!target) return fail(404, '找不到账号');
    if (target.name !== name) return fail(409, '账号昵称已变更，请刷新后核对');
    const current = balance(db, player);
    const gold = current.coins + coins, gems = current.diamonds + diamonds;
    if (!amount(gold) || !amount(gems)) return fail(400, '发放后余额超过可用范围');
    const result = db.run(`INSERT INTO wallet_grants
      (request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
      VALUES(?,?,?,?,?,?,?,?,?)`, request, player, name, Date.now(), coins, diamonds, reason, gold, gems);
    db.raw.exec('COMMIT');
    committed = true;
    return { status: 200, value: { id: Number(result.lastInsertRowid) } };
  } finally {
    if (!committed) db.raw.exec('ROLLBACK');
  }
}
