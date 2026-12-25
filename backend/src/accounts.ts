import { saveDirect } from './direct-score';
import {crystals} from '../../shared/festival';
import { costume, festival, wardrobe,progress } from './festival';
import { career, mastery } from './career';
import { POWERS } from '../../shared/powers';
import { recordActivity } from './activity';
import { validProgress } from '../../shared/training';
import { syncTraining } from './training';
import { readSuggestions, validSuggestion } from './suggestions';
import { validCard } from '../../shared/cards.ts';
import { validName, validKey, type Action, type Score } from '../../shared/accounts.ts';
import type { Database } from './database';
type Player = { id: number; name: string; disabled: number; salt: string; verifier: string };
export type AccountContext = { invites?:(id:number)=>{name:string;code:string}[]; online?:ReturnType<typeof import('./online').trackOnline>; db: Database; kick?:(id:number)=>void; clear?:(id:number)=>void; adminName?: string; adminId?: string };
const json = (value: object, status = 200) => ({ value, status });
const fail = (error: string, status = 400) => json({ error }, status);
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));
async function verifyKey(key: string, salt: string) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(key), 'PBKDF2', false, ['deriveBits']);
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: encoder.encode(salt) },
      base,
      256,
    ),
  );
}
function equal(a: string, b: string) {
  let n = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
const within = (n: unknown, max: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const newCode = () => crypto.randomUUID().replaceAll('-', '').toUpperCase();
function isManager(accounts: AccountContext, player: Player) {
  return String(player.id) === accounts.adminId && player.name === accounts.adminName;
}
export async function manage(accounts: AccountContext, body: Pick<Action, 'id'|'cursor'|'disabled'|'issue'>, search = '') {
  const { db } = accounts;
  if (body.id !== undefined) {
    if (!within(body.id, Number.MAX_SAFE_INTEGER)) return fail('无效编号');
    const target = db.one<Player>('SELECT id,name,disabled FROM players WHERE id=?', body.id);
    if (!target) return fail('找不到账号', 404);
    if (isManager(accounts, target)) return fail('管理员账号受保护', 403);
    if (body.issue === true) {
      if (target.disabled) return fail('请先恢复账号');
      const code = newCode(),
        until = Date.now() + 15 * 60000;
      const changed = db.run(
        'UPDATE players SET reset_hash=?,reset_until=? WHERE id=? AND disabled=0',
        await digest(code),
        until,
        target.id,
      );
      if (!changed.changes) return fail('账号状态已变更，请刷新后重试',409);
      return json({ code, until });
    }
    if (!within(body.disabled, 1)) return fail('无效请求');
    db.run('UPDATE players SET disabled=?,banned_until=0,reset_hash=NULL,reset_until=NULL WHERE id=?', body.disabled, target.id);
    accounts.clear?.(target.id);
    if(body.disabled){accounts.kick?.(target.id); accounts.online?.revoke(target.id)}
    return json({ ok: true });
  }
  if (!within(body.cursor, Number.MAX_SAFE_INTEGER)) return fail('无效请求');
  const results = db.many<Player & {banned_until:number}>(
    'SELECT id,name,disabled,banned_until FROM players WHERE id>? AND instr(lower(name),lower(?))>0 ORDER BY id LIMIT 50',
    body.cursor, search,
  );
  return json({ players: results.map(({banned_until,...p}) => ({...p,...(isManager(accounts,p)?{manager:true}:{}),...(banned_until>Date.now()?{until:banned_until}:{})})) });
}
export async function profile(accounts: AccountContext, body: Action, ip: string) {
  const { db } = accounts;
  if (!body || typeof body !== 'object') return fail('无效请求');
  const { name, key, action, cursor = 0 } = body;
  if (
    !validName(name) ||
    !validKey(key) ||
    !['register', 'direct', 'training', 'history', 'manage', 'recovery', 'reset', 'change', 'publish', 'admit', 'suggestion', 'suggestions',
      'festival','equip','buy','career','follow','unfollow'].includes(action) ||
    !within(cursor, Number.MAX_SAFE_INTEGER)
  )
    return fail('请检查昵称、密码和操作');
  const time = Date.now(),
    period = Math.floor(time / 60000);
  const scope = action === 'register' ? 'signup' : (action === 'suggestion' ? 'feedback:' : 'account:') + name.toLowerCase();
  const bucket = await digest(period + ':' + ip + ':' + scope);
  const hits = db.one<{ count: number }>(
    'INSERT INTO throttle(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',
    bucket,
    time + 120000,
  );
  if (!hits || hits.count > (action === 'register' ? 60 : action === 'suggestion' ? 5 : 45)) return fail('操作频繁，请一分钟后重试', 429);
  if (hits.count === 1)
    db.run('DELETE FROM throttle WHERE key IN (SELECT key FROM throttle WHERE expires<? LIMIT 200)', time);
  let recovery;
  if (action === 'register') {
    recovery = newCode();
    const salt = crypto.randomUUID(),
      proof = await verifyKey(key, salt);
    const added = db.one<Player>(
      'INSERT INTO players(name,salt,verifier,created,recovery_hash) VALUES(?,?,?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id',
      name,
      salt,
      proof,
      time,
      await digest(recovery),
    );
    if (!added) return fail('昵称已被注册，请更换昵称或登录', 409);
  }
  let player = db.one<Player>('SELECT id,name,disabled,salt,verifier FROM players WHERE name=?', name);
  if (action === 'reset' || action === 'change') {
    const next = action === 'reset' ? key : body.nextKey;
    if (!validKey(next)) return fail('无效的新密码');
    const salt = crypto.randomUUID(),
      proof = await verifyKey(next, salt);
    recovery = newCode();
    const nextHash = await digest(recovery);
    let condition, values;
    if (action === 'reset') {
      const code = typeof body.code === 'string' ? body.code.replace(/[-\s]/g, '').toUpperCase() : '';
      if (!/^[A-F0-9]{32}$/.test(code)) return fail('请输入完整的找回码或临时重置码');
      const hash = await digest(code);
      condition = '(recovery_hash=? OR (reset_hash=? AND reset_until>?))';
      values = [hash, hash, Date.now()];
    } else {
      const previous = await verifyKey(key, player?.salt || crypto.randomUUID());
      if (!player || !equal(previous, player.verifier) || player.disabled)
        return fail('当前密码不正确或账号已停用', 401);
      if (next === key) return fail('新密码不能和原密码相同');
      condition = 'verifier=?';
      values = [player.verifier];
    }
    // The check and consumption must be atomic even on simultaneous submissions.
    player = db.one<Player>(
      'UPDATE players SET salt=?,verifier=?,recovery_hash=?,reset_hash=NULL,reset_until=NULL WHERE name=? AND disabled=0 AND ' +
        condition +
        ' RETURNING *',
      salt,
      proof,
      nextHash,
      name,
      ...values,
    );
    if (!player) return fail('找回码无效、已使用或已过期，或账号已停用', 401);
  } else {
    const proof = await verifyKey(key, player?.salt || crypto.randomUUID());
    // 密码校验期间可能已停用账号或修改密码，使用最新的 SQL 状态。
    if (!player || !equal(proof, player.verifier) || player.disabled ||
        !db.one('SELECT 1 FROM players WHERE id=? AND verifier=? AND disabled=0', player.id, player.verifier))
      return fail('昵称或密码不正确，或账号已停用', 401);
  }
  const id = player.id,
    manager = isManager(accounts, player);
  if (action === 'change' || action === 'reset') accounts.online?.revoke(id);
  recordActivity(db, id);
  if (action === 'festival') return json(festival(db,id,time));
  if (action === 'equip' || action === 'buy') {
    const result=action==='buy' ? wardrobe(db,id,time,body.id??-1) : wardrobe(db,id,time,undefined,body.look);
    return typeof result==='string' ? fail(result) : json(result);
  }
  if (action === 'career') {
    if (!within(body.power ?? 0, POWERS.length - 1)) return fail('请选择角色');
    return json({ ...career(db,id,body.power ?? 0,time), invites: accounts.invites?.(id) });
  }
  if (action === 'follow' || action === 'unfollow') {
    if (!validName(body.friend)) return fail('请输入好友昵称');
    const friend = db.one<Player>('SELECT id FROM players WHERE name=? AND disabled=0',body.friend);
    if (!friend || friend.id === id) return fail('请填写其他玩家的昵称');
    if (action === 'follow') db.run('INSERT OR IGNORE INTO friends(owner,player) VALUES(?,?)',id,friend.id);
    else db.run('DELETE FROM friends WHERE owner=? AND player=?',id,friend.id);
    return json({ok:true});
  }
  if (action === 'direct') return saveDirect(db,id,body.direct) ? json({ok:true}) : fail('无效直连记录');
  if (action === 'training') {
    if (!validProgress(body.progress)) return fail('无效的教程进度');
    return json({ progress: syncTraining(db, id, body.progress) });
  }
  if (action === 'admit') {
    const until=db.one<{banned_until:number}>('SELECT banned_until FROM players WHERE id=?',id)!.banned_until;
    if(until>Date.now())return fail('暂时无法参赛，剩余 '+Math.ceil((until-Date.now())/60000)+' 分钟。',403);
    return json({playerId:id});
  }
  if (action === 'suggestion') {
    const s = body.suggestion;
    if (!validSuggestion(s)) return fail('请检查建议分类、标题和内容。');
    const saved = db.one<{ id: number }>(
      'INSERT INTO suggestions(player,category,title,content,mode,arena,created) VALUES(?,?,?,?,?,?,?) RETURNING id',
      id, s.category, s.title.trim(), s.content.trim(), s.mode, s.arena, time,
    );
    return json({ ok: true, id: saved?.id ?? 0 });
  }
  if (action === 'suggestions') {
    if (!manager) return fail('需要管理员权限', 403);
    return json({ suggestions: readSuggestions(db, 100) });
  }
  if (action === 'publish') {
    if (!manager) return fail('没有角色发布权限', 403);
    if (!validCard(body.card)) return fail('请检查头像和称呼');
    const { p, alias, ability, image, revision } = body.card;
    const saved = db.one<{ revision: number }>(
      `INSERT INTO character_cards(p, alias, ability, image, revision)
         SELECT ?, ?, ?, ?, (SELECT COALESCE(MAX(revision),0)+1 FROM character_cards)
         WHERE COALESCE((SELECT revision FROM character_cards WHERE p=?),0)=?
           AND EXISTS(SELECT 1 FROM players WHERE id=? AND verifier=? AND disabled=0)
         ON CONFLICT(p) DO UPDATE SET alias=excluded.alias, ability=excluded.ability,
           image=excluded.image, revision=excluded.revision
         RETURNING revision`,
      p, alias, ability, image, p, revision, id, player.verifier,
    );
    return saved ? json(saved) : fail('资料已更新，请重新打开角色编辑器', 409);
  }
  if (action === 'manage') return manager ? manage(accounts, body) : fail('需要管理员权限', 403);
  if (action === 'recovery') {
    const code = newCode();
    const changed = db.one<Player>(
      'UPDATE players SET recovery_hash=? WHERE id=? AND disabled=0 AND verifier=? RETURNING id',
      await digest(code),
      id,
      player.verifier,
    );
    return changed ? json({ recovery: code }) : fail('请重新登录', 401);
  }
  const stats = db.one<Record<string, number>>(
    'SELECT count(*) games,coalesce(sum(won),0) wins,coalesce(sum(won AND mvp),0) mvp, coalesce(sum(NOT won AND (mvp OR silver)),0) silver FROM matches WHERE player=? AND verified=1',
    id,
  );
  const results = db.many<Omit<Score, 'uuid'> & { id: number }>(
    `SELECT id,verified,(uuid LIKE 'rtc:%' OR uuid LIKE 'auto:%') AS direct,
      (SELECT CASE WHEN count(DISTINCT outcome)>1 THEN -1 WHEN count(outcome)=count(*) AND count(*)>0 THEN 1 ELSE 0 END
       FROM direct_seats WHERE uuid=matches.uuid) AS agreement,played,mode,arena,power,online,won,(won AND mvp) AS mvp,(NOT won AND (mvp OR silver)) AS silver,siege,towers,kills,deaths,assists,damage,rank FROM matches WHERE player=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT 21`,
    id,
    cursor,
    cursor,
  );
  return json({
    name: player.name,
    playerId: id,
    look: costume(db,id),
    crystals: cursor===0?crystals(progress(db,id)):undefined,
    session: body.login === true ? accounts.online?.login(id) : undefined,
    manager,
    recovery,
    ...stats,
    breakdown: cursor ? undefined : db.many(
      `SELECT mode,power,count(*) games,sum(won) wins,sum(kills) kills,sum(deaths) deaths,
       sum(assists) assists,sum(damage) damage FROM matches WHERE player=? AND verified=1 GROUP BY mode,power`,id),
    heroes: cursor === 0 ? mastery(db,id) : undefined,
    more: results.length > 20,
    history: results.slice(0, 20),
  });
}
