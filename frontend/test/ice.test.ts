import test from 'node:test';
import assert from 'node:assert/strict';
import { iceConfig, gatherLimit } from '../src/rtc/ice';

test('国内 STUN、海外备选、局域网与自定义节点相互独立', () => {
  assert.deepEqual(iceConfig('cn').iceServers, [
    { urls: ['stun:stun.miwifi.com:3478', 'stun:stun.chat.bilibili.com:3478'] },
  ]);
  assert.notDeepEqual(iceConfig('cn'), iceConfig('global'));
  assert.deepEqual(iceConfig('').iceServers, []);
  assert.equal(gatherLimit(iceConfig('cn')), 4000);
  assert.deepEqual(iceConfig('stun:[::1]:3478\nstun:[::1]:3478').iceServers, [{ urls: ['stun:[::1]:3478'] }]);
  for (const url of [
    'https://example.com',
    'turn:example.com',
    'stun:a:65536',
    'stun:a?transport=tcp',
    'stun:a stun:b stun:c stun:d',
  ])
    assert.throws(() => iceConfig(url));
});

test('配置 TURN 能同时保留直连或只用中继，不接受缺失凭据及无效地址', () => {
  const relay = {
    urls: 'turn:example.org:3478?transport=udp\nturn:example.org:3478?transport=tcp\nturns:example.org:443?transport=tcp',
    username: 'test',
    credential: 'example',
    only: false,
  };
  const mixed = iceConfig('cn', relay);
  assert.equal(mixed.iceServers?.length, 2);
  assert.equal(mixed.iceTransportPolicy, 'all');
  assert.equal(gatherLimit(mixed), 8000);
  const restricted = iceConfig('cn', { ...relay, only: true });
  assert.equal(restricted.iceTransportPolicy, 'relay');
  assert.deepEqual(restricted.iceServers, [
    { urls: relay.urls.split('\n'), username: 'test', credential: 'example' },
  ]);
  for (const urls of [
    '',
    'turn:user@example.org',
    'turns:example.org?transport=udp',
    'stun:example.org',
    'turn:example.org:0',
  ])
    assert.throws(() => iceConfig('cn', { ...relay, urls }));
  assert.throws(() => iceConfig('cn', { ...relay, credential: '' }));
});
