// A short burst trips the switch. A minute of healthy samples avoids oscillation.
export class Pressure {
  private delayed: number[] = [];
  private previous?: number;
  private backlog?: number;
  private until = 0;
  constructor(private connections = 24, private players = 16, private delay = 8) {}
  sample(now: number, sockets: number, online: number, queued: boolean) {
    if (this.previous !== undefined && now-this.previous >= 10+this.delay) this.delayed.push(now);
    this.previous = now;
    while (this.delayed.length && now-this.delayed[0]>2000) this.delayed.shift();
    if (queued) this.backlog ??= now;
    else this.backlog = undefined;
    if (sockets>=this.connections || online>=this.players || this.delayed.length>=3 ||
        (this.backlog!==undefined && now-this.backlog>=250)) this.until=now+60000;
    return now<this.until;
  }
}
