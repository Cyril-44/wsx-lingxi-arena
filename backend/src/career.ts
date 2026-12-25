import {crystals} from '../../shared/festival';
import {progress} from './festival';
import type { Career, Mastery, Rival, Season } from '../../shared/career.ts';
import type { Database } from './database.ts';
import type { DuelScore } from '../../shared/protocol.ts';

export function duelScore(db: Database, first: number, second: number): DuelScore {
  const r = db.one<{won:number;lost:number;draws:number}>(`SELECT count(*) FILTER (WHERE result=1) won,
    count(*) FILTER (WHERE result=-1) lost,count(*) FILTER (WHERE result=0) draws
    FROM duels WHERE a=? AND b=?`,Math.min(first,second),Math.max(first,second))!;
  return { wins: first < second ? [r.won,r.lost] : [r.lost,r.won], draws: r.draws };
}

export function seasonAt(time: number) {
  const date = new Date(time + 8 * 3600000);
  return date.getUTCFullYear() + ' · S' + (1 + Math.floor(date.getUTCMonth() / 3));
}

export function rate(db: Database, id: number, played: number, win: boolean) {
  const season = seasonAt(played);
  const old = db.one<Season>('SELECT points FROM seasons WHERE player=? AND season=?', id, season)?.points ?? 0;
  const points = Math.max(0, old + (win ? 25 : -15));
  db.run(`INSERT INTO seasons(player,season,points,peak,games) VALUES(?,?,?,?,1)
    ON CONFLICT(player,season) DO UPDATE SET points=excluded.points, peak=max(peak,excluded.points), games=games+1`,
    id, season, points, points);
  return points - old;
}

const xp = '(10 + 4*m.won + 2*m.mvp)';
const totals = 'm.power, count(*) games, sum(m.won) wins, sum(' + xp + ') xp, max(m.feat) feat';
export function mastery(db: Database, id: number) {
  return db.many<Mastery>(`SELECT ${totals} FROM matches m WHERE m.player=? AND m.verified=1 GROUP BY m.power`, id);
}

// 队友不计交手。乱斗看相对名次，多阵营同名次不判胜负。缺少历史阵营的队伍局不猜测。
function rivals(db: Database, id: number) {
  type Pair = { name: string; win: number; a: number; b: number };
  const rows = db.many<Pair>(`SELECT p.name, m.rank < n.rank AS win, m.power AS a, n.power AS b
    FROM matches m JOIN matches n ON m.uuid=n.uuid AND n.verified=1 AND m.player<>n.player
    JOIN players p ON n.player=p.id AND p.disabled=0
    WHERE m.verified=1 AND m.player=? AND m.rank<>n.rank AND
      (m.team<>n.team OR m.mode IN ('solo','duel')) ORDER BY m.played DESC,m.id DESC`, id);
  const pairs = new Map<string,{ row: Rival; mine: Map<number, number>; theirs: Map<number,number> }>();
  for (const { name, win, a, b } of rows) {
    if (!pairs.has(name)) pairs.set(name, { row: { name, wins: 0, losses: 0, streak: 0 }, mine: new Map(), theirs: new Map() });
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
  const best = (map: Map<number,number>) => [...map].sort((a,b) => b[1] - a[1])[0]?.[0];
  const duels = db.many<{name:string;wins:number;losses:number;draws:number}>(`
    SELECT p.name, sum(outcome=1) wins, sum(outcome=-1) losses, sum(outcome=0) draws
    FROM (SELECT b rival,result outcome FROM duels WHERE a=? UNION ALL
          SELECT a rival,-result outcome FROM duels WHERE b=?) d
    JOIN players p ON p.id=d.rival AND p.disabled=0 GROUP BY p.id`,id,id);
  for (const {name,wins,losses,draws} of duels) {
    if (!pairs.has(name)) pairs.set(name,{row:{name,wins:0,losses:0,streak:0},mine:new Map(),theirs:new Map()});
    pairs.get(name)!.row.duel = { wins: [wins,losses], draws };
  }
  return [...pairs.values()].map(({row,mine,theirs}) => ({ ...row, mine: best(mine), theirs: best(theirs) }));
}

export function career(db: Database, id: number, power: number, now = Date.now()): Career {
  const season = seasonAt(now);
  const seasons = db.many<Season>('SELECT season,points,peak,games FROM seasons WHERE player=? ORDER BY season DESC',id);
  const current = seasons.find(s => s.season === season) ?? { season, points: 0, peak: 0, games: 0 };
  const friends = db.many<Career['friends'][number]>(`SELECT p.name, ? season, coalesce(s.points,0) points,
    coalesce(s.peak,0) peak, coalesce(s.games,0) games FROM players p
    LEFT JOIN seasons s ON s.player=p.id AND s.season=?
    WHERE p.disabled=0 AND (p.id=? OR p.id IN (SELECT player FROM friends WHERE owner=?))
    ORDER BY points DESC,peak DESC,p.name`,season,season,id,id);
  const leaders = db.many<Career['leaders'][number]>(`SELECT p.name, ${totals} FROM matches m
    JOIN players p ON p.id=m.player AND p.disabled=0 WHERE m.verified=1 AND m.power=?
    GROUP BY m.player ORDER BY xp DESC,wins DESC,p.name LIMIT 50`,power);
  const last = db.one<Career['last']>(`SELECT uuid,power,rated,delta,played,${xp} xp,feat FROM matches m
    WHERE player=? AND verified=1 ORDER BY id DESC LIMIT 1`,id);
  const opponents=rivals(db,id);
  const names=Array.from(new Set([...friends,...leaders,...opponents].map(v=>v.name)));
  const looks:NonNullable<Career['looks']>=Object.create(null);
  for(let i=0;i<names.length;i+=400) {
    const chunk=names.slice(i,i+400);
    const rows=db.many<{name:string;ink:number;title:number;frame:number}>(
      'SELECT p.name,c.frame,c.ink,c.title FROM costumes c JOIN players p ON p.id=c.player WHERE p.name IN ('+chunk.map(()=>'?').join(',')+')',...chunk);
    for(const {name,...look} of rows)looks[name]=look;
  }
  const earned=last && db.one<{coins:number;diamonds:number}>('SELECT coins,diamonds FROM journeys WHERE player=? AND uuid=?',id,last.uuid);
  const income=earned?{...earned,points:crystals(progress(db,id))}:undefined;
  return { current, seasons, friends, leaders, last, heroes: mastery(db,id), rivals: opponents,
    ...(Object.keys(looks).length?{looks}:{}),...(income?{income}:{}) };
}
