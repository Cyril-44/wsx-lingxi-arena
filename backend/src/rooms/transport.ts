import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import type { RoomLink, RoomMetrics } from '../../../shared/lockstep/delivery.ts';
import { batchID } from '../../../shared/lockstep/batch.ts';
import { isProbe } from '../../../shared/protocol.ts';
import { routes } from '../../../shared/routes.ts';

export type TrafficSource = { config: { mode: string } };
export interface NetworkObserver extends RoomMetrics {
  packet(kind: string, bytes: number, up: boolean, source?: TrafficSource): void;
  pong(ms: number): void;
}
interface Connection {
  source(): TrafficSource | undefined;
  message(data: string | Buffer): void;
  closed(): void;
}

function classify(data: Uint8Array | string, up: boolean) {
  if (typeof data !== 'string')
    return isProbe(data) ? 'WS 心跳' : up ? 'WS 输入' : data[0] === batchID ? 'WS 广播' : 'WS 启动与恢复';
  const type = /"type"\s*:\s*"([a-zA-Z]+)"/.exec(data.slice(0, 100))?.[1];
  switch (type) {
    case 'directory':
    case 'directoryDelta':
      return 'WS 房间列表';
    case 'ping':
    case 'pong':
      return 'WS 心跳';
    case 'resume':
    case 'resync':
      return 'WS 启动与恢复';
    case 'presence':
    case 'count':
      return 'WS 在线';
    default:
      return 'WS 房间控制';
  }
}

// Keep the WebSocket and its lifecycle private. Game code and fan-out always
// use the same RoomLink, so each message is counted exactly once.
export function listenLinks(
  server: Server,
  origins: Set<string>,
  observer: NetworkObserver | undefined,
  attach: (link: RoomLink) => Connection,
) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const upgrade = (
    req: import('node:http').IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
  ) => {
    if (req.url !== routes.rooms || !origins.has(req.headers.origin ?? '') || hub.clients.size >= 360)
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => hub.emit('connection', ws));
  };
  server.on('upgrade', upgrade);
  hub.on('connection', (socket) => {
    const link: RoomLink = {
      get readyState() {
        return socket.readyState;
      },
      get bufferedAmount() {
        return socket.bufferedAmount;
      },
      send(data) {
        socket.send(data);
        observer?.packet(classify(data, false), Buffer.byteLength(data), false, client.source());
        observer?.backlog(socket.bufferedAmount);
      },
      close: (code) => socket.close(code),
      terminate: () => socket.terminate(),
    };
    const client = attach(link);
    // Allow the HTTP admission request to complete before requiring the first message.
    const timer = setTimeout(() => socket.terminate(), 18000);
    let pingAt: number | undefined;
    const heartbeat = setInterval(() => {
      if (pingAt != null) return socket.terminate();
      pingAt = performance.now();
      socket.ping();
    }, 15000);
    socket.on('pong', () => {
      if (pingAt != null) observer?.pong(performance.now() - pingAt);
      pingAt = undefined;
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(timer);
      clearInterval(heartbeat);
      client.closed();
    });
    socket.on('message', (raw, binary) => {
      clearTimeout(timer);
      if (!Buffer.isBuffer(raw)) return socket.close(4000);
      const data = binary ? raw : raw.toString();
      observer?.packet(classify(data, true), raw.length, true, client.source());
      client.message(data);
    });
  });
  return () => {
    server.off('upgrade', upgrade);
    for (const socket of hub.clients) socket.terminate();
    hub.close();
  };
}
