import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Delivery } from '../lockstep/delivery.ts';
import { schedule } from '../lockstep/schedule.ts';

function link() {
  const sent: number[] = [];
  return {
    sent, readyState: 1, bufferedAmount: 0,
    send(packet: Uint8Array) { sent.push(packet[0]); },
    close() { this.readyState = 3; },
    terminate() { this.close(); },
  };
}
test('慢连接单独排队，恢复时先发历史再发实时批次', () => {
  const slow = link(), fast = link();
  slow.bufferedAmount = 16384;
  const history = Array.from({length: 130}, (_, i) => Uint8Array.of(i));
  const queue = new Delivery(slow, history.slice(), 5000);
  const packet = Uint8Array.of(130);
  queue.push(packet, 0);
  new Delivery(fast, [], 5000).push(packet, 0);
  assert.deepEqual(fast.sent, [130]);
  assert.deepEqual(slow.sent, []);
  slow.bufferedAmount = 0;
  queue.drain(500);
  assert.equal(slow.sent.length, 64);
  queue.drain(510);
  queue.drain(520);
  assert.deepEqual(slow.sent, Array.from({length: 131}, (_, i) => i));
});
test('启停统计不改变超时策略，RTC 沿用自身超时', () => {
  for (const metrics of [undefined, {frame(){}, backlog(){}}]) {
    for (const timeout of [5000, Infinity]) {
      const ws = link();
      ws.bufferedAmount = 20000;
      const queue = new Delivery(ws, [Uint8Array.of(1)], timeout, metrics);
      queue.drain(0);
      queue.drain(4999);
      assert.equal(ws.readyState, 1);
      queue.drain(5001);
      assert.equal(ws.readyState, timeout === 5000 ? 3 : 1);
    }
  }
});
test('常驻复算的错峰保持原摘要与检查点频率', () => {
  for (let seed=0;seed<44;seed++) {
    const cycle = schedule(seed,true);
    const ticks = Array.from({length:720},(_,i)=>i+1);
    const digests = ticks.filter(cycle.digestAt), saves = ticks.filter(cycle.saveAt);
    assert.equal(digests.length,4);
    assert.equal(saves.length,1);
    assert.ok(!digests.includes(saves[0]));
    assert.ok([...digests,...saves].every(t=>t%4===0));
  }
});
