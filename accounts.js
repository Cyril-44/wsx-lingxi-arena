'use strict';
// 玩家密钥仅在当前页面使用。对局连接和房主都不会收到账号凭据。
const gameProfiles = (() => {
  const endpoint = 'https://lingxi-arena-records.hardsoft-cyr-6409.chatgpt.site/profile';
  const modes = {solo:'个人乱斗', bomb:'爆破', tower:'推塔'};
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  let user = null, saving = Promise.resolve(), running = null;
  async function credential(name, pass) {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({
      name:'PBKDF2', salt:enc.encode('lx.game.v1/' + name.toLowerCase()), hash:'SHA-256', iterations:600000,
    }, k, 512));
    const secret = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { name, key:hex(bits.slice(0,32)), secret, queue:[], prefix:'lx.sync.' + name.toLowerCase() + '.' };
  }
  async function call(u, action, data = {}) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(endpoint, {method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
        body:JSON.stringify({action,name:u.name,key:u.key,...data}), signal:controller.signal, keepalive:true});
      const result = await res.json();
      if (!res.ok || result.error) throw Object.assign(new Error(result.error || '同步失败'), {cloud:true});
      return result;
    } catch (e) {
      if (e.cloud) throw e;
      throw Error('暂时连不上账号服务，请检查网络后重试。仍可作为游客游玩。');
    } finally { clearTimeout(timer); }
  }
  // 只暂存未确认的比赛。使用单独的本地密钥加密，重试沿用原比赛编号。
  async function recover(u) {
    try {
      for (const id of Object.keys(localStorage).filter(k => k.startsWith(u.prefix))) {
        try {
          const {iv, body} = JSON.parse(localStorage.getItem(id));
          const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(iv)},u.secret,new Uint8Array(body));
          u.queue.push(JSON.parse(new TextDecoder().decode(plain)));
        } catch {}
      }
    } catch {}
  }
  async function flush(u) {
    if (u.sync) return u.sync;
    u.sync = (async () => {
      while (u.queue.length) {
        const record = u.queue[0];
        await call(u, 'save', {record});
        u.queue.shift();
        try { localStorage.removeItem(u.prefix + record.uuid); } catch {}
      }
    })();
    try { await u.sync; } finally { u.sync = null; }
  }
  function update() {
    const btn = $('#accountBtn');
    btn.textContent = user ? user.name + (user.queue.length ? ' ↑' : '') : '游客 · 账号';
    btn.title = user ? '个人比赛记录' : '注册或登录全站账号';
  }
  function close() { return button('back', icon('cross') + '<span class="sr">返回</span>', 'close'); }
  function menu(signup = false) {
    state = 'help';
    if (user) return historyPage(user);
    show(signup ? '注册全站账号' : '登录全站账号', close() +
      '<p>换设备可用同一昵称和密码登录。登录后的比赛记录保存在云端，仅你可见。页面刷新后需重新登录。</p>' +
      '<form id="accountForm"><label>游戏昵称<input name="nickname" required minlength="2" maxlength="12" placeholder="2–12 个汉字、字母或数字" autocomplete="username"></label>' +
      '<label>游戏密码<input type="password" name="pass" minlength="8" maxlength="80" required placeholder="至少 8 位，请使用独立密码" autocomplete="' +
      (signup ? 'new-password' : 'current-password') + '"></label><p id="accountError" role="alert"></p>' +
      '<button type="submit" class="primary">' + (signup ? '注册并登录' : '登录') + '</button></form>' +
      button(signup ? 'accounts' : 'register', signup ? '已有账号，去登录' : '注册新账号', 'secondary') +
      button('back', '继续游客模式', 'secondary') +
      '<p>旧版本机账号未上传，请另行注册。请保管好密码，暂不支持找回。</p>');
    const form = $('#accountForm');
    form.onsubmit = async e => {
      e.preventDefault();
      const msg = $('#accountError'), submit = form.querySelector('button');
      const name = form.elements.nickname.value.trim(), pass = form.elements.pass.value;
      if (!/^[一-鿿a-zA-Z0-9]{2,12}$/.test(name)) {
        msg.textContent = '昵称限 2–12 个汉字、字母或数字。';
        return;
      }
      submit.disabled = true;
      msg.textContent = '正在连接…';
      try {
        const u = await credential(name, pass);
        if (state !== 'help' || $('#accountForm') !== form) return;
        const page = await call(u, signup ? 'register' : 'history');
        u.name = page.name;
        await recover(u);
        if (state !== 'help' || $('#accountForm') !== form) return;
        user = u;
        update();
        historyPage(u, u.queue.length ? null : page);
      } catch (err) { msg.textContent = err.message; }
      finally { submit.disabled = false; }
    };
  }
  async function historyPage(u, page) {
    show('个人战绩',close() + '<h3 id="who"></h3><div id="cloudStats"></div><p id="syncState" role="status">正在同步…</p>' +
      '<div id="matchHistory"></div><button class="secondary" id="moreRecords" hidden>查看更多</button>' +
      button('accounts','刷新战绩','secondary') + button('logout','退出登录，切换游客','secondary'));
    $('#who').textContent = u.name;
    const list = $('#matchHistory'), status = $('#syncState'), more = $('#moreRecords');
    function render(data) {
      if (!list.isConnected || user !== u) return;
      $('#cloudStats').innerHTML = '<section class="stats"><div><b>' + Number(data.games) + '</b>场次</div><div><b>' +
        Number(data.wins) + '</b>胜场</div><div><b>' + Number(data.mvp) + '</b>MVP</div></section>';
      status.textContent = data.games ? '云端已同步 · 仅本人可见' : '还没有比赛记录，完成一场对战后再来看看。';
      for (const r of data.history) {
        const row = document.createElement('article'), title = document.createElement('strong'), detail = document.createElement('small');
        const result = r.mode === 'solo' ? '第 ' + r.rank + ' 名' : r.won ? '胜利' : '失利';
        title.textContent = result + (r.mvp ? ' · MVP' : '') + '　' + modes[r.mode] + ' · ' + arenas[r.arena].name;
        title.style.color = r.won ? '#d5ff38' : '#ffada4';
        detail.textContent = new Date(r.played).toLocaleString('zh-CN') + ' · ' + (r.online ? '联机' : '单机');
        row.append(title, document.createTextNode(POWERS[r.power].name + '　' + r.kills + ' 击败 / ' + r.deaths +
          ' 阵亡 / ' + r.assists + ' 助攻　' + r.damage + ' 伤害'), detail);
        list.append(row);
      }
      more.hidden = !data.more;
      more.onclick = async () => {
        more.disabled = true;
        try { render(await call(u,'history',{cursor:data.history[data.history.length-1].id})); }
        catch (e) { status.textContent = e.message; }
        finally { more.disabled = false; }
      };
    }
    try {
      await saving;
      await flush(u);
      update();
      render(page || await call(u,'history'));
    } catch (e) { status.textContent = (u.queue.length ? '有 ' + u.queue.length + ' 场待同步。' : '') + e.message; }
  }
  function record(won,mvp) {
    const u=user, m=match, f=m.me;
    if (!u || running === m) return;
    running=m;
    const r={ uuid:hex(random(16)),played:Date.now(),arena:m.map,mode:m.mode,power:f.p,rank:m.rank,
      online:+m.online,won:+won,mvp:+mvp,kills:f.kills,deaths:f.deaths,assists:f.assists,damage:Math.round(f.total) };
    saving = saving.then(async () => {
      u.queue.push(r);
      try {
        const iv=random(12), enc=new TextEncoder().encode(JSON.stringify(r));
        const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},u.secret,enc));
        localStorage.setItem(u.prefix+r.uuid,JSON.stringify({iv:[...iv],body:[...body]}));
      } catch {}
      await flush(u);
    }).catch(()=>{}).finally(update);
  }
  window.addEventListener('online', () => { if(user) saving=saving.then(()=>user && flush(user)).catch(()=>{}).finally(update); });
  return {update, menu, record, logout(){user=null;running=null;update();back();}};
})();
