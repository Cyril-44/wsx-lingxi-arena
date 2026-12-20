import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDatabase(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000');
  const dir = new URL('../migrations/', import.meta.url);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
  for (const name of files) {
    if (db.prepare('SELECT 1 FROM migrations WHERE name=?').get(name)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(readFileSync(new URL(name, dir), 'utf8'));
      db.prepare('INSERT INTO migrations VALUES (?)').run(name);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      db.close();
      throw e;
    }
  }
  return {
    raw: db,
    one<T>(sql: string, ...args: SQLInputValue[]) {
      return db.prepare(sql).get(...args) as T | undefined;
    },
    many<T>(sql: string, ...args: SQLInputValue[]) {
      return db.prepare(sql).all(...args) as T[];
    },
    run(sql: string, ...args: SQLInputValue[]) {
      return db.prepare(sql).run(...args);
    },
  };
}
export type Database = ReturnType<typeof openDatabase>;
