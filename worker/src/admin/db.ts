import type { D1Database } from '@cloudflare/workers-types';

export function reader(db: D1Database) {
  return {
    async one<T>(sql: string, ...args: (string | number)[]) {
      return (await db
        .prepare(sql)
        .bind(...args)
        .first<T>())!;
    },
    async many<T>(sql: string, ...args: (string | number)[]) {
      return (
        await db
          .prepare(sql)
          .bind(...args)
          .all<T>()
      ).results;
    },
  };
}
export type Database = ReturnType<typeof reader>;
