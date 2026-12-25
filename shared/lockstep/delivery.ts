/** Reliable, ordered transport shared by WebSocket and RTC hosts. */
export interface RoomLink {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string | Uint8Array): void;
  close(code?: number): void;
  terminate(): void;
}

export interface RoomMetrics {
  frame(ms: number): void;
  backlog(bytes: number): void;
}

// One queue per link. A new bootstrap replaces the whole queue, never a single
// batch. The packets themselves are immutable and shared across all seats.
export class Delivery {
  private bytes: number;
  private stalledSince?: number;
  private head = 0;

  constructor(
    private readonly link: RoomLink,
    private readonly packets: Uint8Array[],
    private readonly stallMs: number,
    private readonly metrics?: RoomMetrics,
  ) {
    this.bytes = packets.reduce((sum, packet) => sum + packet.length, 0);
  }

  push(packet: Uint8Array, now: number) {
    this.packets.push(packet);
    this.bytes += packet.length;
    this.drain(now);
  }

  drain(now: number) {
    const { link, packets } = this;
    if (this.head === packets.length || link.readyState !== 1) return;
    const queued = this.bytes + link.bufferedAmount;
    this.metrics?.backlog(queued);
    if (link.bufferedAmount > 512000 || packets.length - this.head > 55000 || queued > 5 * 1024 * 1024)
      return link.terminate();

    if (link.bufferedAmount >= 16384) {
      this.stalledSince ??= now;
      if (now - this.stalledSince > this.stallMs) link.terminate();
      return;
    }
    this.stalledSince = undefined;
    const end = Math.min(this.head + 64, packets.length);
    while (this.head < end && link.bufferedAmount < 16384) {
      const packet = packets[this.head++];
      this.bytes -= packet.length;
      link.send(packet);
    }
    if (this.head === packets.length) this.head = packets.length = 0;
    else if (this.head >= 1024) {
      packets.splice(0, this.head);
      this.head = 0;
    }
  }
}
