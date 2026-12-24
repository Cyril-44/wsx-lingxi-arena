import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Commands, encodeBatch, decodeBatch, stop } from '../lockstep/batch.ts';
import { sample } from './scenario.ts';
test('十人批次、按下松开、控制切换、空帧、截断和未知席位', () => {
  const c = new Commands(1023);
  const inputs = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [i, { ...sample('fire', 10, i), keys: [] }]),
  );
  const first = c.record(inputs, 1023);
  c.apply(first);
  assert.deepEqual(c.record(inputs, 1023).inputs, {});
  const next = c.record({ ...inputs, 1: { ...stop, keys: ['q'] } }, 1023);
  c.apply(next);
  const steps = [first, next, c.record(inputs, 1022), { inputs: {} }];
  const batch = { first: 982, steps, final: false, digest: 0xffffffff };
  const encoded = encodeBatch(batch);
  assert.deepEqual(decodeBatch(encoded, 10), batch);
  for (let i = 0; i < encoded.length; i++) assert.throws(() => decodeBatch(encoded.slice(0, i), 10));
  assert.throws(() => decodeBatch(encoded, 9));
  assert.throws(() => decodeBatch(Uint8Array.from([...encoded, 0]), 10));
  const receiver = new Commands(1023);
  const states = steps.map((s) => receiver.apply(s));
  assert.equal(states[0][1].attack, true);
  assert.deepEqual(states[1][1].keys, ['q']);
  assert.equal(states[1][1].attack, false);
  assert.deepEqual(states[2][1].keys, []);
  assert.equal(receiver.control, 1022);
  assert.ok(encodeBatch({ ...batch, steps: [first], digest: undefined }).length <= 60);
});

test('批内连续变向保留每一模拟步方向和技能，摇杆不丢轴',()=>{
  for (const mx of [1,0.5]){
    const commands=new Commands(1);
    const steps=[0,1,2,3].map(i=>{
      const step=commands.record({0:{...stop,mx,attack:true,heading:i-1.5,keys:i===3?['q']:[]}},1);
      commands.apply(step);
      return step;
    });
    const batch={first:0,steps,final:false,digest:undefined};
    const binary=encodeBatch(batch);
    assert.deepEqual(decodeBatch(binary,1),batch);
    const received = Buffer.from(binary);
    assert.deepEqual(decodeBatch(received, 1), batch);
    assert.deepEqual(new Uint8Array(received), binary);
    assert.equal(binary.length,5+4+2*(mx===1?4:6)+4+1);
  }
});

test('跨批次只传方向，需要正确基线，接管时强制全量',()=>{
 const c=new Commands(1);
 c.apply(c.record({0:{...stop,mx:1,attack:true,heading:0}},1));
 const change=c.record({0:{...stop,mx:1,attack:true,heading:1}},1);
 const batch={first:4,steps:[change],digest:undefined,final:false};
 const bytes=encodeBatch(batch,c.held);
 assert.equal(bytes.length,encodeBatch(batch).length-2);
 assert.throws(()=>decodeBatch(bytes,1));
 assert.deepEqual(decodeBatch(bytes,1,c.held),batch);
 assert.throws(()=>decodeBatch(bytes.slice(0,-1),1,c.held));
 change.control=0;
 assert.deepEqual(encodeBatch(batch,c.held),encodeBatch(batch));
});
