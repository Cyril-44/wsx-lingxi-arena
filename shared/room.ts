import { groupHistory } from './lockstep/history.ts';
import { freightSide } from './freight.ts';
import type { Battle } from './battle.ts';
import {createGame,stepGame} from './simulation/kernel.ts';
import {Timeline,initialClock} from './lockstep/timeline.ts';
import {
  capacity, lockMs, startMs, quickLevel,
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
  lockUntil: number;
  input?: Input;
  backlog?: Uint8Array[];
  queued?: number;
  blockedAt?: number;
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
  readonly watchers = new Set<Seat>();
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
    for (const viewer of this.watchers) viewer.ws?.close(4004);
    this.watchers.clear();
    for (let i = 0; i < this.config.seats.length; i++) {
      const seat = this.members.get(i);
      if (!seat || !peers.includes(seat)) {
        this.members.delete(i);
        this.config.seats[i] = null;
        continue;
      }
      seat.input = undefined;
      seat.backlog = undefined;
      seat.queued=seat.blockedAt=undefined;
      seat.ticket = crypto.randomUUID();
      delete this.config.seats[i]!.locked;
      seat.lockUntil = performance.now() + lockMs;
      seat.resyncAt = -Infinity;
    }
    if (!this.members.has(0)) this.move(peers[0], 0);
    this.game = this.timeline = undefined;
    this.tick = this.finished = this.deadline = 0;
    this.restarting = true;
    this.roster();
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
  join(ws: RoomLink, p?: number, name?: string) {
    const slot = this.config.seats.indexOf(null);
    if (slot < 0 || this.started) throw Error('房间已满或已开局');
    const seat = this.assign(ws, slot, p != null && !this.taken(p) ? p : null);
    if (name) this.config.seats[slot]!.name = name;
    this.deadline = 0;
    this.roster();
    return seat;
  }
  private connection(ws: RoomLink, slot: number) {
    const seat: Seat = {
      ws,
      slot,
      lockUntil: performance.now() + lockMs,
      expires: 0,
      ticket: crypto.randomUUID(),
      stamp: 0,
      chatAt: -Infinity,
      resyncAt: -Infinity,
    };
    return seat;
  }
  watch(ws: RoomLink, playerId: number) {
    const seat = this.connection(ws, 0);
    seat.playerId = playerId;
    this.watchers.add(seat);
    this.begin(seat);
    return seat;
  }
  protected assign(ws: RoomLink, slot: number, p: number | null) {
    const seat = this.connection(ws, slot);
    this.members.set(slot, seat);
    this.config.seats[slot] = { p };
    return seat;
  }
  taken(p: number) {
    return this.config.seats.some((s) => s?.p === p);
  }
  roster(now = performance.now()) {
    const seats = [...this.members.values()];
    const ready = seats.length >= this.minimumPlayers && seats.every(s =>
      s.ws?.readyState === 1 && this.config.seats[s.slot]?.locked);
    this.deadline = ready ? this.deadline || now + startMs : 0;
    for (const s of seats)
      send(s.ws, {
        type: 'roster', rematch: this.restarting || undefined,
        lockRemaining: Math.max(0, s.lockUntil - now),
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
    for (const seat of this.members.values())
      if (!seat.ws || this.config.seats[seat.slot]?.p == null) return;
    return true;
  }
  launch() {
    if (!this.prepareLaunch()) return;
    const seed = randomInt(4294967296);
    const relay = this.dedicated && this.quick && !!this.config.casual && this.config.mode!=='spy';
    this.timeline = new Timeline(this.config,seed,relay,this.metrics&&!relay?4*(1+seed%44):0);
    if (!relay) {
      this.game = createGame(this.config,seed);
      this.clock = initialClock(this.game);
    }
    this.next = performance.now();
    for (const seat of this.members.values()) {
      if (!seat.ws && this.game) this.game.fighters[seat.slot].human = false;
    }
    for (const seat of this.members.values()) if (seat.ws) this.begin(seat);
    this.restarting = false;
  }
  carrier(_s: Seat): number | undefined {
    return this.game?.bomb?.owner;
  }
  begin(s: Seat, since = 0) {
    send(s.ws, { type: 'begin', spectator: this.watchers.has(s) || undefined, rematch: this.restarting || undefined, code: this.code, ticket: s.ticket, quick: this.quick, config: this.config, slot: s.slot, openingCarrier: this.carrier(s) });
    this.recover(s,since);
  }
  private recover(s:Seat, since = 0) {
    if (!this.timeline) return;
    const recovery = this.timeline.recover(s.slot,since);
    s.backlog = this.timeline.relay && recovery.length > 4
      ? [recovery[0], ...groupHistory(recovery.slice(1))]
      : recovery;
    s.queued=s.backlog.reduce((n,p)=>n+p.length,0);
    s.blockedAt=undefined;
    this.drain(s);
  }
  metrics?: {frame(ms:number):void;backlog(bytes:number):void};
  private drain(s:Seat) {
    const link=s.ws, packets=s.backlog;
    if(!link || !packets || link.readyState!==1) return;
    // Never skip a command. A stalled connection resumes from its ticket.
    const queued=(s.queued??0)+link.bufferedAmount;
    this.metrics?.backlog(queued);
    if(link.bufferedAmount>512000 || packets.length>55000 || queued>5*1024*1024) return link.terminate();
    let count=0;
    while(count<packets.length && count<64 && link.bufferedAmount<16384) link.send(packets[count++]);
    if(count){
      for(let i=0;i<count;i++)s.queued=(s.queued??0)-packets[i].length;
      packets.splice(0,count);
      s.blockedAt=undefined;
    }else if(this.metrics&&packets.length){
      const now=performance.now();
      s.blockedAt??=now;
      if(now-s.blockedAt>5000)link.terminate();
    }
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
    const draft = this.config.seats[s.slot]!;
    if (!this.started && draft.locked) {
      delete draft.locked;
      s.lockUntil = performance.now() + lockMs;
    }
    draft.away = true;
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
    const draft = this.config.seats[s.slot];
    if (!draft || draft.locked || !s.ws || now >= s.lockUntil) return;
    if (m.type === 'lock' && draft.p !== null) {
      draft.locked = true;
      this.roster(now);
      return;
    }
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
    if (!this.started) {
      for (const seat of [...this.members.values()]) {
        if (this.config.seats[seat.slot]?.locked || now < seat.lockUntil) continue;
        const link = seat.ws;
        this.drop(seat, true);
        if (this.deadline) this.deadline = now + startMs;
        send(link, {type:'error',message:'60 秒内未锁定角色，已退出房间。'});
        link?.close(4000);
      }
    }
    if (!this.members.size || (this.finished && now - this.finished > 30000)) return false;
    if (!this.started && this.deadline && this.deadline <= now) this.launch();
    const game = this.game;
    if (!this.started) return true;
    if(!this.timeline || this.timeline.overflow) return false;
    for(const s of this.members.values()) if(s.backlog?.length) this.drain(s);
    for(const s of this.watchers) if(s.backlog?.length) this.drain(s);
    if(this.finished) return true;
    if (![...this.members.values()].some((s) => s.ws)) {
      this.next = now;
      return true;
    }
    // Bound catch-up after event-loop stalls. Only send the latest display state.
    const dt = 1 / 60;
    this.next = Math.max(this.next, now - 5 * 1000 * dt);
    while (this.next <= now && !game?.rank) {
      const startedAt=this.metrics?performance.now():0;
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
        const recipients = this.watchers.size ? [...this.members.values(), ...this.watchers] : this.members.values();
        for(const seat of recipients) if(seat.ws) {
          (seat.backlog??=[]).push(packet);
          seat.queued=(seat.queued??0)+packet.length;
          this.drain(seat);
        }
      }
      this.metrics?.frame(performance.now()-startedAt);
    }
    if(game?.rank) this.finished=now;
    return true;
  }

}
