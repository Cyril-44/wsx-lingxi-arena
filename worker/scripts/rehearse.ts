// Local migration rehearsal. Only a consistent offline backup is accepted.
// Local D1 starts empty. Never attach this utility to a live or remote binding.
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, openSync, closeSync, writeSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const tables = [
  'players',
  'character_cards',
  'suggestions',
  'origin_policy',
  'violations',
  'training_progress',
  'daily_activity',
  'hourly_online',
  'network_budget',
  'network_hour',
  'direct_seats',
  'friends',
  'seasons',
  'duels',
  'journeys',
  'purchases',
  'costumes',
  'wallet_grants',
  'game_history',
  'game_members',
  'mode_sessions',
  'matches',
];
function literal(v: SQLOutputValue) {
  if (v === null) return 'NULL';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  // Hex text keeps newlines, semicolons and quotes out of the CLI statement splitter.
  if (typeof v === 'string') return "CAST(X'" + Buffer.from(v).toString('hex') + "' AS TEXT)";
  throw Error('无法导出的字段类型');
}
export function rehearse(backup: string) {
  const source = new DatabaseSync(resolve(backup), { readOnly: true });
  const dir = mkdtempSync(join(tmpdir(), 'arena-rehearse-'));
  const sql = join(dir, 'data.sql');
  function wrangler(...args: string[]) {
    // Wrangler diagnostics may include SQL. Never print raw backup data or the CLI error object.
    try {
      return execFileSync(
        process.execPath,
        [
          join(cwd, '../node_modules/wrangler/bin/wrangler.js'),
          'd1',
          ...args,
          '--local',
          '--persist-to',
          dir,
        ],
        {
          cwd,
          stdio: 'pipe',
          maxBuffer: 8 * 1024 * 1024,
          encoding: 'utf8',
          env: {
            ...process.env,
            WRANGLER_SEND_METRICS: 'false',
            WRANGLER_LOG_PATH: join(dir, 'wrangler.log'),
            WRANGLER_HIDE_BANNER: 'true',
          },
        },
      );
    } catch {
      throw Error('Wrangler 本地演练失败，阶段 ' + args[0] + '。请检查备份结构与本地依赖。');
    }
  }
  try {
    source.exec('BEGIN');
    const applied = source.prepare('SELECT 1 FROM migrations WHERE name=?');
    for (const name of readdirSync(join(cwd, 'migrations')))
      if (name < '0017' && name.endsWith('.sql') && !applied.get(name))
        throw Error('请先在备份副本完成 SQLite 迁移 ' + name);
    if (source.prepare('PRAGMA foreign_key_check').get()) throw Error('备份存在无效外键');
    const counts: Record<string, number> = {};
    const fd = openSync(sql, 'wx', 0o600);
    try {
      writeSync(fd, 'DELETE FROM daily_activity;\nDELETE FROM network_budget;\n');
      for (const table of tables) {
        counts[table] = 0;
        for (const row of source.prepare('SELECT * FROM ' + table).iterate()) {
          const image = table === 'character_cards' ? String(row.image) : '';
          if (image) row.image = '';
          if (table === 'players') {
            row.reset_hash = null;
            row.reset_until = null;
          }
          const statement =
            'INSERT INTO ' +
            table +
            '(' +
            Object.keys(row).join(',') +
            ') VALUES(' +
            Object.values(row).map(literal).join(',') +
            ');\n';
          if (statement.length > 99000) throw Error('单行过长 ' + table);
          writeSync(fd, statement);
          for (let i = 0; i < image.length; i += 40000)
            writeSync(
              fd,
              'UPDATE character_cards SET image=image||' +
                literal(image.slice(i, i + 40000)) +
                ' WHERE p=' +
                literal(row.p) +
                ';\n',
            );
          counts[table]++;
        }
      }
    } finally {
      closeSync(fd);
    }
    wrangler('migrations', 'apply', 'DB');
    wrangler('execute', 'DB', '--file', sql);
    const query =
      'SELECT ' +
      tables.map((t) => '(SELECT count(*) FROM ' + t + ') AS ' + t).join(',') +
      ', (SELECT count(*) FROM pragma_foreign_key_check) AS invalid';
    const actual = JSON.parse(wrangler('execute', 'DB', '--json', '--command', query))[0].results[0];
    for (const table of tables) if (actual[table] !== counts[table]) throw Error('行数不一致 ' + table);
    if (actual.invalid !== 0) throw Error('迁移后外键异常');
    return counts;
  } finally {
    source.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('需要离线备份路径');
  console.table(rehearse(process.argv[2]));
}
