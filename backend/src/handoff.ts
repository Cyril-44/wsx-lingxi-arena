import type { Config, Command, Notice } from '../../shared/protocol';
import type { Seat } from '../../shared/room';
import type { Database } from './database';

export const capable = new WeakSet<Seat>();
export class Handoff {
  private ready = new Set<number>();
  private forwarded = new Set<string>();
  readonly expires = performance.now()+12000;
  constructor(private seats: Map<number,Seat>, private config: Config, readonly id: string) {
    for (const seat of seats.values())
      this.send(seat,{type:'prepare',id,slot:seat.slot,config});
  }
  private send(seat: Seat, notice: Notice) {
    if (seat.ws?.readyState===1) seat.ws.send(JSON.stringify(notice));
  }
  cancel() {
    for (const seat of this.seats.values()) this.send(seat,{type:'cancelRTC',id:this.id});
  }
  process(seat: Seat, m: Extract<Command,{type:'rtc'}>, db: Database) {
    if (m.id!==this.id) return;
    if (m.step==='fail') return 'cancel';
    if (m.step==='signal') {
      const other=this.seats.get(m.to);
      const key=seat.slot+'-'+m.to;
      if (!other || (seat.slot===0)===(other.slot===0) || this.forwarded.has(key) ||
          typeof m.data!=='string' || !/^[a-zA-Z0-9_-]{1,3600}$/.test(m.data)) return 'cancel';
      this.forwarded.add(key);
      this.send(other,{type:'signal',id:this.id,from:seat.slot,data:m.data});
      return;
    }
    if (m.step!=='ready') return;
    this.ready.add(seat.slot);
    if (this.ready.size!==this.seats.size) return;
    if ([...this.seats.values()].some(s=>s.ws?.readyState!==1)) return 'cancel';
    db.raw.exec('BEGIN IMMEDIATE');
    try {
      const now=Date.now();
      db.run('DELETE FROM direct_seats WHERE started<?',now-30*86400000);
      for (const s of this.seats.values())
        db.run('INSERT INTO direct_seats VALUES(?,?,?,?,?,?,?,NULL)','auto:'+this.id,s.playerId!,s.slot,
          this.config.mode,this.config.map,this.config.seats[s.slot]!.p!,now);
      db.raw.exec('COMMIT');
    } catch {
      db.raw.exec('ROLLBACK');
      return 'cancel';
    }
    // Queue the start on guests first. RTC messages arriving before commit are buffered there.
    for (const s of this.seats.values()) if (s.slot) this.send(s,{type:'commitRTC',id:this.id});
    this.send(this.seats.get(0)!,{type:'commitRTC',id:this.id});
    return 'commit';
  }
}
