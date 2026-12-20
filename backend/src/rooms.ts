import { randomInt } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { routes } from '../../shared/routes.ts';
import { arenas } from '../../shared/maps.ts';
import { capacity, unpackInput, type Command, type Notice } from '../../shared/protocol.ts';
import { ArenaRoom, valid, power, type Seat } from '../../shared/room.ts';

export class Room extends ArenaRoom {}

function code() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () => letters[randomInt(32)]).join('');
}
function send(ws: WebSocket | undefined, msg: Notice) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
export function listenRooms(server: Server, origins: Set<string>, consume: (token: string) => number | undefined) {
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
  const loop = setInterval(() => {
    const now = performance.now();
    for (const [key, r] of rooms) {
      try {
        if (r.advance(now)) continue;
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
        if (++count > 100 || presence.has(ws)) return ws.close(4013);
        if (binary) {
          if (!seat || seat.ws !== ws || !Buffer.isBuffer(raw)) return ws.close(4000);
          return room!.control(seat, unpackInput(raw), now);
        }
        const m: Command = JSON.parse(raw.toString());
        if (seat && room) {
          if (seat.ws !== ws) return;
          if (m.type === 'leave') {
            room.drop(seat, true);
            ws.close();
            return;
          }
          return room.command(seat, m, now);
        }
        clearTimeout(timer);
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
        if (m.type === 'join' || m.type === 'resume') {
          room = rooms.get(m.code);
          if (!room || (room.quick && m.type === 'join')) throw Error('房间不存在或已关闭');
          seat = m.type === 'resume' ? room.resume(ws, m.ticket, playerId) : room.join(ws);
          seat.playerId = playerId;
          return;
        }
        if ((m.type !== 'create' && m.type !== 'queue') || !valid(m.options)) return ws.close(4000);
        const o = m.options;
        if (m.type === 'queue') {
          if (!power(m.p) || !Number.isInteger(m.minimum) || m.minimum < 2 || m.minimum > capacity(o))
            return ws.close(4000);
          room = [...rooms.values()].find(
            (r) =>
              r.quick &&
              !r.game &&
              r.config.mode === o.mode &&
              capacity(r.config) === capacity(o) &&
              r.members.size < capacity(o) &&
              ![...r.members.values()].some((s) => !s.ws),
          );
        }
        if (!room) {
          if (rooms.size >= 200) throw Error('房间已满');
          let key = code();
          while (rooms.has(key)) key = code();
          room = new Room(key, o, m.type === 'queue');
          rooms.set(key, room);
        }
        seat = m.type === 'queue' ? room.join(ws, m.minimum, m.p) : room.join(ws);
        seat.playerId = playerId;
      } catch (e) {
        const message =
          e instanceof Error &&
          ['房间已满', '房间不存在或已关闭', '席位已过期', '房间已满或已开局'].includes(e.message)
            ? e.message
            : '请求无效';
        send(ws, { type: 'error', message });
        ws.close(4000);
      }
    });
  });
  function overview() {
    const roomsView = Array.from(rooms.values(), r => {
      const online = Array.from(r.members.values()).filter(s => s.ws?.readyState === WebSocket.OPEN).length;
      return {
        code:r.code, quick:r.quick, mode:r.config.mode, map:arenas[r.config.map].name,
        status:r.finished?'已结束':r.game?(online?'对战中':'暂停'):r.deadline?'倒计时':'等待中',
        seconds:Math.floor(r.game?.time ?? 0), online, away:r.members.size-online,
        capacity:r.config.seats.length,
      };
    });
    return {rooms:roomsView, presence:presence.size};
  }
  function stop() {
    clearInterval(loop);
    for (const ws of hub.clients) ws.terminate();
    hub.close();
  }
  return { overview, stop };
}
