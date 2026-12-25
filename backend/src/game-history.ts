import { isMode } from '../../shared/modes';
import { CAST } from '../../shared/powers';
import { arenas } from '../../shared/maps';
import type { Database } from './database';
import type { Room, BattleRoom } from './rooms/host';

export function roomRecord(room: BattleRoom) {
  return {
    source: room.config.casual ? 'casual' : room.quick ? 'quick' : 'room',
    arena: room.config.map,
    room: room.code,
    capacity: room.config.seats.length,
    reason: room.game?.reason || null,
    members: Array.from(room.players, ([slot, player]) => ({
      slot,
      player,
      power: room.config.seats[slot]?.p ?? null,
      takeover: +room.inherited.has(slot),
    })),
  };
}

export function recordRoster(db: Database, uuid: string, record: ReturnType<typeof roomRecord>) {
  db.run(
    'UPDATE game_history SET source=?,arena=?,room=?,capacity=?,reason=? WHERE uuid=?',
    record.source,
    record.arena,
    record.room,
    record.capacity,
    record.reason,
    uuid,
  );
  const add = db.raw.prepare(
    'INSERT OR IGNORE INTO game_members(uuid,player,slot,power,takeover) VALUES(?,?,?,?,?)',
  );
  for (const m of record.members) add.run(uuid, m.player, m.slot, m.power, m.takeover);
}

// A room that emptied or stopped mid-game must not award results or count as a completion.
export function interrupted(db: Database, room: Room) {
  if (!room.started || room.finished || !room.players.size) return;
  db.raw.exec('BEGIN IMMEDIATE');
  try {
    const saved = db.run(
      `INSERT OR IGNORE INTO game_history(uuid,ended,mode,source,seconds,participants)
      VALUES(?,?,?,'aborted',?,?)`,
      room.matchId,
      Date.now(),
      room.config.mode,
      Math.round(room.tick / 60),
      room.players.size,
    );
    if (saved.changes)
      recordRoster(db, room.matchId, { ...roomRecord(room), source: 'aborted', reason: '对局中断，未结算' });
    db.raw.exec('COMMIT');
  } catch (e) {
    db.raw.exec('ROLLBACK');
    throw e;
  }
}

type Game = {
  uuid: string;
  ended: number;
  mode: string;
  source: string;
  arena: number | null;
  room: string | null;
  seconds: number | null;
  participants: number | null;
  capacity: number | null;
  reason: string | null;
  draw: number;
};
type Member = {
  uuid: string;
  player: number;
  name: string;
  alias: string | null;
  slot: number | null;
  power: number | null;
  takeover: number;
  verified: number | null;
  rank: number | null;
  won: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  damage: number | null;
  siege: number | null;
  towers: number | null;
  mvp: number | null;
  silver: number | null;
  team: number | null;
  rated: number | null;
  delta: number | null;
};
function invalid(): never {
  throw Object.assign(Error('查询条件无效'), { statusCode: 400 });
}
function day(s: string) {
  const time = Date.parse(s + 'T00:00:00Z');
  if (
    !/^\d{4}-\d\d-\d\d$/.test(s) ||
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== s
  )
    invalid();
  return time - 28800000;
}
export function gameHistory(db: Database, q: Record<string, string>) {
  if (Object.values(q).some((v) => typeof v !== 'string' || v.length > 128)) invalid();
  const where: string[] = [],
    args: (string | number)[] = [];
  if (q.mode) {
    if (!isMode(q.mode)) invalid();
    where.push('h.mode=?');
    args.push(q.mode);
  }
  if (q.source) {
    if (!['quick', 'room', 'casual', 'server', 'auto', 'rtc', 'legacy', 'aborted'].includes(q.source))
      invalid();
    where.push('h.source=?');
    args.push(q.source);
  }
  if (q.from) {
    where.push('h.ended>=?');
    args.push(day(q.from));
  }
  if (q.to) {
    where.push('h.ended<?');
    args.push(day(q.to) + 86400000);
  }
  if (q.from && q.to && q.from > q.to) invalid();
  if (q.before || q.uuid) {
    if (!q.uuid || !/^-?\d+$/.test(q.before) || !Number.isSafeInteger(Number(q.before))) invalid();
    where.push('(h.ended,h.uuid)<(?,?)');
    args.push(Number(q.before), q.uuid);
  }
  const term = q.q?.trim().toLowerCase();
  if (term && /^#\d+$/.test(term)) {
    where.push('h.uuid IN (SELECT uuid FROM game_members WHERE player=?)');
    args.push(term.slice(1));
  } else if (term) {
    where.push(`(instr(lower(h.uuid),?)>0 OR lower(h.room)=? OR h.uuid IN
      (SELECT g.uuid FROM game_members g JOIN players p ON p.id=g.player
       WHERE instr(lower(p.name),?)>0 OR CAST(p.id AS TEXT)=?))`);
    args.push(term, term, term, term);
  }
  const games = db.many<Game>(
    `SELECT h.*,coalesce(d.result=0,0) draw FROM game_history h
    LEFT JOIN duels d ON h.uuid=d.uuid ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY h.ended DESC,h.uuid DESC LIMIT 26`,
    ...args,
  );
  const more = games.length > 25;
  if (more) games.pop();
  const members = games.length
    ? db.many<Member>(
        `SELECT g.*,p.name,c.alias,m.verified,m.rank,m.won,m.kills,m.deaths,m.assists,
      m.damage,m.siege,m.towers,m.mvp,m.silver,m.team,m.rated,m.delta
    FROM game_members g JOIN players p ON p.id=g.player
    LEFT JOIN character_cards c ON c.p=g.power
    LEFT JOIN matches m ON m.player=g.player AND m.uuid=g.uuid
    WHERE g.uuid IN (${games.map(() => '?').join(',')}) ORDER BY g.slot,g.player`,
        ...games.map((g) => g.uuid),
      )
    : [];
  return {
    more,
    games: games.map((g) => ({
      ...g,
      map: g.arena === null ? null : (arenas[g.arena]?.name ?? null),
      members: members
        .filter((m) => m.uuid === g.uuid)
        .map((m) => ({
          ...m,
          hero: m.alias ?? CAST.find((c) => c.p === m.power)?.alias ?? null,
        })),
    })),
  };
}
