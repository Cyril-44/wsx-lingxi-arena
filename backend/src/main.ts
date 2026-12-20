import { loadAdminToken } from './admin';
import { createServer } from './server';
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
const file = process.env.DATABASE_PATH || 'data/arena.sqlite';
if (file === ':memory:' || file.startsWith('file:')) throw Error('DATABASE_PATH 必须是持久化数据库文件路径');
const app = createServer({
  file,
  adminToken: loadAdminToken(),
  origins: (process.env.FRONTEND_ORIGINS || 'https://tpbl543.github.io,http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim()),
  adminId: process.env.ADMIN_PLAYER_ID,
  adminName: process.env.ADMIN_PLAYER_NAME,
});
console.log(await app.listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 8080) }));
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => app.close());
