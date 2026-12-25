import { actionFor } from '../../../shared/actions.ts';
import type { Input } from '../../../shared/input.ts';
import { randomInt } from 'node:crypto';
import { Witnesses } from './relay';
import { Handoff, capable } from '../handoff';
import { counters } from '../game/calculate';
import { capacity, type Command, type Options } from '../../../shared/protocol.ts';
import { ArenaRoom, type RoomLink, type Seat } from '../../../shared/room.ts';

export class BattleRoom extends ArenaRoom {
  protected override dedicated = true;
  private witnesses = new Witnesses();
  listed = false;
  private connected() {
    return [...this.members.values()].filter((s) => s.ws?.readyState === 1);
  }
  acceptInput(seat: Seat, input: Input, now: number) {
    if (!this.started || this.finished) return;
    const game = this.game;
    if (game) {
      input.keys = input.keys.filter((key) => {
        const scope = actionFor(key)?.scope;
        if (this.clock > 0) return game.teamGame && !game.gifts && scope === 'shop';
        return scope === 'battle' || scope === game.mode;
      });
    }
    this.control(seat, input, now);
  }
  summary(s: Seat, m: Extract<Command, { type: 'summary' }>, now: number) {
    if (!this.timeline?.relay || this.finished) return;
    if (Array.isArray(m.available))
      m.available = m.available.map((v, i) => (this.config.seats[i] ? null : v));
    const peers = this.connected();
    const result = this.witnesses.accept(m, s, peers, this.tick, this.config.seats.length, now);
    if (result === 'end') this.witnesses.endAt = now;
    if (result === 'recover') for (const peer of peers) this.command(peer, { type: 'resync' }, now);
  }
  readonly players = new Map<number, number>();
  matchId: string = crypto.randomUUID();
  opponent?: number;
  rated = false;
  outfit?: (player:number)=>import('../../../shared/festival').Look;
  honors?: (player:number,power:number)=>{mastery:number;points:number;feat:boolean};
  scores?: (a:number,b:number)=>import('../../../shared/protocol').DuelScore;
  challenge(id:number) {
    this.opponent = id;
    this.minimumPlayers = 2;
  }
  protected override resetResult() {
    this.matchId = crypto.randomUUID();
    this.players.clear();
    this.listed = this.rated = false;
    this.inherited.clear();
    this.witnesses.reset();
  }
  readonly inherited = new Map<number, ReturnType<typeof counters>>();

  // Only original AI seats are empty in config. A disconnected player's fighter
  // can also be AI-controlled, but its ticket and settlement must stay intact.
  replacement(p?: number) {
    if (this.timeline?.relay) {
      if (this.finished) return;
      const candidate = this.witnesses.replacement(this.tick, this.connected(), p);
      return candidate && this.config.seats[candidate.id] === null ? candidate : undefined;
    }
    if (
      !this.game ||
      this.finished ||
      this.game.rank ||
      ![...this.members.values()].some((s) => s.ws?.readyState === 1)
    )
      return;
    return this.game.fighters.find(
      (f) =>
        !f.dead &&
        !f.human &&
        this.config.seats[f.id] === null &&
        (p === undefined || !this.quick || f.p === p),
    );
  }

  choices() {
    const relay = this.witnesses.choices(this.tick, this.connected());
    return this.config.seats.map((seat, i) => {
      if (seat || this.finished) return null;
      const f = this.game?.fighters[i];
      return f ? (f.dead || f.human ? null : f.p) : (relay[i] ?? null);
    });
  }
  admit(ws: RoomLink, playerId: number, p?: number, name?: string, slot?: number) {
    if (!this.started) {
      const seat = this.join(ws, p, name, this.outfit?.(playerId));
      seat.playerId = playerId;
      return seat;
    }
    const choice = slot == null ? null : this.choices()[slot];
    const f = slot != null && choice != null ? { id: slot, p: choice } : undefined;
    if (!f) throw Error('暂无可接管的 AI 席位');
    const seat = this.assign(ws, f.id, f.p);
    seat.playerId = playerId;
    if (name) this.config.seats[f.id]!.name = name;
    if(this.honors) Object.assign(this.config.seats[f.id]!,this.honors(playerId,f.p));
    this.players.set(f.id, playerId);
    if (this.game) {
      const actor = this.game.fighters[f.id];
      this.inherited.set(f.id, counters(actor));
      actor.human = true;
      actor.name = actor.name.replace(/^AI·/, 'P' + (f.id + 1) + '·');
    }
    this.witnesses.reset();
    this.begin(seat);
    return seat;
  }

