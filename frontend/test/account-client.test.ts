import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountClient, accountError } from '../src/account-client.ts';
function accountTest(
  request: (action: string, body: { name: string; key: string }) => { status?: number; [key: string]: unknown },
) {
  return createAccountClient(
    'https://arena.test/profile',
    async (url, opts) => {
      assert.equal(new URL(String(url)).protocol, 'https:');
      assert.equal(opts?.credentials, 'omit');
      const body = JSON.parse(String(opts?.body));
      assert.equal(body.pass, undefined);
      const { status = 200, ...reply } = request(body.action, body);
      return Response.json(reply, { status });
    },
    async () => {},
  );
}
test('注册回包丢失先验证原账号，已创建时直接登录，不重复提交', async () => {
  const calls: string[] = [];
  const api = accountTest((action) => {
    calls.push(action);
    if (action === 'register') throw Error('offline');
    return { name: '新玩家01', history: [] };
  });
  const name = api.nickname('  新玩家０１  ');
  assert.equal(name, '新玩家01');
  assert.equal(
    (
      await api.enterAccount(
        { name, key: 'test' },
        true,
        () => true,
        () => {},
      )
    ).name,
    name,
  );
  assert.deepEqual(calls, ['register', 'history']);
});
test('临时故障后仅重试一次注册，重名和限流直接提示', async () => {
  for (const status of [503, 409, 429]) {
    const calls: string[] = [];
    const api = accountTest((action) => {
      calls.push(action);
      if (calls.length === 1) return { status, error: '稍后再试' };
      if (action === 'history') return { status: 401, error: '未登录' };
      return { name: '新账号', recovery: 'ok' };
    });
    const result = api.enterAccount(
      { name: '新账号', key: 'test' },
      true,
      () => true,
      () => {},
    );
    if (status === 503) {
      assert.equal((await result).recovery, 'ok');
      assert.deepEqual(calls, ['register', 'history', 'register']);
    } else {
      await assert.rejects(result, (e) => accountError(e).status === status);
      assert.deepEqual(calls, ['register']);
    }
  }
});

test('批量注册先检查管理员权限，昵称去重，每人独立密钥，已有账号保持不变', async () => {
  const manager = { name: '管理测试', key: 'test-only' };
  const keys = new Set(),
    results: [string, boolean][] = [];
  const api = accountTest((action, body) => {
    if (action === 'manage') {
      assert.equal(body.key, manager.key);
      return { players: [] };
    }
    assert.equal(action, 'register');
    assert.match(body.key, /^[a-f0-9]{64}$/);
    assert.ok(!keys.has(body.key));
    keys.add(body.key);
    if (body.name === '已存在') return { status: 409, error: '昵称已注册' };
    return { name: body.name, recovery: 'code' + keys.size };
  });
  const rows = ['新人Ａ', '已存在', '新人二'].map((name) => ({ name, pass: 'testonly-' + name }));
  const names = api.batchEntries(rows);
  assert.throws(() => api.batchEntries([...rows, rows[0]]), /重复/);
  assert.throws(() => api.batchEntries([{ name: '测试', pass: '短' }]), /密码/);
  await api.registerBatch(
    manager,
    names,
    () => true,
    (name, ok) => results.push([name, ok]),
  );
  assert.deepEqual(results, [
    ['新人A', true],
    ['已存在', false],
    ['新人二', true],
  ]);
  assert.ok(keys.has((await api.credential('新人A', rows[0].pass)).key));
  assert.equal(manager.name, '管理测试');
});
test('服务器拒绝管理权限时不提交注册，遇到限流停止，不重放请求', async () => {
  for (const status of [403, 429]) {
    const calls: string[] = [];
    const api = accountTest((action) => {
      calls.push(action);
      if (status === 429 && action === 'manage') return { players: [] };
      return { status, error: '无权限或限流' };
    });
    await assert.rejects(
      api.registerBatch(
        { name: '测试', key: 'test' },
        [
          { name: '新人甲', pass: 'test-only' },
          { name: '新人乙', pass: 'test-only2' },
        ],
        () => true,
        () => assert.fail(),
      ),
      (e) => accountError(e).status === status,
    );
    assert.deepEqual(calls, status === 403 ? ['manage'] : ['manage', 'register']);
  }
});

test('恢复会话与登录使用相同的账号队列，权限只能由后端确认', async () => {
  const api = createAccountClient('https://arena.test/profile');
  const fresh = await api.credential('测试账号','local-test');
  const restored = await api.restoreAccount({ ...fresh, manager: true });
  assert.equal(restored?.prefix, fresh.prefix);
  assert.equal(restored?.manager, false);
  assert.equal(await api.restoreAccount({ ...fresh, aesKey: 'invalid' }), null);
});
