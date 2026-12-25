import type { Mode } from './protocol';

// Only describe this player. Never attach room identifiers, teams or a watched seat.
export type GameActivity = {
  kind: 'practice' | 'competitive' | 'casual' | 'custom' | 'private' | 'rtc';
  mode: Mode;
  power?: number;
  spectator?: true;
};
export type ActivityChange = { revision: number; game: GameActivity | null };
