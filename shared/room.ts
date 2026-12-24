import { groupHistory } from './lockstep/history.ts';
import { freightSide } from './freight.ts';
import type { Battle } from './battle.ts';
import {createGame,stepGame} from './simulation/kernel.ts';
import {Timeline,initialClock} from './lockstep/timeline.ts';
import { POWERS } from './powers.ts';
import {
  capacity, matchWait, quickLevel,
  chatText,
  holdMs,
  type Command,
  type Notice,
  type Options,
  type Config,
  type Input,
} from './protocol.ts';

export interface RoomLink {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string | Uint8Array): void;
  close(code?: number): void;
  terminate(): void;
}
const randomInt = (limit: number) => Math.floor(Math.random() * limit);
import {power} from './validation/config.ts';
export {power,valid} from './validation/config.ts';
function send(ws: RoomLink | undefined, msg: Notice) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}
export interface Seat {
  playerId?: number;
  slot: number;
  ws?: RoomLink;
  ticket: string;
  expires: number;
  /** Absolute server time (ms) while queuing. Not sent to other clients. */
  matchUntil: number;
  input?: Input;
  backlog?: Uint8Array[];
  stamp: number;
  chatAt: number;
  resyncAt: number;
}

export class ArenaRoom {
  readonly config: Config;
  readonly members = new Map<number, Seat>();
  game?: Battle;
  timeline?: Timeline;
  protected dedicated = false;
  get started() { return !!this.game || !!this.timeline; }
  deadline = 0;
  clock = 0;
  tick = 0;
  next = 0;
  finished = 0;
  private votes = new Set<Seat>();
  private restarting = false;
  protected minimumPlayers = 1;

  private publishVotes() {
    const peers = [...this.members.values()].filter(s => s.ws?.readyState === 1);
    const ready = peers.filter(p => this.votes.has(p)).length;
    for (const peer of peers) send(peer.ws, {
      type: 'votes', ready,
      total: peers.length, mine: this.votes.has(peer),
    });
    return peers;
  }

  protected resetResult() {
    if (this.config.directId) this.config.directId = crypto.randomUUID();
  }

