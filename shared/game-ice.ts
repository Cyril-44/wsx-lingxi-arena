export const gameStun = ['stun:stun.miwifi.com:3478', 'stun:stun.chat.bilibili.com:3478'];

// Trickle ICE only. Never pass inline candidate lists, mDNS names or arbitrary
// ICE server URLs supplied by the remote endpoint to the native transport.
export function gameSDP(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 3500 || /[^\x20-\x7e\r\n]/.test(raw)) throw Error();
  const lines = raw.split(/\r?\n/).filter(Boolean);
  const media = lines.filter((l) => l.startsWith('m='));
  if (
    media.length !== 1 ||
    !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0]) ||
    !lines.includes('a=mid:0') ||
    lines.some((l) => l.includes('\r') || !/^[a-z]=/.test(l))
  )
    throw Error();
  return (
    lines
      .filter((l) => !/candidate/i.test(l))
      .map((l) =>
        l.startsWith('c=') || l.startsWith('o=') ? l.replace(/IN IP[46] .+$/, 'IN IP4 0.0.0.0') : l,
      )
      .join('\r\n') + '\r\n'
  );
}

function validIP(ip: string, lan: boolean) {
  if (ip.includes(':')) {
    // Only globally routable unicast, never a mapped IPv4 or scoped address.
    if (!/^[23][\da-f]{3}:[\da-f:]+$/i.test(ip) || /^(2002:|2001:(?:0:|db8:|:))/i.test(ip)) return false;
    const groups = ip.split('::');
    const fields = groups.flatMap((g) => (g ? g.split(':') : []));
    return (
      fields.every((f) => f.length > 0 && f.length <= 4) &&
      (groups.length === 1 ? fields.length === 8 : groups.length === 2 && fields.length < 8)
    );
  }
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^(0|[1-9]\d{0,2})$/.test(p) || +p > 255)) return false;
  const [a, b] = parts.map(Number);
  if (!a || a === 127 || a >= 224 || (a === 169 && b === 254)) return false;
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return lan;
  return !(a === 100 && b >= 64 && b <= 127);
}

export function gameCandidate(raw: unknown, lan = false) {
  if (typeof raw !== 'string' || raw.length > 512 || /[\r\n]/.test(raw)) return;
  const match =
    /^(?:a=)?candidate:([a-z0-9+/]{1,32}) 1 udp (\d{1,10}) ([a-f0-9.:]+) (\d{1,5}) typ (host|srflx)(?: |$)/i.exec(
      raw,
    );
  if (!match) return;
  const [, id, priority, ip, port, type] = match;
  if (+priority > 0xffffffff || +port < 1024 || +port > 65535 || !validIP(ip, lan)) return;
  return 'candidate:' + id + ' 1 udp ' + priority + ' ' + ip + ' ' + port + ' typ ' + type;
}
