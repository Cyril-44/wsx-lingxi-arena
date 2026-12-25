import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import test from 'node:test';
import { gameRTC, serverRTCConfig } from '../src/rooms/game-rtc';
import { gameStun } from '../../shared/game-ice';
import { controlPacket, signal, type GamePacket } from '../../shared/game-route';
import { until } from './control-fixture';

test('home service attempts RTC by default without advertising LAN addresses', () => {
  assert.deepEqual(serverRTCConfig({}), { stun: gameStun, allowLan: false });
  assert.equal(serverRTCConfig({ GAME_RTC: '0' }), false);
  assert.deepEqual(serverRTCConfig({ GAME_RTC_STUN: '', GAME_RTC_PORTS: '49152-49999' }), {
    stun: [],
    allowLan: false,
    ports: { portRangeBegin: 49152, portRangeEnd: 49999 },
  });
});

test('native game peer advertises the mapped UDP endpoint and falls back on a rejected answer', async (t) => {
  try {
    await import('node-datachannel');
  } catch {
    return t.skip('No native build for this platform');
  }

  // Local STUN fixture. No public services, route changes or home IP needed.
  const stun = createSocket('udp4');
  stun.bind(0, '127.0.0.1');
  await once(stun, 'listening');
  t.after(() => stun.close());
  stun.on('message', (request, rinfo) => {
    const response = Buffer.alloc(32);
    response.writeUInt16BE(0x0101);
    response.writeUInt16BE(12, 2);
    request.copy(response, 4, 4, 20);
    response.writeUInt16BE(0x0020, 20);
    response.writeUInt16BE(8, 22);
    response[25] = 1;
    response.writeUInt16BE(26479 ^ 0x2112, 26);
    response.writeUInt32BE((0xcb007133 ^ 0x2112a442) >>> 0, 28);
    stun.send(response, rinfo.port, rinfo.address);
  });
  const wire: GamePacket[] = [];
  const route = gameRTC(
    { stun: ['stun:127.0.0.1:' + stun.address().port] },
    {
      ws: (value) => wire.push(value),
      direct: () => assert.fail(),
      deliver: () => assert.fail(),
      disconnect: () => assert.fail(),
    },
  );
  t.after(() => route.dispose());
  route.send('begin');
  await until(() => wire.some((msg) => controlPacket(msg) && msg.includes('203.0.113.51 26479 typ srflx')));
  assert.equal(wire[0], 'begin');
  const controls = wire.filter(controlPacket).map((s) => JSON.parse(s.slice(1)));
  assert.equal(controls[0][0], 'offer');
  assert.doesNotMatch(controls[0][1], /candidate:|raddr/i);
  assert.ok(
    controls.some(([type, value]) => type === 'ice' && value.endsWith('203.0.113.51 26479 typ srflx')),
  );
  assert.ok(controls.every(([type, value]) => type !== 'ice' || !/raddr/.test(value)));
  route.receive(signal('answer', 'invalid'), false);
  route.send('next');
  assert.deepEqual(wire.slice(-2), [signal('end', 0), 'next']);
});
