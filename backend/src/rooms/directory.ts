import type { Room } from './host';
import type { RoomLink } from '../../../shared/lockstep/delivery.ts';
import { capacity, type Notice, type PublicRoom } from '../../../shared/protocol.ts';

export function roomDirectory(rooms: ReadonlyMap<string, Room>) {
  // Expose only joinable rooms. Seats, tickets, account IDs and private rooms never enter this feed.
  const browsers = new Set<RoomLink>();
  let revision = 0,
    previous = new Map<string, string>();
  function directory() {
    const entries: PublicRoom[] = [];
    for (const r of rooms.values()) {
      if ((!r.quick && !r.listed) || r.handoff || !r.members.size) continue;
      const players = [...r.members.values()].filter((s) => s.ws?.readyState === 1).length;
      if (
        r.finished ||
        !players ||
        (!r.started && (players !== r.members.size || players >= capacity(r.config)))
      )
        continue;
      const { mode, size, level, map } = r.config;
      entries.push({
        code: r.code,
        mode,
        size,
        level,
        map,
        players,
        playing: r.started,
        kind: !r.quick ? 'custom' : r.config.casual ? 'casual' : 'competitive',
        rtc: r.allowsRTC,
      });
    }
    return entries;
  }
  function publish() {
    const entries = directory();
    const current = new Map(entries.map((r) => [r.code, JSON.stringify(r)]));
    const removed = [...previous.keys()].filter((code) => !current.has(code));
    const changed = entries.filter((r) => previous.get(r.code) !== current.get(r.code));
    if (removed.length || changed.length) {
      previous = current;
      const message: Notice = { type: 'directoryDelta', version: ++revision, rooms: changed, removed };
      const delta = JSON.stringify(message);
      for (const ws of browsers) {
        if (ws.bufferedAmount > 65536) ws.terminate();
        else if (ws.readyState === 1) ws.send(delta);
      }
    }
    return entries;
  }
  const publishRooms = setInterval(() => {
    if (browsers.size) publish();
  }, 1500);
  return {
    subscribe(ws: RoomLink) {
      const entries = publish();
      browsers.add(ws);
      ws.send(JSON.stringify({ type: 'directory', version: revision, rooms: entries }));
    },
    has: (ws: RoomLink) => browsers.has(ws),
    remove: (ws: RoomLink) => browsers.delete(ws),
    stop: () => clearInterval(publishRooms),
  };
}
