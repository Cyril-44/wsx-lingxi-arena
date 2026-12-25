import { existsSync } from 'node:fs';
import { createGameServer } from './server';
import { serverRTCConfig } from '../rooms/game-rtc';

if (existsSync('.env')) process.loadEnvFile('.env');
const server = createGameServer({
  serverRTC: serverRTCConfig(process.env),
  url: process.env.CONTROL_URL ?? '',
  secret: process.env.GAME_SECRET ?? '',
  outbox: process.env.GAME_OUTBOX || 'data/game-outbox.sqlite',
});
server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1', () => {
  console.log('游戏服务器已启动', server.address());
});
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
