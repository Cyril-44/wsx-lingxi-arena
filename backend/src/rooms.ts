import type {Traffic} from './traffic';
import {Witnesses} from './rooms/relay';
import {rules} from '../../shared/simulation/kernel';
import { Handoff, capable } from './handoff';
import { allowsQueue } from '../../shared/modes';
import { randomInt } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { routes } from '../../shared/routes.ts';
import { arenas } from '../../shared/maps.ts';
import { capacity, lockMs, readInput, type Command, type Notice, type PublicRoom, type Options } from '../../shared/protocol.ts';
import { ArenaRoom, valid, power, type RoomLink, type Seat } from '../../shared/room.ts';

import type { Database } from './database';
import { counters, settle, writeScores } from './results';
import { audit } from './security';

export class Room extends ArenaRoom {
  protected override dedicated=true;
  private witnesses=new Witnesses();
  listed = false;
  private connected() {
    return [...this.members.values()].filter(s=>s.ws?.readyState===WebSocket.OPEN);
  }
  summary(s:Seat,m:Extract<Command,{type:'summary'}>,now:number) {
    if(!this.timeline?.relay||this.finished)return;
    if(Array.isArray(m.available))m.available=m.available.map((v,i)=>this.config.seats[i]?null:v);
    const peers=this.connected();
    const result=this.witnesses.accept(m,s,peers,this.tick,this.config.seats.length,now);
    if(result==='end') this.witnesses.endAt=now;
    if(result==='recover') for(const peer of peers) this.command(peer,{type:'resync'},now);
  }
  readonly players = new Map<number, number>();
  readonly trafficId=crypto.randomUUID().slice(0,12);
  matchId = crypto.randomUUID();
  protected override resetResult() {
    this.matchId = crypto.randomUUID();
    this.players.clear();
    this.inherited.clear();
    this.witnesses.reset();
    // Keep the route already chosen for this room.
    this.attempted = true;
  }
  readonly inherited = new Map<number, ReturnType<typeof counters>>();

  // Only original AI seats are empty in config. A disconnected player's fighter
  // can also be AI-controlled, but its ticket and settlement must stay intact.
  replacement(p?: number) {
    if(this.timeline?.relay) {
      if(this.finished)return;
      const candidate=this.witnesses.replacement(this.tick,this.connected(),p);
      return candidate&&this.config.seats[candidate.id]===null?candidate:undefined;
    }
    if (!this.game || this.finished || this.game.rank || this.handoff ||
        ![...this.members.values()].some(s => s.ws?.readyState === WebSocket.OPEN)) return;
    return this.game.fighters.find(f =>
      !f.dead && !f.human && this.config.seats[f.id] === null && (p === undefined || !this.quick || f.p === p));
  }

