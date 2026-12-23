import { isMode, validSize } from './modes.ts';
import { freightSide } from './freight.ts';
import { Battle, shoppingSeconds } from './battle.ts';
import { POWERS, LEVELS, CAST } from './powers.ts';
import { supportsMap } from './maps.ts';
import { encodeWorld } from './snapshot.ts';
import {
  capacity, matchWait, quickLevel,
  chatText,
  FrameEncoder,
  holdMs,
  type Frame,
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
export const power = (p: number) => Number.isInteger(p) && p >= 0 && p < POWERS.length;
export function valid(o: Options) {
  return (
    o &&
    isMode(o.mode) &&
    (o.casual === undefined || typeof o.casual === 'boolean') &&
    (o.firstSide === undefined || [0, 1, 2].includes(o.firstSide)) &&
    Number.isInteger(o.level) &&
    !!LEVELS[o.level] &&
    supportsMap(o.mode, o.map) &&
    validSize(o.mode, o.size)
  );
}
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
  encoder: FrameEncoder;
  input?: Input;
  stamp: number;
  chatAt: number;
  resyncAt: number;
}

export class ArenaRoom {
  readonly config: Config;
  readonly members = new Map<number, Seat>();
  game?: Battle;
  deadline = 0;
  clock = 0;
  tick = 0;
  next = 0;
  finished = 0;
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
    if (slot < 0 || this.game) throw Error('房间已满或已开局');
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
      encoder: new FrameEncoder(),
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
    if (this.game || ![...this.members.values()].some(s => s.ws)) return;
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
    this.game = new Battle(this.config.seats[0]!.p!, this.config.level, () => {}, CAST, this.config);
    this.clock = this.game.teamGame ? shoppingSeconds : 3;
    this.next = performance.now();
    for (const seat of this.members.values()) {
      if (!seat.ws) this.game.fighters[seat.slot].human = false;
    }
    for (const seat of this.members.values()) if (seat.ws) this.begin(seat);
  }
  carrier(_s: Seat): number | undefined {
    return this.game?.bomb?.owner;
  }
  begin(s: Seat) {
    send(s.ws, { type: 'begin', code: this.code, ticket: s.ticket, quick: this.quick, config: this.config, slot: s.slot, openingCarrier: this.carrier(s) });
    s.encoder.reset();
    this.snapshot(s);
  }
  resume(ws: RoomLink, ticket: string, playerId?: number) {
    const s = [...this.members.values()].find((s) => s.ticket === ticket && s.playerId === playerId);
    if (!s || (!s.ws && s.expires <= performance.now())) throw Error('席位已过期');
    const old = s.ws;
    s.ws = ws;
    old?.close(4001);
    delete this.config.seats[s.slot]!.away;
    s.input = undefined;
    if (this.game) {
      this.game.fighters[s.slot].human = true;
      this.begin(s);
    } else this.roster();
    return s;
  }
  drop(s: Seat, leave: boolean) {
    s.ws = undefined;
    s.input = undefined;
    s.expires = performance.now() + (leave ? 0 : holdMs);
    if (this.game) this.game.fighters[s.slot].human = false;
    this.config.seats[s.slot]!.away = true;
    if (leave) this.remove(s);
    else if (!this.game) this.roster();
  }
  remove(s: Seat) {
    this.members.delete(s.slot);
    if (this.game) return;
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
    if (!this.game || this.finished) return;
    // Merge one-shot actions arriving before the next simulation step.
    if (s.input && now - s.stamp < 350) {
      input.keys = [...new Set([...s.input.keys, ...input.keys])];
      input.casts = { ...s.input.casts, ...input.casts };
    }
    // Keep the first directed shot if the release arrives before the next tick.
    if (input.attack && input.heading != null && !s.input?.attack && !input.keys.includes('strike')) {
      input.keys.push('strike');
      input.casts.strike = { x: Math.cos(input.heading), y: Math.sin(input.heading) };
    }
    s.input = input;
    s.stamp = now;
  }
  command(s: Seat, m: Command, now: number) {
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
    if (this.game) {
      if (m.type === 'resync' && now - s.resyncAt > 500) {
        s.resyncAt = now;
        s.encoder.reset();
        this.snapshot(s);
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
  snapshot(s: Seat, shared?: Frame, cache?: Map<Frame | null, Uint8Array>) {
    const ws = s.ws;
    if (!ws || ws.readyState !== 1) return;
    if (ws.bufferedAmount > 512000) return ws.terminate();
    if (ws.bufferedAmount > 16384 && !this.game!.rank) return;
    const frame = shared ?? JSON.parse(encodeWorld(this.game!, this.clock, s.slot));
    ws.send(s.encoder.encode(frame, this.tick, cache));
  }
  advance(now: number) {
    for (const s of this.members.values()) if (!s.ws && s.expires <= now) this.remove(s);
    if (!this.members.size || (this.finished && now - this.finished > 30000)) return false;
    if (!this.game && this.deadline && this.deadline <= now) this.launch();
    const game = this.game;
    if (!game || this.finished) return true;
    if (![...this.members.values()].some((s) => s.ws)) {
      this.next = now;
      return true;
    }
    // Bound catch-up after event-loop stalls. Only send the latest display state.
    const dt = 1 / 60;
    this.next = Math.max(this.next, now - 5 * 1000 * dt);
    let publish = false;
    while (this.next <= now && !game.rank) {
      const inputs: Record<number, Input> = {};
      for (const s of this.members.values()) {
        if (!s.input || now - s.stamp >= 350) continue;
        inputs[s.slot] = s.input;
        s.input = { ...s.input, keys: [], casts: {} };
      }
      if (this.clock > 0)
        this.clock = game.teamGame
          ? game.shoppingStep(this.clock, dt, inputs[0] ?? {}, inputs)
          : Math.max(0, this.clock - dt);
      else {
        const round = game.round;
        game.step(dt, inputs[0] ?? {}, inputs);
        if (game.mode === 'bomb' && round !== game.round) this.clock = shoppingSeconds;
      }
      this.next += 1000 * dt;
      publish = ++this.tick % 4 === 0 || publish;
    }
    if (game.rank) this.finished = now;
    if (publish || game.rank) {
      this.publish(game);
    }
    return true;
  }
  publish(game: Battle) {
    const common = game.mode === 'spy' ? undefined : JSON.parse(encodeWorld(game, this.clock, undefined));
    const cache = common ? new Map<Frame | null, Uint8Array>() : undefined;
    for (const s of this.members.values()) this.snapshot(s, common, cache);
  }
}
