import assert from 'node:assert/strict';
import test from 'node:test';
import { GameRoute, signal, type GamePacket } from '../game-route';
import { gameCandidate, gameSDP } from '../game-ice';

function endpoint(browser: boolean) {
  const ws: GamePacket[] = [],
    rtc: GamePacket[] = [],
    received: GamePacket[] = [];
  const state = { buffered: 0, disconnected: false };
  const route = new GameRoute(browser, {
    ws: (p) => ws.push(p),
    rtc: (p) => rtc.push(p),
    deliver: (p) => received.push(p),
    buffered: () => state.buffered,
    stop() {},
    disconnect() {
      state.disconnected = true;
    },
    negotiate() {
      throw Error();
    },
  });
  return { route, state, ws, rtc, received };
}
type Endpoint = ReturnType<typeof endpoint>;
function drain(from: Endpoint, to: Endpoint, rtc = false) {
  const queue = rtc ? from.rtc : from.ws;
  while (queue.length) to.route.receive(queue.shift()!, rtc);
}

function pair(delay = 22) {
  const a = endpoint(true),
    b = endpoint(false);
  let now = performance.now();
  a.route.ready();
  const test = a.ws.shift()!;
  b.route.receive(test, false);
  a.route.receive(b.ws.shift()!, false, now + 10);
  for (let i = 0; i < 3; i++) {
    a.route.tick(now);
    b.route.receive(a.rtc.shift()!, true, now + 1);
    a.route.receive(b.rtc.shift()!, true, now + delay);
    now += 400;
  }
  return { a, b, now };
}

test('WS barriers order fast RTC before and after cutover in both directions', () => {
  const { a, b } = pair();
  a.route.send('input');
  drain(a, b, true);
  assert.deepEqual(b.received, []);
  b.route.send('old WS');
  drain(a, b);
  assert.deepEqual(b.received, ['input']);
  b.route.send('batch');
  drain(b, a, true);
  assert.deepEqual(a.received, []);
  drain(b, a);
  assert.deepEqual(a.received, ['old WS', 'batch']);
  assert.ok(a.route.active && b.route.active);
});

test('loss during cutover replays only missing commands and ignores late RTC', () => {
  for (const beforeGo of [true, false]) {
    const { a, b } = pair();
    a.route.send('press');
    drain(a, b, true);
    if (!beforeGo) drain(a, b);
    a.route.send('release');
    b.route.fallback();
    b.route.send('result');
    drain(b, a);
    a.route.send('next');
    drain(a, b);
    drain(a, b, true);
    assert.deepEqual(a.received, ['result']);
    assert.deepEqual(b.received, ['press', 'release', 'next']);
    assert.ok(!a.state.disconnected && !b.state.disconnected);
  }
});

test('lost acknowledgements and simultaneous failure preserve binary game stream', () => {
  const { a, b, now } = pair();
  drain(a, b);
  drain(b, a);
  const p = Uint8Array.of(17);
  a.route.send(p);
  b.route.send('one');
  drain(a, b, true);
  drain(b, a, true);
  a.route.tick(now);
  drain(a, b, true);
  drain(b, a, true);
  a.route.send('second');
  b.route.send('two');
  drain(a, b, true);
  drain(b, a, true);
  a.route.send('third');
  b.route.send('three');
  a.route.fallback();
  b.route.fallback();
  assert.deepEqual(a.ws, [signal('end', 1), 'second', 'third']);
  drain(a, b);
  drain(b, a);
  assert.deepEqual(b.received, [p, 'second', 'third']);
  assert.deepEqual(a.received, ['one', 'two', 'three']);
});

test('slow, silent, congested or invalid channels revert once, without a new ticket', () => {
  assert.ok(pair(170).a.route.closed);
  const idle = endpoint(true);
  idle.route.tick(performance.now() + 5100);
  assert.ok(idle.route.closed);
  for (const reason of ['timeout', 'backlog', 'bad ack', 'count', 'size', 'unstable']) {
    const { a, b, now } = pair();
    drain(a, b);
    drain(b, a);
    if (reason === 'timeout') a.route.tick(now + 1700);
    if (reason === 'backlog') {
      a.state.buffered = 32769;
      a.route.tick(now);
    }
    if (reason === 'bad ack') {
      a.route.tick(now);
      a.route.receive(signal('pong', now, 9), true);
    }
    if (reason === 'count') for (let i = 0; i < 257; i++) a.route.send('queue');
    if (reason === 'size') a.route.send(new Uint8Array(65537));
    if (reason === 'unstable') {
      for (const [i, ms] of [150, 10, 180].entries()) {
        const time = now + i * 800;
        a.route.tick(time);
        b.route.receive(a.rtc.shift()!, true, time + 1);
        a.route.receive(b.rtc.shift()!, true, time + ms);
      }
    }
    assert.ok(a.route.closed, reason);
    a.route.fallback();
    drain(a, b);
    assert.ok(b.route.closed && !b.state.disconnected);
    if (reason === 'count') assert.equal(b.received.length, 257);
    a.route.receive(signal('end', 9999), false);
    assert.ok(a.state.disconnected);
  }
});

test('only explicit LAN tests allow private UDP candidates; SDP cannot bypass filtering', () => {
  const raw = (ip: string) => 'a=candidate:1 1 UDP 332 ' + ip + ' 54321 typ srflx raddr 10.0.0.1 rport 1234';
  assert.equal(gameCandidate(raw('8.8.8.8')), 'candidate:1 1 udp 332 8.8.8.8 54321 typ srflx');
  assert.ok(gameCandidate(raw('2606:4700:4700::1111')));
  for (const addr of [
    '10.1.2.3',
    '172.16.0.1',
    '192.168.0.9',
    '100.64.5.4',
    '169.254.1.1',
    '127.0.0.1',
    '::ffff:7f00:1',
    '224.2.3.4',
    'local.name',
    '1.2.3.999',
    '1.2.3.04',
    '::1',
  ])
    assert.equal(gameCandidate(raw(addr)), undefined, addr);
  assert.ok(gameCandidate(raw('192.168.1.12'), true));
  assert.equal(gameCandidate(raw('8.8.8.8').replace('54321', '80')), undefined);
  const base = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=mid:0\r\n';
  assert.equal(gameSDP(base + raw('127.0.0.1') + '\r\n'), base);
  assert.throws(() => gameSDP(base + 'm=video 9\r\n'));
});
