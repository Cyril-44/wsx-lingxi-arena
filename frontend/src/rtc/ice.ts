export const stunGroups = {
  cn: ['stun:stun.miwifi.com:3478', 'stun:stun.chat.bilibili.com:3478'],
  global: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'],
};

type Relay = { urls: string; username: string; credential: string; only: boolean };

function addresses(raw: string, kind: 'stun' | 'turn') {
  const urls = [...new Set(raw.trim().split(/\s+/))];
  const valid =
    urls.length <= 3 &&
    urls.every((url) => {
      const match =
        /^(stun|turn|turns):([a-zA-Z0-9.-]+|\[[a-fA-F0-9:.]+\])(?::(\d{1,5}))?(?:\?transport=(tcp|udp))?$/.exec(
          url,
        );
      if (!match || (match[3] && (+match[3] < 1 || +match[3] > 65535))) return false;
      const protocol = match[1],
        transport = match[4];
      if (kind === 'stun') return protocol === 'stun' && !transport;
      return protocol === 'turn' || (protocol === 'turns' && transport !== 'udp');
    });
  if (!valid) throw Error('请检查 ' + kind.toUpperCase() + ' 地址，每行一个，最多三个。');
  return urls;
}

export function iceConfig(stun: string, relay?: Relay): RTCConfiguration {
  const iceServers: RTCIceServer[] = [];
  if (stun && !relay?.only) {
    const urls = stun === 'cn' || stun === 'global' ? stunGroups[stun] : addresses(stun, 'stun');
    iceServers.push({ urls });
  }
  if (relay) {
    const urls = addresses(relay.urls, 'turn');
    if (!relay.username.trim() || !relay.credential) throw Error('请填写 TURN 用户名和密码。');
    iceServers.push({ urls, username: relay.username.trim(), credential: relay.credential });
  }
  return { iceServers, iceTransportPolicy: relay?.only ? 'relay' : 'all' };
}

export const gatherLimit = (config: RTCConfiguration) =>
  config.iceServers?.some((s) => s.credential) ? 8000 : 4000;

// Probe a single URL so a healthy sibling cannot hide a failed endpoint.
// A local offer is enough. No remote peer, signaling or IP display is needed.
export async function probeIce(server: RTCIceServer, signal: AbortSignal) {
  const relay = !!server.credential;
  const config: RTCConfiguration = { iceServers: [server], iceTransportPolicy: relay ? 'relay' : 'all' };
  const start = performance.now();
  let pc: RTCPeerConnection | undefined;
  try {
    if (signal.aborted) return null;
    pc = new RTCPeerConnection(config);
    pc.createDataChannel('check');
    const peer = pc;
    return await new Promise<number | null>((resolve) => {
      const finish = (available = false) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        resolve(available ? Math.round(performance.now() - start) : null);
      };
      const stop = () => finish();
      const timer = setTimeout(stop, gatherLimit(config));
      signal.addEventListener('abort', stop);
      peer.onicecandidate = ({ candidate }) => {
        if (!candidate) finish();
        else if (candidate.type === (relay ? 'relay' : 'srflx')) finish(true);
      };
      peer.setLocalDescription().catch(stop);
    });
  } catch {
    return null;
  } finally {
    pc?.close();
  }
}
