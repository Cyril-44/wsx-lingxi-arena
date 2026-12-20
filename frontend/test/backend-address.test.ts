import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backendOrigin } from '../src/backend-address';
import { createAccountClient } from '../src/account-client';

test('服务器仅接受有效来源，禁止混合内容和嵌入凭据', () => {
  assert.equal(backendOrigin(' https://EXAMPLE.org:443/ ', true), 'https://example.org');
  assert.equal(backendOrigin('http://127.0.0.1:8080', false), 'http://127.0.0.1:8080');
  for (const url of ['', 'http://localhost', 'http://example.org', 'wss://host', 'https://a@b', 'https://a/b', 'https://example.org?x', 'https://example.org#x', 'https://example.org:99999']) {
    assert.throws(() => backendOrigin(url, true));
  }
  assert.throws(() => backendOrigin('http://example.org', false));
});

test('不同后端的登录凭据和待同步队列相互隔离', async () => {
  const [a,b] = await Promise.all(['https://a.test','https://b.test'].map(host =>
    createAccountClient(host+'/profile').credential('测试账号','test-password')));
  assert.notEqual(a.key,b.key);
  assert.notEqual(a.aesKey,b.aesKey);
  assert.notEqual(a.prefix,b.prefix);
});
