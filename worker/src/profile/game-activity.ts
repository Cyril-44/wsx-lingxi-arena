import type { ActivityChange, GameActivity } from '../../../shared/game-activity';
import { isMode, modeNames } from '../../../shared/modes';
import { POWERS } from '../../../shared/powers';

const labels: Record<GameActivity['kind'], string> = {
  practice: '练习', competitive: '竞技', casual: '休闲', custom: '公开自建', private: '私房', rtc: 'RTC',
};

// A malformed optional report cannot invalidate or renew a login by itself.
// Never save a client label, role, room code or arbitrary JSON.
export function readActivity(change?: ActivityChange) {
  if (!change || !Number.isSafeInteger(change.revision) || change.revision < 1) return;
  const { game, revision } = change;
  if (game === null) return { revision, activity: null, power: null };
  if (!game || typeof game.kind !== 'string' || !Object.hasOwn(labels, game.kind) || !isMode(game.mode)) return;
  const { kind, mode, spectator, power } = game;
  if (spectator !== undefined && spectator !== true) return;
  const activity = labels[kind] + ' · ' + modeNames[mode];
  if (spectator) return { revision, activity: activity + ' · 旁观', power: null };
  if (mode === 'spy') return { revision, activity, power: null };
  if (typeof power !== 'number' || !Number.isInteger(power) || !POWERS[power]) return;
  return { revision, activity, power };
}
