import type { Battle, Fighter } from '../../../shared/battle';
import type { Score } from '../../../shared/accounts';
import type { Settlement } from '../../../shared/cloud';

export type Detail = Settlement['details'][number][1];

// A replacement keeps the battlefield state. Personal counters start at takeover.
export function counters(f: Fighter) {
  return {
    kills: f.kills,
    deaths: f.deaths,
    assists: f.assists,
    damage: f.total,
    siege: f.siegeDamage,
    towers: f.towerTakes,
  };
}

export function calculate(
  game: Battle,
  players: ReadonlyMap<number, number>,
  uuid: string,
  seconds = game.time,
  casual = false,
  inherited?: ReadonlyMap<number, ReturnType<typeof counters>>,
  competitive = false,
) {
  if (!game.rank || !players.size) return;
  const played = Date.now();
  const a = players.get(0),
    b = players.get(1);
  const duel =
    game.mode === 'duel' && !casual && !inherited?.size && a && b && a !== b && game.winner !== null
      ? {
          a: Math.min(a, b),
          b: Math.max(a, b),
          result: game.winner === -1 ? 0 : players.get(game.winner) === Math.min(a, b) ? 1 : -1,
        }
      : undefined;
  const session = {
    duel,
    uuid,
    mode: game.mode,
    played,
    participants: new Set(players.values()).size,
    seconds: Math.round(seconds),
  };
  if (casual || game.mode === 'spy' || (game.mode === 'duel' && game.winner === -1)) {
    return { session, rows: [], details: new Map<number, Detail>() };
  }
  const gold = game.bestPlayer()?.id,
    silver = game.bestPlayer(false, true)?.id;
  const rows: [number, Score][] = [];
  const details = new Map<number, Detail>();
  const rated =
    game.mode !== 'gift' &&
    competitive &&
    !inherited?.size &&
    session.participants === game.fighters.length &&
    game.fighters.every((f) => players.has(f.id));
  for (const [slot, id] of players) {
    const f = game.fighters[slot];
    const before = inherited?.get(slot);
    const rank = game.teamGame ? (game.winner === f.team ? 1 : 2) : f.rank;
    const journey =
      f.human && !before && seconds >= 45 && (f.total > 0 || f.delivered)
        ? { gifts: f.delivered ?? 0, dodges: f.dodges ?? 0, reversals: f.reversals ?? 0 }
        : undefined;
    details.set(id, {
      journey,
      team: f.team,
      feat: !!f.feat && !before,
      rated,
      disconnected: f.human ? undefined : true,
      win: f.human && (game.mode === 'solo' ? rank <= game.fighters.length / 2 : rank === 1),
    });
    rows.push([
      id,
      {
        uuid,
        played,
        mode: game.mode,
        arena: game.map,
        power: f.p,
        online: 1,
        rank,
        won: +(rank === 1),
        mvp: +(slot === gold),
        silver: +(slot === silver),
        kills: f.kills - (before?.kills ?? 0),
        deaths: f.deaths - (before?.deaths ?? 0),
        assists: f.assists - (before?.assists ?? 0),
        damage: Math.round(f.total - (before?.damage ?? 0)),
        siege: Math.round(f.siegeDamage - (before?.siege ?? 0)),
        towers: f.towerTakes - (before?.towers ?? 0),
      },
    ]);
  }
  return { session, rows, details };
}
