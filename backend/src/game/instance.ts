import { levelOf } from '../../../shared/career';
import type { CloudPlayer, GameHeartbeat, GamePass, Launch, Settlement } from '../../../shared/cloud';
import { arenas } from '../../../shared/maps';
import { afterDuel, capacity } from '../../../shared/protocol';
import { valid, power, type RoomLink } from '../../../shared/room';
import { BattleRoom } from '../rooms/host';
import { calculate } from './calculate';

function playerValid(player: CloudPlayer) {
  return (
    Number.isSafeInteger(player.id) &&
    player.id > 0 &&
    typeof player.name === 'string' &&
    Array.isArray(player.mastery)
  );
}

export function validatePass(pass: GamePass) {
  if (!playerValid(pass.player) || !/^[A-Z2-9]{8}$/.test(pass.code)) return false;
  if (pass.type === 'join') return true;
  if (pass.type === 'resume')
    return (
      typeof pass.ticket === 'string' &&
      (pass.since === undefined || (Number.isSafeInteger(pass.since) && pass.since >= 0))
    );
  if (pass.type === 'recover') {
    if (typeof pass.leave !== 'boolean') return false;
    if (pass.launch === undefined) return true;
  }
  if ((pass.type !== 'start' && pass.type !== 'recover') || !pass.launch) return false;
  const { config, matchId, members } = pass.launch;
  const n = capacity(config);
  return (
    valid(config) &&
    config.online &&
    !config.directId &&
    typeof matchId === 'string' &&
    !!matchId &&
    config.seats.length === n &&
    config.seats.filter(Boolean).length === members.length &&
    members.some((m) => m.player.id === pass.player.id) &&
    new Set(members.map((m) => m.player.id)).size === members.length &&
    new Set(members.map((m) => m.slot)).size === members.length &&
    members.every(
      (m) =>
        playerValid(m.player) &&
        typeof m.ticket === 'string' &&
        m.ticket &&
        Number.isInteger(m.slot) &&
        power(config.seats[m.slot]?.p ?? -1),
    )
  );
}

// The lobby already chose every slot. No gameplay command can move a player
// between reservation and kickoff, or start an incomplete ranked room.
export class Instance extends BattleRoom {
  private readonly profiles = new Map<number, CloudPlayer>();
  private readonly reservations = new Map<number, Launch['members'][number]>();
  private arrivalsUntil = performance.now() + 30000;
  get assembling() {
    return this.arrivalsUntil > 0;
  }

  constructor(code: string, launch: Launch) {
    super(code, launch.config, launch.quick);
    this.listed = launch.listed;
    this.matchId = launch.matchId;
    Object.assign(this.config, launch.config);
    delete this.config.assisted;
    if (this.config.opponent) this.minimumPlayers = 2;
    for (const member of launch.members) {
      this.reservations.set(member.player.id, { ...member });
      this.profiles.set(member.player.id, member.player);
    }
    this.honors = (id, p) => {
      const profile = this.profiles.get(id)!;
      const row = profile.mastery.find((m) => m.power === p);
      return {
        mastery: levelOf(row?.xp ?? 0),
        points: profile.points,
        feat: !!row?.feat,
        look: profile.look,
        crystals: profile.crystals,
      };
    };
    let score = this.config.duelScore;
    this.scores = () => score ?? { wins: [0, 0], draws: 0 };
    this.nextScore = () => {
      if (this.game && this.config.mode === 'duel' && !this.config.seats.some((s) => s?.takeover) && this.players.size === 2)
        score = afterDuel(this.config.duelScore ?? { wins: [0, 0], draws: 0 }, this.game.winner);
    };
  }
  private nextScore: () => void;

  member(id: number) {
    return [...this.members.values()].find((s) => s.playerId === id);
  }

  release(id: number) {
    if (this.assembling) {
      if (!this.reservations.has(id)) throw Error('Missing reservation');
      // Cancel the incomplete launch. Keep the empty reservation until the
      // original transfer timeout so an in-flight start cannot recreate it.
      this.reservations.clear();
      this.finished = performance.now();
      for (const seat of this.members.values()) {
        const old = seat.ws;
        seat.ws = undefined;
        if (seat.playerId !== id && old?.readyState === 1)
          old.send(JSON.stringify({ type: 'error', message: '有玩家退出，开局已取消。' }));
        old?.close(seat.playerId === id ? 4001 : 4000);
      }
      this.members.clear();
      return;
    }
    const seat = this.member(id);
    if (!seat) throw Error('Missing seat');
    const old = seat.ws;
    this.drop(seat, true);
    old?.close(4001);
  }

