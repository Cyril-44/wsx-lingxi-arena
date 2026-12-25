import {costume,progress} from './festival';
import {crystals} from '../../shared/festival';
import {Witnesses} from './rooms/relay';
import {rules} from '../../shared/simulation/kernel';
import { Pressure } from './pressure';
import { Handoff, capable } from './handoff';
import { allowsQueue } from '../../shared/modes';
import { randomInt } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { routes } from '../../shared/routes.ts';
import { arenas } from '../../shared/maps.ts';
import { capacity, matchWait, readInput, type Command, type Frame, type Notice, type PublicRoom } from '../../shared/protocol.ts';
import { ArenaRoom, valid, power, type RoomLink, type Seat } from '../../shared/room.ts';

import type { Database } from './database';
import { counters, settle, writeScores } from './results';
import { visibleFrame } from './visibility';
import { audit } from './security';
import { validName } from '../../shared/accounts';
import { levelOf } from '../../shared/career';
import { mastery, duelScore, seasonAt } from './career';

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
  matchId = crypto.randomUUID();
  opponent?: number;
  rated = false;
  outfit?: (player:number)=>import('../../shared/festival').Look;
  honors?: (player: number, power: number) => { mastery: number; points: number; feat: boolean };
  scores?: (a: number, b: number) => import('../../shared/protocol').DuelScore;
  protected override resetResult() {
    this.matchId = crypto.randomUUID();
    this.players.clear();
    this.inherited.clear();
    this.witnesses = new Witnesses();
    this.attempted = true;
    this.listed = false;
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

  admit(ws: RoomLink, playerId: number, maxWait?: number, p?: number, name?: string) {
    if (!this.started) {
      const seat = this.join(ws, maxWait, p, name, this.outfit?.(playerId));
      seat.playerId = playerId;
      return seat;
    }
    const f = this.replacement(p);
    if (!f) throw Error('暂无可接管的 AI 席位');
    const seat = this.assign(ws, f.id, f.p);
    seat.playerId = playerId;
    if (name) this.config.seats[f.id]!.name = name;
    if(this.honors) Object.assign(this.config.seats[f.id]!,this.honors(playerId,f.p));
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
  override snapshot(s: Seat, frame?: Frame, cache?: Map<Frame | null, Uint8Array>) {
    super.snapshot(s, frame ?? visibleFrame(this.game!, this.clock, s.slot), cache);
  }
  override publish() {
    for (const seat of this.members.values()) if(seat.ws) this.snapshot(seat);
  }
  overloaded = () => false;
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
    return !this.started && this.config.mode !== 'spy' &&
      (this.quick ? !!this.config.casual : !!this.config.assisted) &&
      [...this.members.values()].every(s => s.ws && capable.has(s) && s.playerId);
  }
  override launch() {
    if (this.started || this.handoff) return;
    if (this.opponent && !this.members.get(1)?.ws) return;
    if (!this.prepareLaunch()) return;
    for (const s of this.members.values()) {
      const pick = this.config.seats[s.slot]!;
      if (this.honors && s.playerId) Object.assign(pick,this.honors(s.playerId, pick.p!));
    }
    this.config.resultId = this.matchId;
    const a = this.members.get(0)?.playerId, b = this.members.get(1)?.playerId;
    if (this.config.mode === 'duel') this.config.duelScore = a && b ? this.scores?.(a,b) : undefined;
    this.rated = this.config.mode !== 'gift' && this.quick && !this.config.casual && this.members.size === capacity(this.config) &&
      [...this.members.values()].every(s => s.playerId && s.ws?.readyState === 1);
    const eligible = this.quick ? this.members.size === capacity(this.config) && this.overloaded() : this.members.size >= 2;
    if (!this.attempted && eligible && this.allowsRTC) {
      this.attempted=true;
      this.handoff = new Handoff(this.members,this.config,this.matchId);
      return;
    }
    super.launch();
    if (this.started)
      for (const seat of this.members.values()) if (seat.playerId) this.players.set(seat.slot, seat.playerId);
  }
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
  revoke: (id: number) => void,
  consume: (token: string) => number | undefined,
  online = () => 0,
  pressure = new Pressure(),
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
  const browsers = new Map<WebSocket, string>();
  function directory(): Notice {
    const entries: PublicRoom[] = [];
    for (const r of rooms.values()) {
      if ((!r.quick && !r.listed) || r.handoff || !r.members.size) continue;
      const players = [...r.members.values()].filter(s => s.ws?.readyState === WebSocket.OPEN).length;
      if (r.started ? !r.replacement() : players !== r.members.size || players >= capacity(r.config)) continue;
      const { mode, size, level, map } = r.config;
      entries.push({ code: r.code, mode, size, level, map, players, playing: r.started,
        kind: !r.quick ? 'custom' : r.config.casual ? 'casual' : 'competitive', rtc: r.allowsRTC });
    }
    return { type: 'directory', rooms: entries };
  }
  const publishRooms = setInterval(() => {
    if (!browsers.size) return;
    const current = JSON.stringify(directory());
    for (const [ws, previous] of browsers) {
      if (current === previous) continue;
      if (ws.bufferedAmount > 65536) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) {
        ws.send(current);
        browsers.set(ws, current);
      }
    }
  }, 1500);
  let overloaded=false;
  const loop = setInterval(() => {
    const now = performance.now();
    let queued=false;
    for (const ws of hub.clients) if (ws.bufferedAmount>=16384) { queued=true; break; }
    overloaded=pressure.sample(now,hub.clients.size,Math.max(presence.size,online()),queued);
    for (const [key, r] of rooms) {
      try {
        const ended = !!r.finished;
        const keep = r.advance(now);
        if (!ended && r.finished && r.game) settle(db, r.game, r.players, r.matchId, r.tick / 60, r.config.casual, r.inherited, r.rated);
        if(!ended && r.finished && r.timeline?.relay) writeScores(db,[],{
          uuid:r.matchId,mode:r.config.mode,played:Date.now(),seconds:Math.round(r.tick/60),participants:r.players.size,
        });
        if (keep) continue;
      } catch (e) {
        console.error('Room simulation failed', e);
      }
      rooms.delete(key);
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
    // 允许入场接口的 15 秒超时先返回。
    const timer = setTimeout(() => ws.terminate(), 18000);
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 15000);
    ws.on('pong', () => {
      alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearInterval(heartbeat);
      clearTimeout(timer);
      browsers.delete(ws);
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
        if (browsers.has(ws)) {
          if (binary) return ws.close(4000);
          const request = JSON.parse(raw.toString());
          if (request.type !== 'ping' || !Number.isFinite(request.stamp)) return ws.close(4000);
          return send(ws, { type: 'pong', stamp: request.stamp });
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
            if (room!.clock > 0) return game.teamGame && !game.gifts && (key === 'ready' || key.startsWith('buy'));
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
            !['chat', 'resync', 'ping', 'pick', 'launch', 'swap', 'again'].includes(m.type) ||
            (m.type === 'launch' && seat.slot !== 0)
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
          const list = JSON.stringify(directory());
          browsers.set(ws, list);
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
          m.type !== 'resume' &&
          Array.from(rooms.values()).some(
            (r) =>
              ((!r.finished && Array.from(r.players.values()).includes(playerId)) ||
                Array.from(r.members.values()).some((s) => s.playerId === playerId)),
          )
        ) {
          send(ws, { type: 'error', message: '账号已有对局，请先返回原房间。' });
          return ws.close(4000);
        }
        if(!('rules' in m)||m.rules!==rules) {
          send(ws,{type:'error',message:'游戏版本已更新，请刷新网页后重新进入。'});
          return ws.close(4000);
        }
        const name = db.one<{ name: string }>('SELECT name FROM players WHERE id=?',playerId)?.name;
        if (m.type === 'join' || m.type === 'resume') {
          room = rooms.get(m.code);
          if (!room || room.handoff) throw Error('房间不存在或已关闭');
          if (m.type === 'join' && room.opponent && room.opponent !== playerId) throw Error('房间不存在或已关闭');
          seat = m.type === 'resume' ? room.resume(ws, m.ticket, playerId) : room.admit(ws, playerId, undefined, undefined, name);
          if (m.autoRTC===true) capable.add(seat);
          else capable.delete(seat);
          return;
        }
        if ((m.type !== 'create' && m.type !== 'queue') || !valid(m.options)) return ws.close(4000);
        const o = m.options;
        if (m.type === 'queue') {
          if (!allowsQueue(o.mode, !!o.casual) || !power(m.p) || !Number.isInteger(m.maxWait) ||
              m.maxWait < matchWait.min || m.maxWait > matchWait.max) return ws.close(4000);
          const candidates = [...rooms.values()].filter(r =>
            r.quick && !r.handoff && !r.finished && r.config.mode === o.mode &&
            !!r.config.casual === !!o.casual && capacity(r.config) === capacity(o));
          room = candidates.find(r => r.replacement(m.p)) ??
            candidates.find(r => !r.started && r.members.size < capacity(o) &&
              [...r.members.values()].every(s => s.ws));
        }
        if (!room) {
          if (rooms.size >= 200) throw Error('房间已满');
          let key = code();
          while (rooms.has(key)) key = code();
          room = new Room(key, o, m.type === 'queue');
          room.scores = (a,b) => duelScore(db,a,b);
          room.outfit = id=>costume(db,id);
          room.honors = (id,p) => {
            const row = mastery(db,id).find(m => m.power === p);
            const points = db.one<{points:number}>('SELECT points FROM seasons WHERE player=? AND season=?',id,seasonAt(Date.now()))?.points ?? 0;
            return {mastery: levelOf(row?.xp ?? 0), points, feat: !!row?.feat, look:costume(db,id),crystals:crystals(progress(db,id))};
          };
          if (m.type === 'create' && m.opponent !== undefined) {
            const target = o.mode === 'duel' && validName(m.opponent) &&
              db.one<{id:number;name:string}>('SELECT id,name FROM players WHERE name=? AND disabled=0 AND id<>?',m.opponent,playerId);
            if (!target) throw Error('房间不存在或已关闭');
            room.opponent = target.id;
            room.config.opponent = target.name;
          }
          room.overloaded=()=>overloaded;
          if (m.type === 'create' && m.autoRTC === true && o.mode !== 'spy') room.config.assisted = true;
          room.listed = m.type === 'create' && m.listed === true && !room.opponent;
          rooms.set(key, room);
        }
        seat = m.type === 'queue' ? room.admit(ws, playerId, m.maxWait, m.p, name) : room.admit(ws, playerId, undefined, undefined, name);
        if (m.autoRTC===true) capable.add(seat);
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
  function invites(id: number) {
    return [...rooms.values()].filter(r => r.opponent === id && !r.started &&
      r.members.size === 1 && r.members.get(0)?.ws && r.members.get(0)?.playerId !== id)
      .map(r => ({ name: r.config.seats[0]!.name!, code: r.code }));
  }
  return { overview, kick, clear: log.clear, stop, connectedIds, incidents: log.recent, invites };
}
