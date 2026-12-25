import { crystals } from '../../../shared/festival';
import { progress, costume } from './festival';
import type { Career, Mastery, Rival, Season } from '../../../shared/career.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { many, query } from './sql';
import type { CloudPlayer } from '../../../shared/cloud';
import type { DuelScore } from '../../../shared/protocol.ts';

export async function duelScore(db: D1Database, first: number, second: number): Promise<DuelScore> {
  const r = (await query(
    db,
    `SELECT count(*) FILTER (WHERE result=1) won,
    count(*) FILTER (WHERE result=-1) lost,count(*) FILTER (WHERE result=0) draws
    FROM duels WHERE a=? AND b=?`,
    Math.min(first, second),
    Math.max(first, second),
  ).first<{ won: number; lost: number; draws: number }>())!;
  return { wins: first < second ? [r.won, r.lost] : [r.lost, r.won], draws: r.draws };
}

export function seasonAt(time: number) {
  const date = new Date(time + 8 * 3600000);
  return date.getUTCFullYear() + ' · S' + (1 + Math.floor(date.getUTCMonth() / 3));
}

const xp = '(10 + 4*m.won + 2*m.mvp)';
const totals = 'm.power, count(*) games, sum(m.won) wins, sum(' + xp + ') xp, max(m.feat) feat';
export async function mastery(db: D1Database, id: number) {
  return many<Mastery>(
    db,
    `SELECT ${totals} FROM matches m WHERE m.player=? AND m.verified=1 GROUP BY m.power`,
    id,
  );
}

// 队友不计交手。乱斗看相对名次，多阵营同名次不判胜负。缺少历史阵营的队伍局不猜测。
async function rivals(db: D1Database, id: number) {
  type Pair = { name: string; win: number; a: number; b: number };
  const rows = await many<Pair>(
    db,
    `SELECT p.name, m.rank < n.rank AS win, m.power AS a, n.power AS b
    FROM matches m JOIN matches n ON m.uuid=n.uuid AND n.verified=1 AND m.player<>n.player
    JOIN players p ON n.player=p.id AND p.disabled=0
    WHERE m.verified=1 AND m.player=? AND m.rank<>n.rank AND
      (m.team<>n.team OR m.mode IN ('solo','duel')) ORDER BY m.played DESC,m.id DESC`,
    id,
  );
  const pairs = new Map<string, { row: Rival; mine: Map<number, number>; theirs: Map<number, number> }>();
  for (const { name, win, a, b } of rows) {
    if (!pairs.has(name))
      pairs.set(name, { row: { name, wins: 0, losses: 0, streak: 0 }, mine: new Map(), theirs: new Map() });
    const { row, mine, theirs } = pairs.get(name)!;
    const step = win ? 1 : -1;
    if (row.streak === step * (row.wins + row.losses)) row.streak += step;
    if (win) {
      row.wins++;
      mine.set(a, (mine.get(a) ?? 0) + 1);
    } else {
      row.losses++;
      theirs.set(b, (theirs.get(b) ?? 0) + 1);
    }
  }
  const best = (map: Map<number, number>) => [...map].sort((a, b) => b[1] - a[1])[0]?.[0];
  const duels = await many<{ name: string; wins: number; losses: number; draws: number }>(
    db,
    `
    SELECT p.name, sum(outcome=1) wins, sum(outcome=-1) losses, sum(outcome=0) draws
    FROM (SELECT b rival,result outcome FROM duels WHERE a=? UNION ALL
          SELECT a rival,-result outcome FROM duels WHERE b=?) d
    JOIN players p ON p.id=d.rival AND p.disabled=0 GROUP BY p.id`,
    id,
    id,
  );
  for (const { name, wins, losses, draws } of duels) {
    if (!pairs.has(name))
      pairs.set(name, { row: { name, wins: 0, losses: 0, streak: 0 }, mine: new Map(), theirs: new Map() });
    pairs.get(name)!.row.duel = { wins: [wins, losses], draws };
  }
  return [...pairs.values()].map(({ row, mine, theirs }) => ({
    ...row,
    mine: best(mine),
    theirs: best(theirs),
  }));
}

export async function career(db: D1Database, id: number, power: number, now = Date.now()): Promise<Career> {
  const season = seasonAt(now);
  const seasons = await many<Season>(
    db,
    'SELECT season,points,peak,games FROM seasons WHERE player=? ORDER BY season DESC',
    id,
  );
  const current = seasons.find((s) => s.season === season) ?? { season, points: 0, peak: 0, games: 0 };
  const friends = await many<Career['friends'][number]>(
    db,
    `SELECT p.name, ? season, coalesce(s.points,0) points,
    coalesce(s.peak,0) peak, coalesce(s.games,0) games FROM players p
    LEFT JOIN seasons s ON s.player=p.id AND s.season=?
    WHERE p.disabled=0 AND (p.id=? OR p.id IN (SELECT player FROM friends WHERE owner=?))
    ORDER BY points DESC,peak DESC,p.name`,
    season,
    season,
    id,
    id,
  );
  const leaders = await many<Career['leaders'][number]>(
    db,
    `SELECT p.name, ${totals} FROM matches m
    JOIN players p ON p.id=m.player AND p.disabled=0 WHERE m.verified=1 AND m.power=?
    GROUP BY m.player ORDER BY xp DESC,wins DESC,p.name LIMIT 50`,
    power,
  );
  const last =
    (await query(
      db,
      `SELECT uuid,power,rated,delta,played,${xp} xp,feat FROM matches m
    WHERE player=? AND verified=1 ORDER BY id DESC LIMIT 1`,
      id,
    ).first<Career['last']>()) ?? undefined;
  const opponents = await rivals(db, id);
  const names = Array.from(new Set([...friends, ...leaders, ...opponents].map((v) => v.name)));
  const looks: NonNullable<Career['looks']> = Object.create(null);

  const rows = await many<{ name: string; ink: number; title: number; frame: number }>(
    db,
    'SELECT p.name,c.frame,c.ink,c.title FROM costumes c JOIN players p ON p.id=c.player WHERE p.name IN (SELECT value FROM json_each(?))',
    JSON.stringify(names),
  );
  for (const { name, ...look } of rows) looks[name] = look;
  const earned =
    last &&
    (await query(db, 'SELECT coins,diamonds FROM journeys WHERE player=? AND uuid=?', id, last.uuid).first<{
      coins: number;
      diamonds: number;
    }>());
  const income = earned ? { ...earned, points: crystals(await progress(db, id)) } : undefined;
  return {
    current,
    seasons,
    friends,
    leaders,
    last,
    heroes: await mastery(db, id),
    rivals: opponents,
    ...(Object.keys(looks).length ? { looks } : {}),
    ...(income ? { income } : {}),
  };
}

export async function playerInfo(db: D1Database, id: number): Promise<CloudPlayer | undefined> {
  const now = Date.now();
  const row = await query(
    db,
    `SELECT p.name,coalesce(s.points,0) points FROM players p
      LEFT JOIN seasons s ON s.player=p.id AND s.season=? WHERE p.id=? AND p.disabled=0 AND p.banned_until<=?`,
    seasonAt(now),
    id,
    now,
  ).first<{ name: string; points: number }>();
  if (!row) return;
  const [look, stats, heroes] = await Promise.all([costume(db, id), progress(db, id), mastery(db, id)]);
  return { id, ...row, look, crystals: crystals(stats), mastery: heroes };
}
