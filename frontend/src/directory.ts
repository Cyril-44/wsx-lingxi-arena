import { reactive, watch } from 'vue';
import { capacity, type PublicRoom } from '../../shared/protocol';
import { isMode, validSize } from '../../shared/modes';
import { LEVELS } from '../../shared/powers';
import { supportsMap } from '../../shared/maps';
import { endpoints, configReady } from './config';

export const directory = reactive({
  status: 'checking' as 'checking' | 'online' | 'offline',
  rooms: [] as PublicRoom[],
  browsing: false,
  inspecting: false,
  revision: 0,
  get online(): boolean {
    return this.status === 'online';
  },
  get label(): string {
    return this.online ? '服务器在线' : this.status === 'checking' ? '正在检测…' : '服务器不可用';
  },
});
function valid(r: PublicRoom) {
  return (
    r &&
    isMode(r.mode) &&
    /^[A-Z2-9]{8}$/.test(r.code) &&
    Number.isInteger(r.level) &&
    !!LEVELS[r.level] &&
    supportsMap(r.mode, r.map) &&
    validSize(r.mode, r.size) &&
    typeof r.quick === 'boolean' &&
    (r.casual === undefined || typeof r.casual === 'boolean') &&
    Number.isInteger(r.minimum) &&
    r.minimum >= 2 &&
    r.minimum <= capacity(r) &&
    Number.isInteger(r.players) &&
    r.players > 0 &&
    r.players < capacity(r)
  );
}
export function checkServer() {
  directory.revision++;
}

// Probe the same WebSocket route used for play. Never require a probe to start local or direct play.
watch(
  () => [directory.browsing || directory.inspecting, directory.revision] as const,
  ([active], _, cleanup) => {
    if (!active) return;
    let socket: WebSocket | undefined,
      timer: number | undefined,
      stopped = false;
    cleanup(() => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    });
    function offline() {
      if (stopped) return;
      directory.status = 'offline';
      directory.rooms = [];
      clearTimeout(timer);
      if (socket) {
        socket.onclose = socket.onmessage = socket.onopen = null;
        socket.close();
      }
      if (endpoints.rooms) timer = window.setTimeout(connect, 6000);
    }
    function connect() {
      if (stopped) return;
      if (!endpoints.rooms) return offline();
      try {
        const ws = (socket = new WebSocket(endpoints.rooms));
        timer = window.setTimeout(offline, 4500);
        ws.onopen = () => ws.send(JSON.stringify({ type: 'directory' }));
        ws.onclose = offline;
        ws.onmessage = ({ data }) => {
          try {
            const message = JSON.parse(data);
            if (
              message.type === 'directory' &&
              Array.isArray(message.rooms) &&
              message.rooms.length <= 200 &&
              message.rooms.every(valid)
            ) {
              directory.rooms = message.rooms;
              directory.status = 'online';
            } else if (message.type !== 'pong' || !directory.online) return offline();
            clearTimeout(timer);
            timer = window.setTimeout(() => {
              if (ws.readyState !== WebSocket.OPEN) return offline();
              ws.send(JSON.stringify({ type: 'ping', stamp: performance.now() }));
              timer = window.setTimeout(offline, 4500);
            }, 6000);
          } catch {
            offline();
          }
        };
      } catch {
        offline();
      }
    }
    directory.status = 'checking';
    void configReady.then(connect);
  },
);
