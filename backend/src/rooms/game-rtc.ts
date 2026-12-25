import type { DataChannel, PeerConnection } from 'node-datachannel';
import { GameRoute, signal, type GamePacket } from '../../../shared/game-route';
import { gameCandidate, gameSDP, gameStun } from '../../../shared/game-ice';

export interface ServerRTC {
  stun: string[];
  allowLan?: boolean;
  ports?: { portRangeBegin: number; portRangeEnd: number };
}

export function serverRTCConfig(env: NodeJS.ProcessEnv): ServerRTC | false {
  if (env.GAME_RTC === '0') return false;
  const stun = env.GAME_RTC_STUN?.trim().split(/\s+/).filter(Boolean) ?? gameStun;
  const config: ServerRTC = { stun, allowLan: env.GAME_RTC_LAN === '1' };
  const ports = env.GAME_RTC_PORTS?.match(/^(\d+)-(\d+)$/);
  if (ports && +ports[1] >= 1024 && +ports[1] <= +ports[2] && +ports[2] <= 65535)
    config.ports = { portRangeBegin: +ports[1], portRangeEnd: +ports[2] };
  if (
    (env.GAME_RTC_PORTS && !config.ports) ||
    stun.some((url) => !/^stun:[a-z0-9.-]+(?::\d{1,5})?$/i.test(url))
  ) {
    console.warn('游戏服 RTC 端口或 STUN 配置有误，继续使用 WebSocket。');
    return false;
  }
  return config;
}

type Hooks = {
  ws(data: GamePacket): void;
  direct(data: GamePacket, up: boolean): void;
  deliver(data: GamePacket): void;
  disconnect(): void;
};
let warned = false;

// Created only after redemption of a one-time pass. Each native peer has
// exactly one ordered reliable channel and is owned by the original socket.
export function gameRTC(options: ServerRTC, hooks: Hooks) {
  let peer: PeerConnection | undefined, channel: DataChannel | undefined;
  let answered = false,
    candidates = 0,
    offered = false;
  let localCount = 0;
  const local: string[] = [];
  const buffered = () => channel?.bufferedAmount() ?? 0;
  const route = new GameRoute(false, {
    ...hooks,
    buffered,
    rtc(data) {
      if (!channel?.isOpen()) throw Error();
      if (typeof data === 'string') channel.sendMessage(data);
      else channel.sendMessageBinary(data);
      hooks.direct(data, false);
    },
    negotiate([type, value]) {
      if (!peer || !offered) return route.fallback();
      if (type === 'answer' && !answered) {
        peer.setRemoteDescription(gameSDP(value), 'answer');
        answered = true;
      } else if (type === 'ice' && answered && ++candidates <= 24) {
        const candidate = gameCandidate(value, options.allowLan);
        if (candidate) peer.addRemoteCandidate(candidate, '0');
      } else route.fallback();
    },
    stop() {
      clearInterval(timer);
      const p = peer,
        dc = channel;
      peer = channel = undefined;
      dc?.close();
      p?.close();
    },
  });
  const timer = setInterval(() => route.tick(), 200);
  const fail = () => route.fallback();
  void import('node-datachannel')
    .then(({ PeerConnection }) => {
      if (route.closed) return;
      peer = new PeerConnection('game', {
        iceServers: options.stun,
        ...options.ports,
        enableIceTcp: false,
        maxMessageSize: 65536,
      });
      peer.onStateChange((state) => {
        if (['failed', 'closed', 'disconnected'].includes(state)) fail();
      });
      peer.onDataChannel((extra) => {
        extra.close();
        fail();
      });
      peer.onLocalDescription((sdp, type) => {
        if (route.closed) return;
        if (type !== 'offer' || offered) return fail();
        try {
          hooks.ws(signal('offer', gameSDP(sdp), options.stun.length > 0, !!options.allowLan));
          offered = true;
          for (const candidate of local.splice(0)) hooks.ws(signal('ice', candidate));
        } catch {
          fail();
        }
      });
      peer.onLocalCandidate((raw) => {
        const candidate = gameCandidate(raw, options.allowLan);
        if (route.closed || !candidate || ++localCount > 24) return;
        if (offered) hooks.ws(signal('ice', candidate));
        else local.push(candidate);
      });
      channel = peer.createDataChannel('arena');
      channel.onClosed(fail);
      channel.onError(fail);
      channel.onMessage((raw) => {
        if (route.closed) return;
        const data = raw instanceof ArrayBuffer ? Buffer.from(raw) : raw;
        hooks.direct(data, true);
        if (Buffer.byteLength(data) > 4096) return hooks.disconnect();
        route.receive(data, true);
      });
    })
    .catch(() => {
      if (!warned)
        console.warn('游戏服 RTC 不可用，请检查 node-datachannel 和 STUN 配置。继续使用 WebSocket。');
      warned = true;
      fail();
    });
  return route;
}
