import type { D1Database } from '@cloudflare/workers-types';
import { fail, json } from '../profile/auth';
import { balance } from '../profile';
import { reader } from './db';

type Entry = Omit<Grant, 'request'> & {id:number;created:number;coinsAfter:number;diamondsAfter:number};
export type Ledger = {name:string;coins:number;diamonds:number;history:Entry[];more:boolean};
export type Grant = { request: string; coins: number; diamonds: number; name: string; reason: string };
const amount = (n: number) => Number.isSafeInteger(n) && n >= 0;
export async function wallet(db: D1Database, id: number, before: number, grant?: Grant) {
  if (!amount(id) || !amount(before)) return fail('无效的账号或记录编号');
  const target = await db.prepare('SELECT name FROM players WHERE id=?').bind(id).first<{ name: string }>();
  if (!target) return fail('找不到账号', 404);
  if (!grant) {
    const history = await reader(db).many<Entry>(
      `SELECT id,name,created,coins,diamonds,reason,
      coins_after coinsAfter,diamonds_after diamondsAfter FROM wallet_grants
      WHERE player=? AND id<? ORDER BY id DESC LIMIT 21`,
      id,
      before,
    );
    return json({
      ...target,
      ...(await balance(db, id)),
      history: history.slice(0, 20),
      more: history.length > 20,
    });
  }
  const { name, request, coins, diamonds } = grant;
  const reason = typeof grant.reason === 'string' ? grant.reason.trim() : '';
  if (
    !amount(coins) ||
    !amount(diamonds) ||
    !(coins || diamonds) ||
    !reason ||
    reason.length > 120 ||
    typeof name !== 'string' ||
    typeof request !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(request)
  )
    return fail('请核对账号、发放金额和原因');
  // Balance and name are checked in the same statement as the grant.
  await db
    .prepare(
      `WITH funds AS (
      SELECT total(coins)+? gold,total(diamonds)+? gems FROM (
        SELECT coins,diamonds FROM journeys WHERE player=?
        UNION ALL SELECT coins,diamonds FROM wallet_grants WHERE player=?
        UNION ALL SELECT -coins,-diamonds FROM purchases WHERE player=?))
    INSERT INTO wallet_grants(request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
    SELECT ?,id,name,?,?,?,?,gold,gems FROM players,funds WHERE id=? AND name=? COLLATE BINARY
      AND max(gold,gems)<=9007199254740991 ON CONFLICT(request) DO NOTHING`,
    )
    .bind(coins, diamonds, id, id, id, request, Date.now(), coins, diamonds, reason, id, name)
    .run();
  const row = await db
    .prepare('SELECT * FROM wallet_grants WHERE request=?')
    .bind(request)
    .first<Grant & { id: number; player: number }>();
  if (
    !row ||
    row.player !== id ||
    row.name !== name ||
    row.coins !== coins ||
    row.diamonds !== diamonds ||
    row.reason !== reason
  )
    return fail('发放编号冲突、账号已变更或余额超限，请核对记录', 409);
  return json({ id: row.id });
}
