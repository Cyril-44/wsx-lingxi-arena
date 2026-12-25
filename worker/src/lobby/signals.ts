import type { D1Database } from '@cloudflare/workers-types';
import type { Command, Notice } from '../../../shared/protocol';
import type { Draft, Member } from './draft';

type Send = (member: Member, notice: Notice) => void;

// Each direction gets one signal per host/guest pair. Keep only routing
// metadata across hibernation. SDP, ICE addresses and payloads are transient.
export async function signal(
  r: Draft,
  sender: Member,
  m: Extract<Command, { type: 'rtc' }>,
  db: D1Database,
  send: Send,
) {
  const n = r.negotiating;
  if (!n || m.id !== n.id) return;
  if (Date.now() >= n.expires || m.step === 'fail') return 'cancel';
  if (m.step === 'signal') {
    const target = r.members.find((peer) => peer.slot === m.to);
    const key = sender.slot + '-' + m.to;
    if (
      !target ||
      !sender.slot === !target.slot ||
      n.forwarded.includes(key) ||
      typeof m.data !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,3600}$/.test(m.data)
    )
      return 'cancel';
    n.forwarded.push(key);
    send(target, { type: 'signal', id: n.id, from: sender.slot, data: m.data });
    return 'save';
  }
  if (m.step !== 'ready' || n.ready.includes(sender.slot)) return;
  n.ready.push(sender.slot);
  if (n.ready.length < r.members.length) return 'save';
  if (n.forwarded.length !== (r.members.length - 1) * 2) return 'cancel';
  const now = Date.now();
  try {
    await db.batch([
      db.prepare('DELETE FROM direct_seats WHERE started<?').bind(now - 30 * 86400000),
      ...r.members.map(({ player, slot }) =>
        db
          .prepare('INSERT INTO direct_seats VALUES(?,?,?,?,?,?,?,NULL)')
          .bind('auto:' + n.id, player.id, slot, r.config.mode, r.config.map, r.config.seats[slot]!.p!, now),
      ),
    ]);
  } catch {
    return 'cancel';
  }
  // Guests buffer early RTC data while waiting for commit.
  for (const member of [...r.members].sort((a, b) => b.slot - a.slot))
    send(member, { type: 'commitRTC', id: n.id });
  return 'commit';
}
