import type { Mode } from './protocol.ts';

export function validName(value: unknown): value is string {
  return typeof value === 'string' && /^[一-鿿a-zA-Z0-9]{2,12}$/.test(value);
}

export function validKey(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

export type Suggestion = { category: string; title: string; content: string; mode: Mode; arena: number };
export type InboxItem = Suggestion & { id: number; name: string; created: number; status: string };

type Stat = 'kills' | 'deaths' | 'assists' | 'damage' | 'online' | 'won' | 'mvp';
export type Score = Record<Stat, number> & {
  mode: Mode;
  uuid: string;
  arena: number;
  power: number;
  rank: number;
  played: number;
  silver?: number;
  siege?: number;
  towers?: number;
};
export type Action = {
  name: string;
  key: string;
  action: string;
  login?: boolean;
  token?: string;
  leave?: boolean;
  card?: import('./cards.ts').Card;
  cursor?: number;
  id?: number;
  disabled?: number;
  issue?: boolean;
  nextKey?: string;
  code?: string;
  suggestion?: Suggestion;
  direct?: import('./direct-score').DirectScore;
  progress?: import('./training').Checkpoint[];
};

export type PerformanceRow = Pick<Score,'mode'|'power'|'kills'|'deaths'|'assists'|'damage'> & {games:number;wins:number};
export type HistoryPage = {
  breakdown?:PerformanceRow[];
  playerId?: number;
  session?: string;
  name: string;
  manager: boolean;
  games: number;
  wins: number;
  mvp: number;
  silver: number;
  history: (Omit<Score, 'uuid'> & { id: number; verified: number; direct?: number; agreement?: number | null })[];
  more: boolean;
  recovery?: string;
};
export type AdminReply =
  | { players: { id: number; name: string; manager?: boolean; disabled: number }[] }
  | { code: string; until: number }
  | { ok: true };
