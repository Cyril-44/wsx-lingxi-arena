import type { D1Database } from '@cloudflare/workers-types';

export function query(db: D1Database, sql: string, ...args: (string | number | null)[]) {
  const statement = db.prepare(sql);
  return args.length ? statement.bind(...args) : statement;
}

export async function many<T>(db: D1Database, sql: string, ...args: (string | number | null)[]) {
  return (await query(db, sql, ...args).all<T>()).results;
}