  enter(ws: RoomLink, pass: Exclude<GamePass, { type: 'join' }>) {
    const id = pass.player.id;
    if (pass.type === 'recover' && pass.leave) throw Error('Release only');
    if (pass.type !== 'resume' && pass.launch && this.matchId !== pass.launch.matchId)
      throw Error('Expired launch');
    const existing = this.member(id);
    const reserved = this.reservations.get(id);
    const owner = this.assembling ? reserved : existing;
    if (!owner) throw Error('Missing seat');
    if (pass.type === 'resume' && pass.ticket !== owner.ticket) throw Error('Wrong seat');
    if (pass.type === 'start' && pass.launch.members.find((m) => m.player.id === id)?.ticket !== owner.ticket)
      throw Error('Expired launch ticket');
    // Rotate before the roster or begin message goes out. A displaced tab
    // cannot use its cached ticket to win back the seat on automatic retry.
    if (pass.type === 'recover' || existing?.ws) owner.ticket = crypto.randomUUID();
    if (!this.assembling) return this.resume(ws, owner.ticket, id, pass.type === 'resume' ? pass.since : 0);
    const { slot, ticket } = owner;
    const draft = this.config.seats[slot]!;
    const old = existing?.ws;
    if (existing) existing.ws = undefined;
    old?.close(4001);
    const seat = this.assign(ws, slot, draft.p);
    this.config.seats[slot] = draft;
    Object.assign(seat, { playerId: id, ticket });
    if (
      this.members.size === this.reservations.size &&
      [...this.members.values()].every((s) => s.ws?.readyState === 1)
    ) {
      this.arrivalsUntil = 0;
      this.launch();
    }
    return seat;
  }

  takeover(ws: RoomLink, player: CloudPlayer, slot: number) {
    this.profiles.set(player.id, player);
    return this.takeSlot(ws, player.id, slot, player.name);
  }

  override advance(now: number) {
    if (this.assembling) return now < this.arrivalsUntil;
    return super.advance(now);
  }

  private resultRoster(): Settlement['roster'] {
    return {
      source: this.config.casual ? 'casual' : this.quick ? 'quick' : 'room',
      arena: this.config.map,
      room: this.code,
      capacity: this.config.seats.length,
      reason: this.game?.reason || null,
      members: Array.from(this.players, ([slot, player]) => ({
        slot,
        player,
        power: this.config.seats[slot]?.p ?? null,
        takeover: this.config.seats[slot]?.takeover ? 1 : 0,
      })),
    };
  }

  result(): Settlement | undefined {
    if (!this.started || !this.players.size) return;
    const roster = this.resultRoster();
    if (this.finished && this.game) {
      const scores = calculate(
        this.game,
        this.players,
        this.matchId,
        this.tick / 60,
        this.config.casual,
        new Set(roster.members.filter((m) => m.takeover).map((m) => m.slot)),
        this.rated,
      );
      if (!scores) return;
      this.nextScore();
      return { ...scores.session, roster, rows: scores.rows, details: [...scores.details] };
    }
    if (!this.finished) Object.assign(roster, { source: 'aborted', reason: '对局中断，未结算' });
    return {
      uuid: this.matchId,
      mode: this.config.mode,
      played: Date.now(),
      participants: this.players.size,
      seconds: Math.round(this.tick / 60),
      roster,
      rows: [],
      details: [],
    };
  }

  describe(beat: GameHeartbeat) {
    const {
      code,
      listed,
      quick,
      config: { casual, mode, map, level, size, seats },
    } = this;
    // Keep every reserved player visible to the lobby during staggered transfers,
    // so a reconnect after the first heartbeat can still claim its original seat.
    const players = this.assembling
      ? Array.from(this.reservations.values(), ({ slot, player }) => ({
          slot,
          id: player.id,
          name: player.name,
          online: this.members.get(slot)?.ws?.readyState === 1,
        }))
      : Array.from(this.members.values(), (s) => ({
          slot: s.slot,
          id: s.playerId,
          name: seats[s.slot]?.name,
          online: s.ws?.readyState === 1,
        }));
    const online = players.filter((p) => p.online).length;
    const status = this.finished ? '已结束' : !this.started ? '等待中' : online ? '对战中' : '暂停';
    beat.rooms.push({
      code,
      listed,
      quick,
      casual: !!casual,
      mode,
      map: arenas[map].name,
      status,
      seconds: Math.floor(this.tick / 60),
      online,
      away: players.length - online,
      capacity: seats.length,
      players,
    });
    if ((listed || quick) && this.started && !this.finished && online)
      beat.directory.push({
        code,
        mode,
        map,
        level,
        size,
        players: online,
        playing: true,
        rtc: false,
        kind: !quick ? 'custom' : casual ? 'casual' : 'competitive',
      });
  }
}
