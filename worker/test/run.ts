import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createGameServer } from '../../backend/src/game/server';
import { testProfile } from './profile';
import { testLobby } from './lobby';
import { testModes } from './modes';
import { testBrowser, testAssisted } from './browser';
import { testAdmin } from './admin';
import { testBackup } from './backup';

async function listen(server: Server, port = 0) {
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as import('node:net').AddressInfo).port;
}
async function freePort() {
  const server = createServer();
  const port = await listen(server);
  server.close();
  return port;
}
async function ready(url: string) {
  for (let n = 0; n < 100; n++) {
    if (
      await fetch(url + '/healthz')
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await wait(150);
  }
  throw Error('Startup failed: ' + url);
}

const dir = mkdtempSync(join(tmpdir(), 'lingxi-wrangler-'));
const cwd = fileURLToPath(new URL('../', import.meta.url));
const cli = join(cwd, '../node_modules/wrangler/bin/wrangler.js');
const options = {
  cwd,
  env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
};
const web = createServer((req, res) => {
  res.setHeader('content-type', req.url === '/config.json' ? 'application/json' : 'text/html; charset=utf-8');
  res.end(
    req.url === '/config.json'
      ? JSON.stringify({ backend: endpoint })
      : readFileSync(new URL('../../gh-pages/index.html', import.meta.url)),
  );
});
const origin = 'http://127.0.0.1:' + (await listen(web));
const port = await freePort(),
  home = await freePort();
const endpoint = 'http://127.0.0.1:' + port;
const game = 'ws://127.0.0.1:' + home + '/rooms';
const secret = crypto.randomUUID(),
  admin = crypto.randomUUID();
const vars = {
  ADMIN_TOKEN: admin,
  GAME_SECRET: secret,
  ADMIN_ID: '1',
  ADMIN_NAME: '测试管理员',
  GAME_URL: game,
  FRONTEND_ORIGINS: origin,
};
let child: ReturnType<typeof spawn> | undefined;
let server: Server | undefined;
try {
  testBackup(join(dir, 'backup.sqlite'));
  console.log('SQLite backup to isolated Wrangler D1 OK');
  execFileSync(
    process.execPath,
    [cli, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir],
    options,
  );
  child = spawn(
    process.execPath,
    [
      cli,
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--persist-to',
      dir,
      '--log-level',
      'error',
      ...Object.entries(vars).flatMap(([k, v]) => ['--var', k + ':' + v]),
    ],
    { ...options, stdio: 'inherit' },
  );
  await ready(endpoint);
  await testProfile(endpoint, origin);
  console.log('Wrangler account, session, career, cards, training and direct results OK');
  await testLobby(endpoint, origin);
  await testAssisted(origin);
  console.log('Wrangler lobby and RTC signaling without home OK');
  await testAdmin(endpoint, admin, secret);
  console.log('Wrangler admin, grants and idempotent settlement OK');
  server = createGameServer({ url: endpoint, secret, outbox: join(dir, 'outbox.sqlite') });
  await listen(server, home);
  await ready('http://127.0.0.1:' + home);
  await testModes(endpoint, origin, game, admin);
  console.log('Seven simultaneous lobby launches, game batches and interrupted archives OK');
  await testBrowser(origin, endpoint, admin, game, secret);
  console.log('Browser lobby, direct game socket, ticket replay rejection and resume OK');
} finally {
  server?.close();
  web.close();
  if (child && child.exitCode === null) {
    child.kill();
    await once(child, 'exit');
  }
  rmSync(dir, { recursive: true, force: true });
}
