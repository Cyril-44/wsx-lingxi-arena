import type { Database } from './db';
import { auditLifetime, type AuditEvent, type edgeLocation } from '../profile/ip-audit';
import { fail, json } from '../profile/auth';

type AuditRow = ReturnType<typeof edgeLocation> & { id: number; created: number; event: AuditEvent };
export type AuditPage = {
  name: string;
  created: number;
  login: number | null;
  entries: AuditRow[];
  more: boolean;
};

export async function accountDetails(db: Database, player: number, before?: string) {
  if (!Number.isSafeInteger(player) ||
      (before !== undefined && (!/^[1-9]\d*$/.test(before) || !Number.isSafeInteger(+before))))
    return fail('无效的账号或记录编号');
  const target = await db.one<Pick<AuditPage, 'name' | 'created' | 'login'>>(
    'SELECT name,created,last_login AS login FROM players WHERE id=?', player,
  );
  if (!target) return fail('找不到账号', 404);
  const entries = await db.many<AuditRow>(
    `SELECT id,created,event,ip,country,region,city FROM ip_audit
      WHERE player=? AND id<? AND created>=? ORDER BY id DESC LIMIT 31`,
    player, before ? +before : Number.MAX_SAFE_INTEGER, Date.now() - auditLifetime,
  );
  return json({ ...target, entries: entries.slice(0, 30), more: entries.length > 30 } satisfies AuditPage);
}
