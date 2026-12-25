import type { D1Database } from '@cloudflare/workers-types';
import {
  closing,
  crystals,
  midnight,
  opening,
  plain,
  second,
  shop,
  unlocked,
  type FestivalPage,
  type Look,
  type Slot,
  type Stats,
  type Wallet,
} from '../../../shared/festival';
import { query, many } from './sql';

export async function costume(db: D1Database, id: number) {
  return (
    (await query(db, 'SELECT frame,ink,title FROM costumes WHERE player=?', id).first<Look>()) ?? plain()
  );
}
export async function progress(db: D1Database, id: number) {
  const [stats, pairs] = await db.batch<Partial<Stats>>([
    query(
      db,
      `SELECT count(*) games,total(won) wins,total(kills) kills,total(mvp) mvp,total(snow) snow,
      total(gifts) gifts,total(dodges) dodges,total(reversals) reversals,count(DISTINCT power) roles,
      count(DISTINCT (played+28800000)/86400000) days,total(snow AND played>=?) newYear
      FROM journeys WHERE player=? AND played>=? AND played<?`,
      second,
      id,
      opening,
      closing,
    ),
    query(
      db,
      `SELECT total(n) duels,coalesce(max(n),0) repeat FROM (
      SELECT count(*) n FROM duels d JOIN journeys j ON j.uuid=d.uuid AND j.player=?
      WHERE (a=? OR b=?) AND d.played>=? AND d.played<? GROUP BY a,b)`,
      id,
      id,
      id,
      opening,
      closing,
    ),
  ]);
  return { ...stats.results[0], ...pairs.results[0] } as Stats;
}
const funds = `SELECT total(coins) coins, total(diamonds) diamonds FROM (
  SELECT coins, diamonds FROM journeys WHERE player=?
  UNION ALL SELECT coins, diamonds FROM wallet_grants WHERE player=?
  UNION ALL SELECT -coins, -diamonds FROM purchases WHERE player=?
)`;
export async function balance(db: D1Database, id: number) {
  return (await query(db, funds, id, id, id).first<Pick<Wallet, 'coins' | 'diamonds'>>())!;
}
export async function festival(db: D1Database, id: number, now: number): Promise<FestivalPage> {
  const begin = Date.parse('2026-01-01T00:00:00+08:00');
  const [stats, look, wallet, owned, year, power, peak, rival] = await Promise.all([
    progress(db, id),
    costume(db, id),
    balance(db, id),
    many<{ item: number }>(db, 'SELECT item FROM purchases WHERE player=?', id),
    query(
      db,
      `SELECT count(*) games,total(kills) kills,total(mvp) mvp
      FROM matches WHERE verified=1 AND player=? AND played>=? AND played<?`,
      id,
      begin,
      midnight,
    ).first<{ games: number; kills: number; mvp: number }>(),
    query(
      db,
      `SELECT power FROM matches WHERE verified=1 AND player=? AND played>=? AND played<?
      GROUP BY power ORDER BY count(*) DESC,power LIMIT 1`,
      id,
      begin,
      midnight,
    ).first<number>('power'),
    query(
      db,
      "SELECT coalesce(max(peak),0) n FROM seasons WHERE player=? AND season LIKE '2026%'",
      id,
    ).first<number>('n'),
    query(
      db,
      `SELECT p.name rival,total(m.rank<n.rank) wins,total(m.rank>n.rank) losses
      FROM matches m JOIN matches n ON n.uuid=m.uuid AND n.player<>m.player AND n.verified=1 JOIN players p ON p.id=n.player AND p.disabled=0
      WHERE m.player=? AND m.verified=1 AND m.played>=? AND m.played<? AND (m.team<>n.team OR m.mode IN ('solo','duel'))
      GROUP BY p.id ORDER BY count(*) DESC,p.id LIMIT 1`,
      id,
      begin,
      midnight,
    ).first<{ rival: string; wins: number; losses: number }>(),
  ]);
  return {
    now,
    look,
    points: crystals(stats),
    stats,
    ...wallet,
    owned: owned.map((i) => i.item),
    year: { ...year!, power: power ?? undefined, peak: peak!, wins: 0, losses: 0, ...rival },
  };
}
export async function wardrobe(db: D1Database, id: number, now: number, item?: number, look?: Look) {
  if (item !== undefined) {
    if (!Number.isInteger(item) || !shop[item]) return '商品不存在';
    const [, , coins, diamonds] = shop[item];
    // Read the ledger and debit in the same statement, including concurrent purchases.
    const saved = await query(
      db,
      `INSERT OR IGNORE INTO purchases SELECT ?,?,?,?,? FROM (${funds})
        WHERE coins>=? AND diamonds>=?`,
      id,
      item,
      now,
      coins,
      diamonds,
      id,
      id,
      id,
      coins,
      diamonds,
    ).run();
    if (!saved.meta.changes) {
      return (await query(db, 'SELECT 1 FROM purchases WHERE player=? AND item=?', id, item).first())
        ? '已拥有该外观'
        : '金币或钻石不足';
    }
    return festival(db, id, now);
  }
  const page = await festival(db, id, now);
  if (
    !look ||
    !(['frame', 'ink', 'title'] as Slot[]).every(
      (k) => Number.isInteger(look[k]) && unlocked(page, k, look[k]),
    )
  )
    return '请先解锁外观';
  await query(
    db,
    'INSERT OR REPLACE INTO costumes VALUES(?,?,?,?)',
    id,
    look.frame,
    look.ink,
    look.title,
  ).run();
  page.look = { frame: look.frame, ink: look.ink, title: look.title };
  return page;
}
