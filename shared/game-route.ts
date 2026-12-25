// One authenticated game session, two ordered transports. The WebSocket
// remains open for signalling and marks the ordering boundaries in each direction.
export type GamePacket = string | Uint8Array;
export const controlPacket = (p: GamePacket): p is `~${string}` => typeof p === 'string' && p.startsWith('~');
export const signal = (...parts: unknown[]) => '~' + JSON.stringify(parts);
type IO = {
  ws(data: GamePacket): void;
  rtc(data: GamePacket): void;
  buffered(): number;
  deliver(data: GamePacket): void;
  negotiate(message: unknown[]): void;
  stop(): void;
  disconnect(): void;
};
const limit = 128 * 1024;
const maxQueued = 32768;
const size = (p: GamePacket) => (typeof p === 'string' ? p.length * 3 : p.byteLength);

// Both channels are reliable and ordered. Counts are implicit, so game packets
// (including one-byte probes) have exactly the same encoding on both paths.
export class GameRoute {
  private sending = false;
  private receiving = false;
  private ended = false;
  private peerEnded = false;
  private received = 0;
  private acknowledged = 0;
  private skip = 0;
  private pending: GamePacket[] = [];
  private early: GamePacket[] = [];
  private bytes = 0;
  private readonly started = performance.now();
  private last = this.started;
  private next = Infinity;
  private sentAt = 0;
  private wsAt = 0;
  private wsRTT?: number;
  private previous?: number;
  private bad = 0;
  private samples = 0;
  private controls = 0;
  private window = this.started;

  constructor(
    private client: boolean,
    private io: IO,
  ) {}

  get active() {
    return this.sending && this.receiving && !this.ended;
  }
  get closed() {
    return this.ended;
  }
  checkBacklog() {
    const queued = this.ended ? 0 : this.io.buffered();
    if (queued <= maxQueued) return queued;
    this.fallback();
    return 0;
  }

  ready() {
    if (!this.client || this.ended) return;
    this.next = 0;
    this.tick();
  }

  tick(now = performance.now()) {
    if (this.ended) return;
    if (
      (!this.active && now - this.started > 5000) ||
      (this.active && now - this.last > (this.client ? 1600 : 2600)) ||
      (this.sentAt && now - this.sentAt > 1250)
    )
      return this.fallback();
    if (this.io.buffered() > maxQueued) return this.fallback();
    if (!this.client || now < this.next || this.sentAt) return;
    if (!this.wsAt || now - this.wsAt > 15000) {
      this.wsAt = now;
      this.io.ws(signal('test', now));
    }
    this.sentAt = now;
    this.next = now + (this.sending ? 750 : 150);
    this.direct(signal('ping', now, this.received));
  }

  send(data: GamePacket) {
    if (!this.sending || this.ended) return this.io.ws(data);
    const n = size(data);
    if (n > 65536 || this.pending.length >= 256 || this.bytes + n > limit || this.io.buffered() > maxQueued) {
      this.fallback();
      return this.io.ws(data);
    }
    this.pending.push(data);
    this.bytes += n;
    this.direct(data);
  }

  private direct(data: GamePacket) {
    try {
      this.io.rtc(data);
    } catch {
      this.fallback();
    }
  }

  receive(data: GamePacket, rtc: boolean, now = performance.now()) {
    if (rtc && this.ended) return;
    if (controlPacket(data)) {
      if (now - this.window >= 1000) {
        this.window = now;
        this.controls = 0;
      }
      if (++this.controls > 48 || data.length > 4096) return this.io.disconnect();
      try {
        const msg: unknown = JSON.parse(data.slice(1));
        if (!Array.isArray(msg)) return this.fallback();
        if (rtc) this.probe(msg, now);
        else this.control(msg, now);
      } catch {
        this.fallback();
      }
      return;
    }
    if (!rtc) {
      if (this.receiving && !this.peerEnded) return this.io.disconnect();
      if (this.skip) {
        this.skip--;
        return;
      }
    } else if (!this.receiving) {
      // RTC may beat the sender's WS switch marker.
      if (this.early.length >= 256 || (this.bytes += size(data)) > limit) return this.fallback();
      this.early.push(data);
      return;
    } else this.received++;
    this.io.deliver(data);
  }

  private control(msg: unknown[], now: number) {
    const [type, value] = msg;
    if (type === 'end') {
      if (
        this.peerEnded ||
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > this.received ||
        this.received - value > 256
      )
        return this.io.disconnect();
      this.peerEnded = true;
      this.skip = this.received - value;
      return this.fallback();
    }
    if (this.ended) return;
    if (type === 'test' && typeof value === 'number') {
      if (!this.client) this.io.ws(signal('test', value));
      else if (value === this.wsAt) this.wsRTT = now - value;
    } else if (type === 'go') {
      if (this.receiving || !this.samples || (this.client && !this.sending)) return this.fallback();
      this.receiving = true;
      if (!this.sending) this.switch();
      for (const data of this.early) {
        if (this.ended) break;
        this.bytes -= size(data);
        this.received++;
        this.io.deliver(data);
      }
      this.early = [];
    } else this.io.negotiate(msg);
  }

  private switch() {
    this.sending = true;
    this.io.ws(signal('go'));
  }

  private probe([type, stamp, ack]: unknown[], now: number) {
    if (
      type !== (this.client ? 'pong' : 'ping') ||
      typeof stamp !== 'number' ||
      (this.client && (!this.sentAt || stamp !== this.sentAt)) ||
      typeof ack !== 'number' ||
      !Number.isSafeInteger(ack) ||
      ack < this.acknowledged ||
      ack > this.acknowledged + this.pending.length
    )
      return this.fallback();
    for (const p of this.pending.splice(0, ack - this.acknowledged)) this.bytes -= size(p);
    this.acknowledged = ack;
    this.last = now;
    this.samples++;
    if (!this.client) return this.direct(signal('pong', stamp, this.received));
    this.sentAt = 0;
    const ms = now - stamp;
    const slow = ms > 250 || (this.wsRTT != null && ms > this.wsRTT + 60);
    const unstable = this.previous != null && Math.abs(ms - this.previous) > 100;
    this.previous = ms;
    this.bad = slow || unstable ? this.bad + 1 : 0;
    if (this.bad >= 3) return this.fallback();
    if (!this.sending && this.samples >= 3 && !this.bad) this.switch();
  }

  fallback() {
    if (this.ended) return;
    this.ended = true;
    // Stop accepting RTC immediately. The peer knows how many leading packets
    // it already processed, even when the last acknowledgement was lost.
    this.io.ws(signal('end', this.acknowledged));
    for (const packet of this.pending) this.io.ws(packet);
    this.dispose();
  }

  dispose() {
    this.ended = true;
    this.pending = [];
    this.early = [];
    this.io.stop();
  }
}
