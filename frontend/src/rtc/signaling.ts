import { deflateSync, inflateSync } from 'fflate';
import { pref } from '../preferences';

export type Signal = { id: string; type: 'offer' | 'answer'; sdp: string };
export let useStun = pref('stun', '1') === '1';
export function setStun(enabled: boolean) {
  useStun = enabled;
}
export function createPeer() {
  const iceServers = useStun
    ? [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]
    : [];
  return new RTCPeerConnection({ iceServers });
}

export async function describe(peer: RTCPeerConnection, id: string) {
  await peer.setLocalDescription();
  // Non-trickle ICE. Never block a LAN invitation on an unreachable public STUN service.
  if (peer.iceGatheringState !== 'complete')
    await new Promise<void>((done) => {
      const finish = () => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', check);
        done();
      };
      const check = () => {
        if (peer.iceGatheringState === 'complete') finish();
      };
      const timer = setTimeout(finish, 4000);
      peer.addEventListener('icegatheringstatechange', check);
      check();
    });
  const local = peer.localDescription;
  if (!local?.sdp.includes('a=candidate:')) throw Error('未找到可用连接，请检查网络并重新生成。');
  const data = deflateSync(new TextEncoder().encode(JSON.stringify({ id, type: local.type, sdp: local.sdp })));
  const code = btoa(String.fromCharCode(...data))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const prefix =
    location.protocol.startsWith('http') && local.type === 'offer' ? location.origin + location.pathname : '';
  return prefix + '#rtc=' + code;
}

export function parseSignal(raw: string, type: Signal['type']): Signal {
  try {
    const token = raw.trim().split('#rtc=').at(-1)!;
    if (!/^[a-zA-Z0-9_-]{1,24000}$/.test(token)) throw Error();
    const data = Uint8Array.from(atob(token.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const bytes = inflateSync(data, { out: new Uint8Array(65536) });
    if (bytes.length >= 65536) throw Error();
    const s: Signal = JSON.parse(new TextDecoder().decode(bytes));
    if (
      s.type !== type ||
      typeof s.id !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(s.id) ||
      typeof s.sdp !== 'string' ||
      !s.sdp.includes('m=application') ||
      /^m=(video|audio)/m.test(s.sdp)
    )
      throw Error();
    return s;
  } catch {
    throw Error(type === 'offer' ? '请粘贴完整的直连邀请。' : '请粘贴好友返回的完整回执。');
  }
}
