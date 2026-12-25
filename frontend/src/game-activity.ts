import type { GameActivity, ActivityChange } from '../../shared/game-activity';
import type { Mode } from '../../shared/protocol';

export function playing(
  mode: Mode,
  power: number,
  room: { direct?: object; quick: boolean; privateRoom?: boolean; spectator?: boolean; config?: { casual?: boolean } } | null,
): GameActivity {
  const kind = !room ? 'practice' : room.direct ? 'rtc' : !room.quick ? room.privateRoom ? 'private' : 'custom' :
    room.config?.casual ? 'casual' : 'competitive';
  if (room?.spectator) return { kind, mode, spectator: true };
  return mode === 'spy' ? { kind, mode } : { kind, mode, power };
}

// Keep the latest change until acknowledged. An overlapping, older heartbeat
// must not clear a newer change or put an earlier game back on the server.
export function activityTracker(notify: () => void) {
  let current: ActivityChange = { revision: 0, game: null };
  let pending: ActivityChange | undefined;
  return {
    update(game: GameActivity | null) {
      if (!game && !current.game) return;
      pending = current = { game, revision: current.revision + 1 };
      notify();
    },
    newSession() {
      pending = current.game ? current : undefined;
      if (pending) notify();
    },
    pending: () => pending,
    acknowledge(change: ActivityChange | undefined) {
      if (change === pending) pending = undefined;
    },
  };
}
