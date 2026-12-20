import { routes } from '../../shared/routes';
import type { Action, Score, HistoryPage, AdminReply, InboxItem } from '../../shared/accounts.ts';
type Credentials = Pick<Action, 'name' | 'key'>;
type Entry = { name: string; pass: string };
export type Account = Credentials & {
  manager: boolean;
  aesKey: string;
  secret: CryptoKey;
  queue: Score[];
  prefix: string;
  sync?: Promise<void> | null;
};
export function accountError(error: unknown): Error & { status?: number; temporary?: boolean } {
  return error instanceof Error ? error : Error(String(error));
}
type Replies = {
  admit: { admission: string };
  publish: { revision: number };
  register: HistoryPage;
  history: HistoryPage;
  manage: AdminReply;
  save: object;
  recovery: { recovery: string };
  reset: HistoryPage & { recovery: string };
  change: HistoryPage & { recovery: string };
  suggestion: { ok: true; id: number };
  suggestions: { suggestions: InboxItem[] };
};
export function createAccountClient(
  endpoint: string,
  request: typeof fetch = fetch,
  wait = () => new Promise<void>((resolve) => setTimeout(resolve, 800)),
) {
  const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
  const hex = (bytes: Uint8Array) => Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
  async function openAccount(name: string, key: string, bytes: Uint8Array<ArrayBuffer>): Promise<Account> {
    const secret = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return {
      name,
      key,
      manager: false,
      aesKey: hex(bytes),
      secret,
      queue: [],
      prefix: 'lx.sync.v2.' + endpoint + '.' + name.toLowerCase() + '.',
    };
  }
  function restoreAccount(saved: unknown) {
    if (!saved || typeof saved !== 'object') return null;
    const { name, key, aesKey } = saved as Partial<Account>;
    const validKey = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
    if (typeof name !== 'string' || !validName(name) || !validKey(key) || !validKey(aesKey)) return null;
    return openAccount(
      name,
      key,
      Uint8Array.from(aesKey.match(/../g)!, (byte) => parseInt(byte, 16)),
    );
  }
  async function credential(name: string, pass: string): Promise<Account> {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: enc.encode('lx.game.v2/' + new URL(endpoint).origin + '/' + name.toLowerCase()),
          hash: 'SHA-256',
          iterations: 600000,
        },
        k,
        512,
      ),
    );
    return openAccount(name, hex(bits.slice(0, 32)), bits.slice(32));
  }
  const nickname = (raw: string) =>
    raw.trim().replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  async function call<K extends keyof Replies>(
    u: Credentials,
    action: K,
    data: Omit<Action, 'name' | 'key' | 'action'> = {},
  ): Promise<Replies[K]> {
    const target = action === 'publish' ? new URL(routes.cards, endpoint).href : endpoint;
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await request(target, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ action, name: u.name, key: u.key, ...data }),
        signal: controller.signal,
        keepalive: action === 'save',
      });
      if (res.status === 429) throw Object.assign(Error('请求过于频繁，请稍后再试。'), { status: 429 });
      if (res.status >= 500 || res.status === 408) throw Error();
      const result = await res.json();
      if (!res.ok || result.error)
        throw Object.assign(new Error(result.error || '同步失败'), { status: res.status });
      if (
        (action === 'register' || action === 'history') &&
        result.name?.toLowerCase() !== u.name.toLowerCase()
      )
        throw Error();
      return result;
    } catch (caught) {
      const e = accountError(caught);
      if (e.status) throw e;
      throw Object.assign(
        Error(
          navigator.onLine === false
            ? '当前已离线，请联网后再试。'
            : '账号服务连接中断，请检查网络后重试。若刚提交过注册，可用相同昵称和密码登录。',
        ),
        { temporary: true },
      );
    } finally {
      clearTimeout(timer);
    }
  }
  // 注册回包丢失时，先用刚才输入的凭据确认是否已经创建。避免重试后把成功注册误报成重名。
  async function enterAccount(
    u: Credentials,
    signup: boolean,
    attached: () => boolean,
    notify: (msg: string) => void,
  ) {
    const action = signup ? 'register' : 'history';
    try {
      return await call(u, action);
    } catch (caught) {
      const error = accountError(caught);
      if (!error.temporary || !attached() || navigator.onLine === false) throw error;
      notify(signup ? '连接中断，正在确认注册结果…' : '连接中断，正在重新登录…');
      await wait();
      if (!attached()) throw error;
      if (!signup) return call(u, action);
      try {
        return await call(u, 'history');
      } catch (caught) {
        const check = accountError(caught);
        if (!attached() || check.status === 429) throw check;
        if (check.temporary) throw error;
      }
      return call(u, action);
    }
  }
  const validName = (name: string) => /^[一-鿿a-zA-Z0-9]{2,12}$/.test(name);
  function batchEntries(rows: Entry[]) {
    const seen = new Set();
    return rows.map(({ name: raw, pass }, i) => {
      const name = nickname(raw),
        label = '第 ' + (i + 1) + ' 行';
      if (!validName(name)) throw Error(label + '昵称限 2–12 个汉字、字母或数字。');
      if (seen.has(name.toLowerCase())) throw Error(label + '昵称重复，请检查。');
      if (pass.length < 8 || pass.length > 80) throw Error(label + '密码需要 8–80 位。');
      seen.add(name.toLowerCase());
      return { name, pass };
    });
  }
  async function registerBatch(
    admin: Credentials,
    entries: Entry[],
    active: () => boolean,
    result: (name: string, created: boolean) => void,
  ) {
    const check = await call(admin, 'manage', { cursor: 0 });
    if (!('players' in check) || !Array.isArray(check.players)) throw Error('无法确认管理员身份。');
    for (const { name, pass } of entries) {
      if (!active()) return;
      const player = await credential(name, pass);
      if (!active()) return;
      let created = true;
      try {
        await call(player, 'register');
      } catch (caught) {
        const e = accountError(caught);
        if (e.temporary) throw Error('未能确认「' + name + '」的结果，请先用刚才的账号密码尝试登录。');
        if (e.status !== 409) throw e;
        created = false;
      }
      if (!active()) return;
      result(name, created);
    }
  }
  return {
    credential,
    restoreAccount,
    nickname,
    call,
    enterAccount,
    registerBatch,
    batchEntries,
    validName,
    random,
    hex,
  };
}