  private rematch(s: Seat, ready: boolean) {
    if (!this.finished || this.quick || !s.ws || typeof ready !== 'boolean' || this.votes.has(s) === ready) return;
    if (ready) this.votes.add(s);
    else this.votes.delete(s);
    const peers = this.publishVotes();
    if (peers.length < this.minimumPlayers || !peers.every(p => this.votes.has(p))) return;
    this.votes.clear();
    this.resetResult();
    for (let i = 0; i < this.config.seats.length; i++) {
      const seat = this.members.get(i);
      if (!seat || !peers.includes(seat)) {
        this.members.delete(i);
        this.config.seats[i] = null;
        continue;
      }
      seat.input = undefined;
      seat.backlog = undefined;
      seat.ticket = crypto.randomUUID();
      seat.resyncAt = -Infinity;
    }
    if (!this.members.has(0)) this.move(peers[0], 0);
    this.game = this.timeline = undefined;
    this.tick = this.finished = this.deadline = 0;
    this.restarting = true;
    try { this.launch(); } finally { this.restarting = false; }
  }
  constructor(
    readonly code: string,
    o: Options,
    readonly quick: boolean,
  ) {
    const { mode, size, map, level } = o;
    this.config = { mode, size, map, level: quick ? quickLevel : level, online: true, seats: Array(capacity(o)).fill(null) };
    if (quick && o.casual) this.config.casual = true;
    if (mode === 'freight') this.config.firstSide = quick ? randomInt(3) : (o.firstSide ?? 0);
  }
  join(ws: RoomLink, maxWait: number = matchWait.default, p?: number, name?: string) {
    const slot = this.config.seats.indexOf(null);
    if (slot < 0 || this.started) throw Error('房间已满或已开局');
    const seat = this.assign(ws, slot, p != null && !this.taken(p) ? p : null);
    if (name) this.config.seats[slot]!.name = name;
    if (this.quick) seat.matchUntil = performance.now() + maxWait * 1000;
    this.roster();
    return seat;
  }
  protected assign(ws: RoomLink, slot: number, p: number | null) {
    const seat: Seat = {
      ws,
      slot,
      matchUntil: 0,
      expires: 0,
      ticket: crypto.randomUUID(),
      stamp: 0,
      chatAt: -Infinity,
      resyncAt: -Infinity,
    };
    this.members.set(slot, seat);
    this.config.seats[slot] = { p };
    return seat;
  }
  taken(p: number) {
    return this.config.seats.some((s) => s?.p === p);
  }
  roster() {
    const now = performance.now(),
      seats = [...this.members.values()];
    if (this.quick && seats.length) {
      const full = seats.length === this.config.seats.length && seats.every(s => s.ws);
      this.deadline = full ? now : Math.min(...seats.map(s => s.matchUntil));
    } else this.deadline = 0;
    for (const s of seats)
      send(s.ws, {
        type: 'roster',
        quick: this.quick,
        slot: s.slot,
        code: this.code,
        ticket: s.ticket,
        config: this.config,
        remaining: this.deadline ? Math.max(0, this.deadline - now) : -1,
      });
  }
  protected prepareLaunch() {
    if (this.started || ![...this.members.values()].some(s => s.ws)) return;
    const free = POWERS.map((_, i) => i).filter((i) => !this.taken(i));
    for (const seat of this.members.values()) {
      const s = this.config.seats[seat.slot]!;
      if (!this.quick && (!seat.ws || s.p === null)) return;
      if (s.p === null) s.p = free.splice(randomInt(free.length), 1)[0];
    }
    return true;
  }
  launch() {
    if (!this.prepareLaunch()) return;
    const seed = randomInt(4294967296);
    const relay = this.dedicated && this.quick && !!this.config.casual && this.config.mode!=='spy';
    this.timeline = new Timeline(this.config,seed,relay);
    if (!relay) {
      this.game = createGame(this.config,seed);
      this.clock = initialClock(this.game);
    }
    this.next = performance.now();
    for (const seat of this.members.values()) {
      if (!seat.ws && this.game) this.game.fighters[seat.slot].human = false;
    }
    for (const seat of this.members.values()) if (seat.ws) this.begin(seat);
  }
  carrier(_s: Seat): number | undefined {
    return this.game?.bomb?.owner;
  }
  begin(s: Seat, since = 0) {
    send(s.ws, { type: 'begin', rematch: this.restarting || undefined, code: this.code, ticket: s.ticket, quick: this.quick, config: this.config, slot: s.slot, openingCarrier: this.carrier(s) });
    this.recover(s,since);
  }
  private recover(s:Seat, since = 0) {
    if (!this.timeline) return;
    const recovery = this.timeline.recover(s.slot,since);
    s.backlog = this.timeline.relay && recovery.length > 4
      ? [recovery[0], ...groupHistory(recovery.slice(1))]
      : recovery;
    this.drain(s);
  }
  private drain(s:Seat) {
    const link=s.ws, packets=s.backlog;
    if(!link || !packets || link.readyState!==1) return;
    if(link.bufferedAmount>512000 || packets.length>55000) return link.terminate();
    let count=0;
    while(count<packets.length && count<64 && link.bufferedAmount<16384) link.send(packets[count++]);
    packets.splice(0,count);
  }
  resume(ws: RoomLink, ticket: string, playerId?: number, since = 0) {
    const s = [...this.members.values()].find((s) => s.ticket === ticket && s.playerId === playerId);
    if (!s || (!s.ws && s.expires <= performance.now())) throw Error('席位已过期');
    const old = s.ws;
    s.ws = ws;
    old?.close(4001);
    delete this.config.seats[s.slot]!.away;
    s.input = undefined;
    if (this.started) {
      if(this.game) this.game.fighters[s.slot].human = true;
      this.begin(s,since);
    } else this.roster();
    return s;
  }
  drop(s: Seat, leave: boolean) {
    // Confirm again when the group changes, especially if only one voter remains.
    this.votes.clear();
    s.ws = undefined;
    s.input = undefined;
    s.expires = performance.now() + (leave ? 0 : holdMs);
    if (this.game) this.game.fighters[s.slot].human = false;
    this.config.seats[s.slot]!.away = true;
    if (leave) this.remove(s);
    else if (!this.started) this.roster();
    if (this.finished && !this.quick) this.publishVotes();
  }
  remove(s: Seat) {
    this.members.delete(s.slot);
    if (this.started) return;
    this.config.seats[s.slot] = null;
    if (s.slot === 0 && this.members.size) {
      // Promote a connected player before publishing a new roster.
      const other = [...this.members.values()].find((x) => x.ws) ?? this.members.values().next().value!;
      this.move(other, 0);
    }
    this.roster();
  }
  move(s: Seat, slot: number) {
    this.members.delete(s.slot);
    this.config.seats[slot] = this.config.seats[s.slot];
    this.config.seats[s.slot] = null;
    s.slot = slot;
    this.members.set(slot, s);
  }
  control(s: Seat, input: Input, now: number) {
    if (!this.started || this.finished) return;
    // Merge one-shot actions arriving before the next simulation step.
    if (s.input && now - s.stamp < 350) {
      input.keys = [...new Set([...s.input.keys, ...input.keys])];
      input.casts = { ...s.input.casts, ...input.casts };
    }
    // Keep the first directed shot if the release arrives before the next tick.
    if (input.attack && input.heading != null && (!s.input?.attack || now-s.stamp>=350) && !input.keys.includes('strike')) {
      input.keys = [...input.keys,'strike'];
      input.casts = {...input.casts,strike:{ x: Math.cos(input.heading)*1024, y: Math.sin(input.heading)*1024 }};
    }
    s.input = input;
    s.stamp = now;
  }
  command(s: Seat, m: Command, now: number) {
    if (m.type === 'rematch') return this.rematch(s, m.ready);
    if (m.type === 'ping' && Number.isFinite(m.stamp)) send(s.ws, { type: 'pong', stamp: m.stamp });
    if (m.type === 'chat') {
      const text = chatText(m.text),
        secret = m.secret === true;
      const spies = this.game?.secret?.spies;
      const allowed = (slot: number) => spies?.includes(slot) && !this.game!.fighters[slot].dead;
      if (
        !text ||
        now - s.chatAt < 800 ||
        (spies && this.game!.fighters[s.slot].dead) ||
        (secret && !allowed(s.slot))
      )
        return;
      s.chatAt = now;
      for (const peer of this.members.values())
        if (!secret || allowed(peer.slot)) send(peer.ws, { type: 'chat', text, secret, slot: s.slot });
    }
    if (this.started) {
      if (m.type === 'resync' && now - s.resyncAt > 500) {
        s.resyncAt = now;
        this.recover(s);
      }
      return;
    }
    if (m.type === 'launch' && !this.quick && s.slot === 0) this.launch();
    if (m.type === 'pick' && power(m.p)) {
      if (this.taken(m.p)) return send(s.ws, { type: 'taken', message: '该能力已被选择，请另选一个。' });
      this.config.seats[s.slot]!.p = m.p;
      this.roster();
    }
    if (m.type === 'swap' && !this.quick && s.slot !== 0 && this.config.mode === 'freight') {
      const current = freightSide(s.slot, this.config.firstSide);
      for (const team of [(current + 1) % 3, (current + 2) % 3]) {
        const dest = this.config.seats.findIndex(
          (v, i) => !v && freightSide(i, this.config.firstSide) === team,
        );
        if (dest < 0) continue;
        this.move(s, dest);
        this.roster();
        return;
      }
    }
    if (m.type === 'swap' && !this.quick && s.slot !== 0 && ['tower', 'bomb'].includes(this.config.mode)) {
      const dest = this.config.seats.findIndex((v, i) => !v && i % 2 !== s.slot % 2);
      if (dest >= 0) {
        this.move(s, dest);
        this.roster();
      }
    }
  }
  advance(now: number) {
    for (const s of this.members.values()) if (!s.ws && s.expires <= now) this.remove(s);
    if (!this.members.size || (this.finished && now - this.finished > 30000)) return false;
    if (!this.started && this.deadline && this.deadline <= now) this.launch();
    const game = this.game;
    if (!this.started) return true;
    if(!this.timeline || this.timeline.overflow) return false;
    for(const s of this.members.values()) if(s.backlog?.length) this.drain(s);
    if(this.finished) return true;
    if (![...this.members.values()].some((s) => s.ws)) {
      this.next = now;
      return true;
    }
    // Bound catch-up after event-loop stalls. Only send the latest display state.
    const dt = 1 / 60;
    this.next = Math.max(this.next, now - 5 * 1000 * dt);
    while (this.next <= now && !game?.rank) {
      const inputs: Record<number, Input> = {};
      let mask=0;
      for (const s of this.members.values()) {
        if(!s.ws)continue;
        mask|=1<<s.slot;
        if (!s.input || now - s.stamp >= 350) continue;
        inputs[s.slot] = s.input;
        s.input = { ...s.input, keys: [], casts: {} };
      }
      const confirmed=this.timeline.take(inputs,mask);
      if(game) this.clock=stepGame(game,this.clock,confirmed);
      this.next+=1000*dt;
      this.tick++;
      if(this.tick%4===0 || game?.rank) {
        const packet=this.timeline.flush(game,this.clock)!;
        for(const seat of this.members.values()) if(seat.ws) {
          (seat.backlog??=[]).push(packet);
          this.drain(seat);
        }
      }
    }
    if(game?.rank) this.finished=now;
    return true;
  }

}