  override carrier(s: Seat) {
    if (!this.game) return;
    const b = this.game;
    return b.fighters[s.slot].team === b.attacking ? super.carrier(s) : undefined;
  }
  override drop(s: Seat, leave: boolean) {
    this.witnesses.reset();
    super.drop(s, leave);
  }
  override advance(now: number) {
    if (this.timeline?.relay && this.witnesses.timedOut(now)) return false;
    if (this.witnesses.endAt && !this.finished) this.finished = this.witnesses.endAt;
    return super.advance(now);
  }
  protected negotiate() { return false; }
  override launch() {
    if (this.started || (this.opponent && !this.members.get(1)?.ws) || !this.prepareLaunch()) return;
    for (const s of this.members.values()) {
      const pick = this.config.seats[s.slot]!;
      if (this.honors && s.playerId) Object.assign(pick, this.honors(s.playerId, pick.p!));
    }
    this.config.resultId = this.matchId;
    const a = this.members.get(0)?.playerId, b = this.members.get(1)?.playerId;
    if (this.config.mode === 'duel') this.config.duelScore = a && b ? this.scores?.(a,b) : undefined;
    this.rated = this.config.mode !== 'gift' && this.quick && !this.config.casual && this.members.size === capacity(this.config) &&
      [...this.members.values()].every(s => s.playerId && s.ws?.readyState === 1);
    if (this.negotiate()) return;
    super.launch();
    if (this.started)
      for (const seat of this.members.values()) if (seat.playerId) this.players.set(seat.slot, seat.playerId);
  }
}

// Only the integrated local server handles pre-game RTC negotiation here.
// The dedicated game entry point receives a fully assigned launch from the DO.
export class Room extends BattleRoom {
  handoff?: Handoff;
  private attempted = false;
  fallback() {
    this.handoff?.cancel();
    this.handoff = undefined;
    this.launch();
  }
  override drop(s: Seat, leave: boolean) {
    this.handoff?.cancel();
    this.handoff = undefined;
    super.drop(s, leave);
  }
  override advance(now: number) {
    if (this.handoff && now >= this.handoff.expires) this.fallback();
    return super.advance(now);
  }
  get allowsRTC() {
    return (
      !this.started &&
      !this.attempted &&
      this.config.mode !== 'spy' &&
      !!this.config.assisted &&
      (!this.quick || !!this.config.casual) &&
      [...this.members.values()].every((s) => s.ws && capable.has(s) && s.playerId)
    );
  }
  protected override resetResult() {
    super.resetResult();
    this.attempted = true;
  }
  protected override negotiate() {
    if (this.members.size < 2 || !this.allowsRTC) return false;
    this.attempted = true;
    this.handoff = new Handoff(this.members, this.config, this.matchId);
    return true;
  }
  override launch() {
    if (!this.handoff) super.launch();
  }
}

// RTC can only be negotiated before kickoff. Never divert opted-in players to
// an in-progress server game or let a server-only request change an RTC queue.
export function pickQueueRoom(
  rooms: Iterable<Room>,
  options: Options,
  assisted: boolean,
  choose: (count: number) => number = randomInt,
) {
  const waiting: Room[] = [];
  for (const room of rooms) {
    if (
      !room.quick ||
      room.handoff ||
      room.finished ||
      room.config.mode !== options.mode ||
      !!room.config.casual !== !!options.casual ||
      capacity(room.config) !== capacity(options)
    )
      continue;
    if (room.started) continue;
    if (
      !room.members.size ||
      room.members.size >= capacity(options) ||
      !!room.config.assisted !== assisted ||
      (assisted && !room.allowsRTC) ||
      ![...room.members.values()].every((s) => s.ws?.readyState === 1)
    )
      continue;
    waiting.push(room);
  }
  return assisted && waiting.length ? waiting[choose(waiting.length)] : waiting[0];
}