  choices() {
    const relay = this.witnesses.choices(this.tick, this.connected());
    return this.config.seats.map((seat,i) => {
      if (seat || this.finished) return null;
      const f = this.game?.fighters[i];
      return f ? (f.dead || f.human ? null : f.p) : relay[i] ?? null;
    });
  }
  admit(ws: RoomLink, playerId: number, p?: number, name?: string, slot?: number) {
    if (!this.started) {
      const seat = this.join(ws, p, name);
      seat.playerId = playerId;
      return seat;
    }
    const choice = slot == null ? null : this.choices()[slot];
    const f = slot != null && choice != null ? {id:slot,p:choice} : undefined;
    if (!f) throw Error('暂无可接管的 AI 席位');
    const seat = this.assign(ws, f.id, f.p);
    seat.playerId = playerId;
    if (name) this.config.seats[f.id]!.name = name;
    this.players.set(f.id, playerId);
    if(this.game) {
      const actor=this.game.fighters[f.id];
      this.inherited.set(f.id,counters(actor));
      actor.human=true;
      actor.name=actor.name.replace(/^AI·/, 'P' + (f.id + 1) + '·');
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
  handoff?: Handoff;
  private attempted = false;
  fallback() {
    this.handoff?.cancel();
    this.handoff = undefined;
    this.launch();
  }
  override drop(s:Seat, leave:boolean) {
    this.handoff?.cancel();
    this.handoff=undefined;
    this.witnesses.reset();
    super.drop(s,leave);
  }
  override advance(now:number) {
    if (this.handoff && now>=this.handoff.expires) this.fallback();
    if(this.timeline?.relay && this.witnesses.timedOut(now))return false;
    if(this.witnesses.endAt && !this.finished) this.finished=this.witnesses.endAt;
    return super.advance(now);
  }
  get allowsRTC() {
    return !this.started && !this.attempted && this.config.mode !== 'spy' &&
      !!this.config.assisted && (!this.quick || !!this.config.casual) &&
      [...this.members.values()].every(s => s.ws && capable.has(s) && s.playerId);
  }
  override launch() {
    if (this.started || this.handoff) return;
    if (this.members.size >= 2 && this.allowsRTC && this.prepareLaunch()) {
      this.attempted=true;
      this.handoff = new Handoff(this.members,this.config,this.matchId);
      return;
    }
    super.launch();
    if (this.started)
      for (const seat of this.members.values()) if (seat.playerId) this.players.set(seat.slot, seat.playerId);
  }
}

// RTC can only be negotiated before kickoff. Never divert opted-in players to
// an in-progress server game or let a server-only request change an RTC queue.
export function pickQueueRoom(rooms: Iterable<Room>, options: Options, assisted: boolean,
  choose: (count: number) => number = randomInt) {
  const waiting: Room[] = [];
  for (const room of rooms) {
    if (!room.quick || room.handoff || room.finished || room.config.mode !== options.mode ||
        !!room.config.casual !== !!options.casual || capacity(room.config) !== capacity(options)) continue;
    if (room.started) continue;
    if (!room.members.size || room.members.size >= capacity(options) ||
        !!room.config.assisted !== assisted || (assisted && !room.allowsRTC) ||
        ![...room.members.values()].every(s => s.ws?.readyState === WebSocket.OPEN)) continue;
    waiting.push(room);
  }
  return assisted && waiting.length ? waiting[choose(waiting.length)] : waiting[0];
}

function code() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () => letters[randomInt(32)]).join('');
}
function send(ws: WebSocket | undefined, msg: Notice) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
export function listenRooms(
  server: Server,
  origins: Set<string>,
  db: Database,
  meter: Traffic,
  revoke: (id: number) => void,
  consume: (token: string) => number | undefined,
) {
  const log = audit(db, kick);
  const rooms = new Map<string, Room>(),
    presence = new Set<WebSocket>();
  const hub = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== routes.rooms || !origins.has(req.headers.origin ?? '') || hub.clients.size >= 360)
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => hub.emit('connection', ws));
  });
  function broadcast() {
    for (const ws of presence) send(ws, { type: 'count', count: presence.size });
  }
  // Expose only joinable rooms. Seats, tickets, account IDs and private rooms never enter this feed.
  const browsers = new Set<WebSocket>();
  let revision=0,previous=new Map<string,string>();
  function directory() {
    const entries: PublicRoom[] = [];
    for (const r of rooms.values()) {
      if ((!r.quick && !r.listed) || r.handoff || !r.members.size) continue;
      const players = [...r.members.values()].filter(s => s.ws?.readyState === WebSocket.OPEN).length;
      if (r.finished || !players || (!r.started && (players !== r.members.size || players >= capacity(r.config)))) continue;
      const { mode, size, level, map } = r.config;
      entries.push({ code: r.code, mode, size, level, map, players, playing: r.started,
        kind: !r.quick ? 'custom' : r.config.casual ? 'casual' : 'competitive', rtc: r.allowsRTC });
    }
    return entries;
  }
  function publish(){
    const entries=directory();
    const current=new Map(entries.map(r=>[r.code,JSON.stringify(r)]));
    const removed=[...previous.keys()].filter(code=>!current.has(code));
    const changed=entries.filter(r=>previous.get(r.code)!==current.get(r.code));
    if(removed.length||changed.length){
      previous=current;
      const message:Notice={type:'directoryDelta',version:++revision,rooms:changed,removed};
      const delta=JSON.stringify(message);
      for(const ws of browsers){
        if(ws.bufferedAmount>65536)ws.terminate();
        else if(ws.readyState===WebSocket.OPEN)ws.send(delta);
      }
    }
    return entries;
  }
  const publishRooms=setInterval(()=>{if(browsers.size)publish()},1500);
  // Visitors have no seat and cannot submit input, chat, votes or witness reports.
  const visitors = new Map<WebSocket, { room: Room; id: number; name?: string; expires: number; view?: Seat; last: string; next: number }>();
  const loop = setInterval(() => {
    const now = performance.now();
    for (const [ws,v] of visitors) {
      if (v.view) continue;
      if (now >= v.expires || v.room.finished || !v.room.started) {
        send(ws,{type:'error',message:v.room.finished ? '对局已结束' : '选角超时，已退出房间。'});
        visitors.delete(ws);
        ws.close(4000);
        continue;
      }
      if (now < v.next) continue;
      v.next = now + 500;
      const available = v.room.choices();
      const signature = available.join(',');
      if (signature !== v.last) {
        v.last = signature;
        send(ws,{type:'liveChoices',available,remaining:v.expires-now});
      }
    }
    for (const [key, r] of rooms) {
      try {
        const ended = !!r.finished;
        const keep = r.advance(now);
        if (!ended && r.finished && r.game) settle(db, r.game, r.players, r.matchId, r.tick / 60, r.config.casual, r.inherited);
        if(!ended && r.finished && r.timeline?.relay) writeScores(db,[],{
          uuid:r.matchId,mode:r.config.mode,played:Date.now(),seconds:Math.round(r.tick/60),participants:r.players.size,
        });
        if (keep) continue;
      } catch (e) {
        console.error('Room simulation failed', e);
      }
      rooms.delete(key);
      for (const [ws,v] of visitors) if (v.room===r) ws.close(4004);
      for (const seat of r.members.values()) seat.ws?.close(4004);
    }
  }, 10);
  hub.on('connection', (ws) => {
    let room: Room | undefined,
      seat: Seat | undefined,
      last = performance.now(),
      serial = 0,
      faults = 0,
      count = 0,
      alive = true;
    meter.observe(ws,()=>room??visitors.get(ws)?.room);
    let pingAt=0;
    // 允许入场接口的 15 秒超时先返回。
    const timer = setTimeout(() => ws.terminate(), 18000);
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      pingAt=performance.now();
      ws.ping();
    }, 15000);
    ws.on('pong', () => {
      if(!alive)meter.pong(performance.now()-pingAt);
      alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearInterval(heartbeat);
      clearTimeout(timer);
      browsers.delete(ws);
      const visitor = visitors.get(ws);
      if (visitor?.view) visitor.room.watchers.delete(visitor.view);
      visitors.delete(ws);
      if (presence.delete(ws)) broadcast();
      if (seat?.ws === ws) room?.drop(seat, false);
    });
    ws.on('message', (raw, binary) => {
      try {
        if (ws.readyState !== WebSocket.OPEN) return;
        const now = performance.now();
        if (now - last >= 1000) {
          last = now;
          count = 0;
        }
        if (++count > 100 || presence.has(ws)) {
          log.report(seat?.playerId, '发包过频');
          return ws.close(4013);
        }
        if(binary && Buffer.isBuffer(raw) && raw.length===1 && raw[0]>=128 &&
          (browsers.has(ws)||visitors.has(ws)||seat?.ws===ws))return ws.send(raw);
        if (browsers.has(ws)) {
          if (binary) return ws.close(4000);
          const request = JSON.parse(raw.toString());
          if (request.type !== 'ping' || !Number.isFinite(request.stamp)) return ws.close(4000);
          return send(ws, { type: 'pong', stamp: request.stamp });
        }
        const visitor = visitors.get(ws);
        if (visitor) {
          if (binary) return;
          const action: Command = JSON.parse(raw.toString());
          const target = visitor.room;
          if (action.type === 'leave') return ws.close();
          if (action.type === 'ping' && Number.isFinite(action.stamp)) return send(ws,{type:'pong',stamp:action.stamp});
          if (visitor.view) {
            if (action.type === 'resync' && target.watchers.has(visitor.view)) target.command(visitor.view,action,now);
            return;
          }
          if (now >= visitor.expires || !target.started || target.finished) return ws.close(4000);
          if (action.type === 'watch') visitor.view = target.watch(ws,visitor.id);
          if (action.type === 'takeover' && Number.isInteger(action.slot)) {
            if (target.choices()[action.slot] == null) {
              visitor.last = '-';
              return send(ws,{type:'taken',message:'该 AI 已不可接管，请重新选择。'});
            }
            seat = target.admit(ws,visitor.id,undefined,visitor.name,action.slot);
            visitors.delete(ws);
          }
          return;
        }
        if (binary) {
          if (!seat || seat.ws !== ws || !Buffer.isBuffer(raw)) return ws.close(4000);
          const input = readInput(raw, serial + 1);
          if (!input) {
            log.report(seat.playerId, '输入序号异常');
            if (++faults >= 3) {
              ws.close(4000);
            }
            return;
          }
          serial++;
          const game = room?.game;
          if (!room?.started || room.finished) return;
          if(!game)return room.control(seat,input,now);
          input.keys = input.keys.filter((key) => {
            if (room!.clock > 0) return game.teamGame && (key === 'ready' || key.startsWith('buy'));
            if (key === 'ready' || key.startsWith('buy')) return false;
            if (/^(vote|skipTalk|abstain|trick)/.test(key)) return game.mode === 'spy';
            if (key.startsWith('deal')) return game.mode === 'freight';
            return true;
          });
          return room.control(seat, input, now);
        }
        const m: Command = JSON.parse(raw.toString());
        if (seat && room) {
          if (seat.ws !== ws) return;
          if (m.type === 'leave') {
            room.drop(seat, true);
            ws.close();
            return;
          }
          if(m.type==='summary')return room.summary(seat,m,now);
          if (m.type==='rtc') {
            const result=room.handoff?.process(seat,m,db);
            if (result==='cancel') room.fallback();
            if (result==='commit') {
              rooms.delete(room.code);
              for (const s of room.members.values()) {
                const link=s.ws;
                s.ws=undefined;
                link?.close();
              }
            }
            return;
          }
          if (room.handoff && m.type!=='ping' && m.type!=='chat') return;
          if (
            !['chat', 'resync', 'ping', 'pick', 'lock', 'swap', 'rematch'].includes(m.type)
          ) {
            log.report(seat.playerId, '无效房间指令');
            if (++faults >= 3) {
              log.strike(seat.playerId,'无效房间指令');
              ws.close(4000);
            }
            return;
          }
          return room.command(seat, m, now);
        }
        clearTimeout(timer);
        if (m.type === 'directory') {
          const entries=publish();
          const list=JSON.stringify({type:"directory",version:revision,rooms:entries});
          browsers.add(ws);
          return ws.send(list);
        }
        if (m.type === 'presence') {
          presence.add(ws);
          broadcast();
          return;
        }
        const playerId = 'admission' in m && typeof m.admission === 'string' && consume(m.admission);
        if (!playerId) {
          send(ws, { type: 'error', message: '请先注册并登录游戏账号。' });
          return ws.close(4000);
        }
        if (
          m.type !== 'resume' && (Array.from(visitors.values()).some(v=>v.id===playerId) ||
          Array.from(rooms.values()).some(
            (r) =>
              !r.finished &&
              (Array.from(r.players.values()).includes(playerId) ||
                Array.from(r.members.values()).some((s) => s.playerId === playerId)),
          ))
        ) {
          send(ws, { type: 'error', message: '账号已有对局，请先返回原房间。' });
          return ws.close(4000);
        }
        if(!('rules' in m)||m.rules!==rules) {
          send(ws,{type:'error',message:'游戏版本已更新，请刷新网页后重新进入。'});
          return ws.close(4000);
        }
        // A new admission retires the old rematch seat, even in another tab.
        if (m.type !== 'resume') for (const old of rooms.values()) {
          if (!old.finished) continue;
          for (const former of old.members.values()) if (former.playerId === playerId) {
            const link = former.ws;
            old.drop(former, true);
            link?.close(4001);
          }
        }
        const name = db.one<{ name: string }>('SELECT name FROM players WHERE id=?',playerId)?.name;
        if (m.type === 'join' || m.type === 'resume') {
          room = rooms.get(m.code);
          if (!room || room.handoff) throw Error('房间不存在或已关闭');
          if (m.type === 'join' && room.quick && !room.started && room.config.assisted && m.rtcOptIn !== true) {
            send(ws, {type:'error', message:'请先勾选「使用服务器辅助 RTC 直连」再加入此房间。'});
            return ws.close(4000);
          }
          if (m.type === 'join' && room.started) {
            if (room.finished) throw Error('房间不存在或已关闭');
            visitors.set(ws,{room,id:playerId,name,expires:now+lockMs,last:'-',next:0});
            return;
          }
          seat = m.type === 'resume' ? room.resume(ws, m.ticket, playerId, m.since) : room.admit(ws, playerId, undefined, name);
          if (m.rtcOptIn===true) capable.add(seat);
          else capable.delete(seat);
          return;
        }
        if ((m.type !== 'create' && m.type !== 'queue') || !valid(m.options)) return ws.close(4000);
        const o = m.options;
        const assisted = m.rtcOptIn === true && o.mode !== 'spy' && (m.type === 'create' || !!o.casual);
        if (m.type === 'queue') {
          if (!allowsQueue(o.mode, !!o.casual) || !power(m.p)) return ws.close(4000);
          room = pickQueueRoom(rooms.values(), o, assisted);
        }
        if (!room) {
          if (rooms.size >= 200) throw Error('房间已满');
          let key = code();
          while (rooms.has(key)) key = code();
          room = new Room(key, o, m.type === 'queue');
          room.metrics=meter;
          if (assisted) room.config.assisted = true;
          room.listed = m.type === 'create' && m.listed === true;
          rooms.set(key, room);
        }
        seat = m.type === 'queue' ? room.admit(ws, playerId, m.p, name) : room.admit(ws, playerId, undefined, name);
        if (m.rtcOptIn===true) capable.add(seat);
        else capable.delete(seat);
      } catch (e) {
        log.report(seat?.playerId, '消息格式异常');
        log.strike(seat?.playerId,'消息格式异常');
        const message =
          e instanceof Error &&
          ['暂无可接管的 AI 席位', '房间已满', '房间不存在或已关闭', '席位已过期', '房间已满或已开局'].includes(e.message)
            ? e.message
            : '请求无效';
        send(ws, { type: 'error', message });
        ws.close(4000);
      }
    });
  });
  function overview() {
    const ids = new Set<number>();
    for (const room of rooms.values()) for (const seat of room.members.values())
      if (seat.playerId) ids.add(seat.playerId);
    const names = new Map<number,string>();
    if (ids.size) {
      const rows = db.many<{id:number;name:string}>(
        'SELECT id,name FROM players WHERE id IN (' + Array.from(ids,()=>'?').join(',') + ')', ...ids,
      );
      for (const player of rows) names.set(player.id,player.name);
    }
    const roomsView = Array.from(rooms.values(), (r) => {
      const online = Array.from(r.members.values()).filter((s) => s.ws?.readyState === WebSocket.OPEN).length;
      return {
        players: Array.from(r.members.values(), (s) => ({
          slot: s.slot, id: s.playerId, name: s.playerId ? names.get(s.playerId) : undefined,
          online: s.ws?.readyState === WebSocket.OPEN,
        })).sort((a,b)=>a.slot-b.slot),
        listed: r.listed,
        code: r.code,
        quick: r.quick,
        casual: !!r.config.casual,
        mode: r.config.mode,
        map: arenas[r.config.map].name,
        status: r.finished
          ? '已结束'
          : r.started
            ? online
              ? '对战中'
              : '暂停'
            : r.deadline
              ? '倒计时'
              : '等待中',
        seconds: Math.floor(r.game?.time ?? r.tick / 60),
        online,
        away: r.members.size - online,
        capacity: r.config.seats.length,
      };
    });
    return { rooms: roomsView, presence: presence.size };
  }
  function kick(id: number) {
    revoke(id);
    for (const [ws,v] of visitors) if (v.id===id) ws.close(4000);
    for (const r of rooms.values())
      for (const s of r.members.values())
        if (s.playerId === id) {
          const link = s.ws;
          r.drop(s, true);
          link?.close(4000);
        }
  }
  function stop() {
    log.stop();
    clearInterval(loop);
    clearInterval(publishRooms);
    for (const ws of hub.clients) ws.terminate();
    hub.close();
  }
  function connectedIds() {
    const ids = new Set<number>();
    for (const room of rooms.values()) for (const seat of room.members.values())
      if (seat.playerId && seat.ws?.readyState === WebSocket.OPEN) ids.add(seat.playerId);
    return ids;
  }
  return { overview, kick, clear: log.clear, stop, connectedIds, incidents: log.recent };
}
