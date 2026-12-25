import type { Database } from './database';
import type { Wallet } from '../../shared/festival';

export type Balance = Pick<Wallet, 'coins' | 'diamonds'>;

export function balance(db: Database, player: number) {
  return db.one<Balance>(`SELECT total(coins) coins, total(diamonds) diamonds FROM (
    SELECT coins, diamonds FROM journeys WHERE player=?
    UNION ALL SELECT coins, diamonds FROM wallet_grants WHERE player=?
    UNION ALL SELECT -coins, -diamonds FROM purchases WHERE player=?
  )`, player, player, player)!;
}
