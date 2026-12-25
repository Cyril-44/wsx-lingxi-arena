import { closing, crystals, midnight, opening, plain, second, shop, unlocked,
  type FestivalPage, type Look, type Slot, type Stats } from '../../shared/festival.ts';
import type { Score } from '../../shared/accounts.ts';
import type { Database } from './database.ts';

export type Journey = { gifts:number; dodges:number; reversals:number };
const day=86400000;
export function earn(db:Database, player:number, r:Score, j:Journey) {
  if (r.played<opening) return;
  const start=Math.floor((r.played+28800000)/day)*day-28800000;
  const first=!db.one('SELECT 1 FROM journeys WHERE player=? AND played>=? AND played<? LIMIT 1',player,start,start+day);
  const coins=20+10*r.won+Math.min(20,j.gifts*2);
  db.run('INSERT INTO journeys VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(player,uuid) DO NOTHING',
    player,r.uuid,r.played,r.power,r.won,r.kills,r.mvp,+(r.arena===9),j.gifts,j.dodges,j.reversals,coins,first?5:1);
}
export function costume(db:Database,id:number) {
  return db.one<Look>('SELECT frame,ink,title FROM costumes WHERE player=?',id) ?? plain();
}
export function progress(db:Database,id:number) {
  const stats=db.one<Stats>(`SELECT count(*) games,total(won) wins,total(kills) kills,total(mvp) mvp,total(snow) snow,
    total(gifts) gifts,total(dodges) dodges,total(reversals) reversals,count(DISTINCT power) roles,
    count(DISTINCT (played+28800000)/86400000) days,total(snow AND played>=?) newYear
    FROM journeys WHERE player=? AND played>=? AND played<?`,second,id,opening,closing)!;
  const pairs=db.one<{duels:number;repeat:number}>(`SELECT total(n) duels,coalesce(max(n),0) repeat FROM (
    SELECT count(*) n FROM duels d JOIN journeys j ON j.uuid=d.uuid AND j.player=?
    WHERE (a=? OR b=?) AND d.played>=? AND d.played<? GROUP BY a,b)`,id,id,id,opening,closing)!;
  return {...stats,...pairs};
}
export function festival(db:Database,id:number,now:number):FestivalPage {
  const stats=progress(db,id);
  const balance=db.one<{coins:number;diamonds:number}>(`SELECT total(coins) coins,total(diamonds) diamonds FROM (
    SELECT coins,diamonds FROM journeys WHERE player=? UNION ALL SELECT -coins,-diamonds FROM purchases WHERE player=?)`,id,id)!;
  const begin=Date.parse('2026-01-01T00:00:00+08:00');
  const year=db.one<{games:number;kills:number;mvp:number}>(`SELECT count(*) games,total(kills) kills,total(mvp) mvp
    FROM matches WHERE verified=1 AND player=? AND played>=? AND played<?`,id,begin,midnight)!;
  const power=db.one<{power:number}>(`SELECT power FROM matches WHERE verified=1 AND player=? AND played>=? AND played<?
    GROUP BY power ORDER BY count(*) DESC,power LIMIT 1`,id,begin,midnight)?.power;
  const peak=db.one<{n:number}>("SELECT coalesce(max(peak),0) n FROM seasons WHERE player=? AND season LIKE '2026%'",id)!.n;
  const rival=db.one<{rival:string;wins:number;losses:number}>(`SELECT p.name rival,total(m.rank<n.rank) wins,total(m.rank>n.rank) losses
    FROM matches m JOIN matches n ON n.uuid=m.uuid AND n.player<>m.player AND n.verified=1 JOIN players p ON p.id=n.player AND p.disabled=0
    WHERE m.player=? AND m.verified=1 AND m.played>=? AND m.played<? AND (m.team<>n.team OR m.mode IN ('solo','duel'))
    GROUP BY p.id ORDER BY count(*) DESC,p.id LIMIT 1`,id,begin,midnight);
  return {now,look:costume(db,id),points:crystals(stats),stats,...balance,
    owned:db.many<{item:number}>('SELECT item FROM purchases WHERE player=?',id).map(i=>i.item),
    year:{...year,power,peak,wins:0,losses:0,...rival}};
}
export function wardrobe(db:Database,id:number,now:number,item?:number,look?:Look) {
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    const page=festival(db,id,now);
    if (item!==undefined) {
      if (!Number.isInteger(item) || !shop[item]) return '商品不存在';
      const [,,coins,diamonds]=shop[item];
      if (page.owned.includes(item)) return '已拥有该外观';
      if (page.coins<coins || page.diamonds<diamonds) return '金币或钻石不足';
      db.run('INSERT INTO purchases VALUES(?,?,?,?,?)',id,item,now,coins,diamonds);
      page.coins-=coins; page.diamonds-=diamonds; page.owned.push(item);
    } else {
      if (!look || !(['frame','ink','title'] as Slot[]).every(k=>Number.isInteger(look[k]) && unlocked(page,k,look[k]))) return '请先解锁外观';
      db.run('INSERT OR REPLACE INTO costumes VALUES(?,?,?,?)',id,look.frame,look.ink,look.title);
      page.look={frame:look.frame,ink:look.ink,title:look.title};
    }
    db.raw.exec('COMMIT');
    return page;
  } finally {
    if (db.raw.isTransaction) db.raw.exec('ROLLBACK');
  }
}
