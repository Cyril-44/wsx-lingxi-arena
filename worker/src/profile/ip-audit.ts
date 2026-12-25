import type { D1Database, IncomingRequestCfProperties } from '@cloudflare/workers-types';
import { query } from './sql';

export const auditLifetime = 30 * 86400000;
export type AuditEvent =
  | 'register' | 'login' | 'change' | 'reset' | 'recovery' | 'admit'
  | 'adminReset' | 'adminRename';

// Only read the edge's client IP. Do not fall back to request bodies or a forwarding chain.
export function edgeLocation(request: Request & { cf?: Partial<IncomingRequestCfProperties> }) {
  const raw = request.headers.get('cf-connecting-ip') ?? '';
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(raw) && raw.split('.').every(octet => +octet <= 255);
  const ipv6 = raw.includes(':') && /^[a-f0-9:.]{2,45}$/i.test(raw) && URL.canParse('http://[' + raw + ']/');
  const ip = ipv4 || ipv6 ? raw : null;
  const cf = ip ? request.cf : undefined;
  const country: string | undefined = cf?.country;
  function area(s: unknown) {
    return typeof s === 'string' && s.trim() && s.length <= 96 && !/\p{C}/u.test(s) ? s.trim() : null;
  }
  return {
    ip,
    country: country && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : null,
    region: area(cf?.region),
    city: area(cf?.city),
  };
}

export async function auditCredential(db: D1Database, request: Request, player: number, event: AuditEvent) {
  const now = Date.now();
  const { ip, country, region, city } = edgeLocation(request);
  try {
    await db.batch([
      query(db, `INSERT INTO ip_audit(player,created,event,ip,country,region,city)
        VALUES(?,?,?,?,?,?,?)`, player, now, event, ip, country, region, city),
      query(db, `DELETE FROM ip_audit WHERE id IN (
        SELECT id FROM ip_audit WHERE created < ? ORDER BY created LIMIT 32
      )`, now - auditLifetime),
    ]);
  } catch {
    // The credential has already been issued. Never lose a one-time code to a failed log write.
    console.warn('账号凭据审计写入失败，请检查 D1 迁移和配额');
  }
}
