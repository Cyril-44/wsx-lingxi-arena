import { interrupted, roomRecord } from './game-history';
import { listenLinks, type NetworkObserver } from './rooms/transport';
import { Room, pickQueueRoom } from './rooms/host';
import { roomDirectory } from './rooms/directory';
export { Room, pickQueueRoom } from './rooms/host';
import { rules } from '../../shared/simulation/kernel';
import { capable } from './handoff';
import {costume,progress} from './festival';
import {crystals} from '../../shared/festival';
import { allowsQueue } from '../../shared/modes';
import { randomInt } from 'node:crypto';
import type { Server } from 'node:http';
import { arenas } from '../../shared/maps.ts';
import { isProbe, lockMs, readInput, type Command, type Notice } from '../../shared/protocol.ts';
import { valid, power, type RoomLink, type Seat } from '../../shared/room.ts';

import type { Database } from './database';
import { settle, writeScores } from './results';
import { audit } from './security';
import { validName } from '../../shared/accounts';
import { levelOf } from '../../shared/career';
import { mastery, duelScore, seasonAt } from './career';

function code() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () => letters[randomInt(32)]).join('');
}
function send(ws: RoomLink | undefined, msg: Notice) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}
export function listenRooms(
  server: Server,
  origins: Set<string>,
  db: Database,
  meter: NetworkObserver | undefined,
  revoke: (id: number) => void,
  consume: (token: string) => number | undefined,
) {
  const log = audit(db, kick);
  const rooms = new Map<string, Room>(),
    presence = new Set<RoomLink>();
  function broadcast() {
    for (const ws of presence) send(ws, { type: 'count', count: presence.size });
  }
  const directory = roomDirectory(rooms);
  // Visitors have no seat and cannot submit input, chat, votes or witness reports.
  const visitors = new Map<
    RoomLink,
    { room: Room; id: number; name?: string; expires: number; view?: Seat; last: string; next: number }
  >();
  const loop = setInterval(() => {
    const now = performance.now();
    for (const [ws, v] of visitors) {
      if (v.view) continue;
      if (now >= v.expires || v.room.finished || !v.room.started) {
        send(ws, { type: 'error', message: v.room.finished ? '对局已结束' : '选角超时，已退出房间。' });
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
        send(ws, { type: 'liveChoices', available, remaining: v.expires - now });
      }
    }
    for (const [key, r] of rooms) {
      try {
        const ended = !!r.finished;
        const keep = r.advance(now);
        if (!ended && r.finished && r.game) settle(db, r.game, r.players, r.matchId, r.tick / 60, r.config.casual, r.inherited, r.rated, roomRecord(r));
        if(!ended && r.finished && r.timeline?.relay) writeScores(db,[],{
          roster:roomRecord(r),uuid:r.matchId,mode:r.config.mode,played:Date.now(),seconds:Math.round(r.tick/60),participants:r.players.size,
        });
        if (keep) continue;
        interrupted(db,r);
      } catch (e) {
        console.error('Room simulation failed', e);
      }
      rooms.delete(key);
      for (const [ws, v] of visitors) if (v.room === r) ws.close(4004);
      for (const seat of r.members.values()) seat.ws?.close(4004);
    }
  }, 10);
  const stopLinks = listenLinks(server, origins, meter, (ws) => {
    let room: Room | undefined,
      seat: Seat | undefined,
      last = performance.now(),
      serial = 0,
      faults = 0,
      count = 0;
    function closed() {
      directory.remove(ws);
      const visitor = visitors.get(ws);
      if (visitor?.view) visitor.room.watchers.delete(visitor.view);
      visitors.delete(ws);
      if (presence.delete(ws)) broadcast();
      if (seat?.ws === ws) room?.drop(seat, false);
    }
    function message(raw: string | Buffer) {
      const binary = typeof raw !== 'string';
      try {
        if (ws.readyState !== 1) return;
        const now = performance.now();
        if (now - last >= 1000) {
          last = now;
          count = 0;
        }
        if (++count > 100 || presence.has(ws)) {
          log.report(seat?.playerId, '发包过频');
          return ws.close(4013);
        }
        if (binary && isProbe(raw) && (directory.has(ws) || visitors.has(ws) || seat?.ws === ws))
          return ws.send(raw);
        if (directory.has(ws)) {
          if (binary) return ws.close(4000);
          const request = JSON.parse(raw);
          if (request.type !== 'ping' || !Number.isFinite(request.stamp)) return ws.close(4000);
          return send(ws, { type: 'pong', stamp: request.stamp });
        }
        const visitor = visitors.get(ws);
        if (visitor) {
          if (binary) return;
          const action: Command = JSON.parse(raw);
          const target = visitor.room;
          if (action.type === 'leave') return ws.close();
          if (action.type === 'ping' && Number.isFinite(action.stamp))
            return send(ws, { type: 'pong', stamp: action.stamp });
          if (visitor.view) {
            if (action.type === 'resync' && target.watchers.has(visitor.view))
              target.command(visitor.view, action, now);
            return;
          }
          if (now >= visitor.expires || !target.started || target.finished) return ws.close(4000);
          if (action.type === 'watch') visitor.view = target.watch(ws, visitor.id);
          if (action.type === 'takeover' && Number.isInteger(action.slot)) {
            if (target.choices()[action.slot] == null) {
              visitor.last = '-';
              return send(ws, { type: 'taken', message: '该 AI 已不可接管，请重新选择。' });
            }
            seat = target.admit(ws, visitor.id, undefined, visitor.name, action.slot);
            visitors.delete(ws);
          }
          return;
        }
        if (binary) {
          if (!seat || seat.ws !== ws) return ws.close(4000);
          const input = readInput(raw, serial + 1);
          if (!input) {
            log.report(seat.playerId, '输入序号异常');
            if (++faults >= 3) {
              ws.close(4000);
            }
            return;
          }
          serial++;
          return room?.acceptInput(seat, input, now);
        }
        const m: Command = JSON.parse(raw);
        if (seat && room) {
          if (seat.ws !== ws) return;
          if (m.type === 'leave') {
            room.drop(seat, true);
            ws.close();
            return;
          }
          if (m.type === 'summary') return room.summary(seat, m, now);
          if (m.type === 'rtc') {
            const result = room.handoff?.process(seat, m, db);
            if (result === 'cancel') room.fallback();
            if (result === 'commit') {
              rooms.delete(room.code);
              for (const s of room.members.values()) {
                const link = s.ws;
                s.ws = undefined;
                link?.close();
              }
            }
            return;
          }
          if (room.handoff && m.type !== 'ping' && m.type !== 'chat') return;
          if (!['chat', 'resync', 'ping', 'pick', 'lock', 'swap', 'rematch'].includes(m.type)) {
            log.report(seat.playerId, '无效房间指令');
            if (++faults >= 3) {
              log.strike(seat.playerId, '无效房间指令');
              ws.close(4000);
            }
            return;
          }
          return room.command(seat, m, now);
        }
        if (m.type === 'directory') return directory.subscribe(ws);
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
          (Array.from(visitors.values()).some((v) => v.id === playerId) ||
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
        if (!('rules' in m) || m.rules !== rules) {
          send(ws, { type: 'error', message: '游戏版本已更新，请刷新网页后重新进入。' });
          return ws.close(4000);
        }
        // A new admission retires the old rematch seat, even in another tab.
        if (m.type !== 'resume')
          for (const old of rooms.values()) {
            if (!old.finished) continue;
            for (const former of old.members.values())
              if (former.playerId === playerId) {
                const link = former.ws;
                old.drop(former, true);
                link?.close(4001);
              }
          }
        const name = db.one<{ name: string }>('SELECT name FROM players WHERE id=?', playerId)?.name;
        if (m.type === 'join' || m.type === 'resume') {
          room = rooms.get(m.code);
          if (!room || room.handoff) throw Error('房间不存在或已关闭');
          if (m.type === 'join' && room.opponent && room.opponent !== playerId) throw Error('房间不存在或已关闭');
          if (
            m.type === 'join' &&
            room.quick &&
            !room.started &&
            room.config.assisted &&
            m.rtcOptIn !== true
          ) {
            send(ws, { type: 'error', message: '请先勾选「使用服务器辅助 RTC 直连」再加入此房间。' });
            return ws.close(4000);
          }
          if (m.type === 'join' && room.started) {
            if (room.finished) throw Error('房间不存在或已关闭');
            visitors.set(ws, { room, id: playerId, name, expires: now + lockMs, last: '-', next: 0 });
            return;
          }
          seat =
            m.type === 'resume'
              ? room.resume(ws, m.ticket, playerId, m.since)
              : room.admit(ws, playerId, undefined, name);
          if (m.rtcOptIn === true) capable.add(seat);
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
          room.metrics = meter;
          if (assisted) room.config.assisted = true;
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
            room.challenge(target.id);
            room.config.opponent = target.name;
          }
          room.listed = m.type === 'create' && m.listed === true && !room.opponent;
          rooms.set(key, room);
        }
        seat =
          m.type === 'queue'
            ? room.admit(ws, playerId, m.p, name)
            : room.admit(ws, playerId, undefined, name);
        if (m.rtcOptIn === true) capable.add(seat);
        else capable.delete(seat);
      } catch (e) {
        log.report(seat?.playerId, '消息格式异常');
        log.strike(seat?.playerId, '消息格式异常');
        const message =
          e instanceof Error &&
          [
            '暂无可接管的 AI 席位',
            '房间已满',
            '房间不存在或已关闭',
            '席位已过期',
            '房间已满或已开局',
          ].includes(e.message)
            ? e.message
            : '请求无效';
        send(ws, { type: 'error', message });
        ws.close(4000);
      }
    }
    return { source: () => room, closed, message };
  });
  function overview() {
    const ids = new Set<number>();
    for (const room of rooms.values())
      for (const seat of room.members.values()) if (seat.playerId) ids.add(seat.playerId);
    const names = new Map<number, string>();
    if (ids.size) {
      const rows = db.many<{ id: number; name: string }>(
        'SELECT id,name FROM players WHERE id IN (' + Array.from(ids, () => '?').join(',') + ')',
        ...ids,
      );
      for (const player of rows) names.set(player.id, player.name);
    }
    const roomsView = Array.from(rooms.values(), (r) => {
      const online = Array.from(r.members.values()).filter((s) => s.ws?.readyState === 1).length;
      return {
        players: Array.from(r.members.values(), (s) => ({
          slot: s.slot,
          id: s.playerId,
          name: s.playerId ? names.get(s.playerId) : undefined,
          online: s.ws?.readyState === 1,
        })).sort((a, b) => a.slot - b.slot),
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
    for (const [ws, v] of visitors) if (v.id === id) ws.close(4000);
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
    directory.stop();
    for (const room of rooms.values()) interrupted(db,room);
    stopLinks();
  }
  function connectedIds() {
    const ids = new Set<number>();
    for (const room of rooms.values())
      for (const seat of room.members.values())
        if (seat.playerId && seat.ws?.readyState === 1) ids.add(seat.playerId);
    return ids;
  }
  function invites(id: number) {
    return [...rooms.values()].filter(r => r.opponent === id && !r.started &&
      r.members.size === 1 && r.members.get(0)?.ws && r.members.get(0)?.playerId !== id)
      .map(r => ({ name: r.config.seats[0]!.name!, code: r.code }));
  }
  return { overview, kick, clear: log.clear, stop, connectedIds, incidents: log.recent, invites };
}
