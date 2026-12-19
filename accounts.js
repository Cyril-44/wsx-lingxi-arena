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
  function showCode(code, target) {
    show(target ? '临时重置码' : '保存你的找回码', close() +
      '<p id="codeHelp"></p><input id="recoveryCode" aria-label="找回码" readonly>' +
      '<button id="copyCode" class="primary">复制</button>' + button('accounts','返回个人战绩','secondary'));
    $('#codeHelp').textContent = target
      ? '请核实身份后私下交给 ' + target + '。15 分钟内可用一次，在「忘记密码」中设置新密码。'
      : '请私下保存此码，忘记密码时可以用它重设密码。只能使用一次，离开后无法再次查看。可在个人战绩中重新生成。';
    const field = $('#recoveryCode'), copy = $('#copyCode');
    field.value = code;
    field.onclick = () => field.select();
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(field.value); copy.textContent='已复制'; }
      catch { field.select(); copy.textContent='已选中，请手动复制'; }
    };
  }
  function resetPage(u, initial='') {
    show(u ? '修改密码' : '找回密码', close() +
      '<p>' + (u ? '修改密码后将生成新的找回码。' : '输入个人找回码或管理员提供的临时重置码。没有找回码时请联系管理员。') +
      ' 已同步的比赛记录会保留。</p><form id="accountForm">' +
      '<label>游戏昵称<input name="nickname" required minlength="2" maxlength="12" autocomplete="username"></label>' +
      (u ? '<label>当前密码<input name="current" required type="password" autocomplete="current-password"></label>' :
        '<label>找回码或临时重置码<input name="code" required maxlength="48" spellcheck="false" autocomplete="one-time-code"></label>') +
      '<label>新密码<input type="password" autocomplete="new-password" name="pass" required minlength="8" maxlength="80" placeholder="8–80 位，请使用独立密码"></label>' +
      '<label>确认新密码<input type="password" autocomplete="new-password" name="repeat" required maxlength="80"></label>' +
      '<p id="accountError" role="alert"></p><button type="submit" class="primary">设置新密码</button></form>' +
      button('accounts', '返回', 'secondary'));
    const form=$('#accountForm'), fields=form.elements, msg=$('#accountError'), submit=form.querySelector('button');
    fields.nickname.value=u ? u.name : initial;
    fields.nickname.readOnly=!!u;
    form.onsubmit=async e=>{
      e.preventDefault();
      if (submit.disabled) return;
      const pass=fields.pass.value, name=fields.nickname.value.trim();
      if (pass!==fields.repeat.value) { msg.textContent='两次输入的新密码不一致。'; return; }
      submit.disabled=true;
      msg.textContent='正在更新…';
      try {
        if (u) {
          await saving;
          await flush(u);
          const current=await credential(name,fields.current.value);
          if (current.key!==u.key) throw Error('当前密码不正确。');
        }
        const next=await credential(name,pass);
        if (!form.isConnected || state!=='help') return;
        const page=u ? await call(u,'change',{nextKey:next.key}) : await call(next,'reset',{code:fields.code.value});
        if (!form.isConnected || state!=='help') return;
        next.name=page.name;
        user=next;
        update();
        showCode(page.recovery);
      } catch(err) {msg.textContent=err.message;}
      finally {submit.disabled=false;}
    };
  }
  async function managerPage(u) {
    show('账号管理',close() + '<p>核对本人身份后再重置。停用会暂停登录和同步，已同步战绩保留。</p>' +
      '<div id="playerAdmin"></div><p id="adminMsg" role="status"></p><button id="adminMore" class="secondary">加载更多</button>' +
      button('accounts','返回个人战绩','secondary'));
    const list=$('#playerAdmin'), msg=$('#adminMsg'), more=$('#adminMore');
    let cursor=0;
    async function loadPlayers(){
      more.disabled=true;
      msg.textContent='正在读取账号…';
      try {
        const {players}=await call(u,'manage',{cursor});
        if (!list.isConnected || user!==u) return;
        msg.textContent='';
        for (const p of players) {
          cursor=p.id;
          const row=document.createElement('div'), label=document.createElement('span');
          label.textContent='#'+p.id+'　'+p.name;
          row.append(label);
          list.append(row);
          if (p.manager) { label.textContent+=' · 管理员'; continue; }
          const issue=document.createElement('button'), toggle=document.createElement('button');
          issue.textContent='重置密码';
          row.append(issue,toggle);
          function refresh(){
            toggle.textContent=p.disabled?'恢复':'停用';
            issue.disabled=!!p.disabled;
            toggle.disabled=false;
          }
          refresh();
          async function manage(reset) {
            if(!confirm(reset?'为 '+p.name+' 生成临时重置码？上次生成的临时码将失效。':toggle.textContent+'账号 '+p.name+'？'))return;
            issue.disabled=toggle.disabled=true;
            try {
              const reply=await call(u,'manage',reset?{id:p.id,issue:true}:{id:p.id,disabled:1-p.disabled});
              if(!list.isConnected||user!==u)return;
              if(reset)showCode(reply.code,p.name);
              else {p.disabled=1-p.disabled;msg.textContent=p.name+(p.disabled?' 已停用':' 已恢复');}
            } catch(e) {msg.textContent=e.message;}
            finally {refresh();}
          }
          issue.onclick=()=>manage(true);
          toggle.onclick=()=>manage(false);
        }
        more.hidden=players.length<50;
      } catch(e) {msg.textContent=e.message;}
      finally {more.disabled=false;}
    }
    more.onclick=loadPlayers;
    await loadPlayers();
  }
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
      (!signup ? '<button id="forgotPass" class="secondary">忘记密码</button>' : '') +
      button('back', '继续游客模式', 'secondary') +
      '<p>旧版本机账号未上传，请另行注册。请妥善保存注册后显示的找回码。</p>');
    const form = $('#accountForm');
    if (!signup) $('#forgotPass').onclick = () => resetPage(null, form.elements.nickname.value.trim());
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
        if(page.recovery) showCode(page.recovery);
        else historyPage(u, u.queue.length ? null : page);
      } catch (err) { msg.textContent = err.message; }
      finally { submit.disabled = false; }
    };
  }
  async function historyPage(u, page) {
    show('个人战绩',close() + '<h3 id="who"></h3><div id="cloudStats"></div><p id="syncState" role="status">正在同步…</p>' +
      '<div id="accountTools"><button id="managePlayers" hidden>账号管理</button><button id="changePass">修改密码</button>' +
      '<button id="newCode">生成找回码</button></div><div id="matchHistory"></div><button class="secondary" id="moreRecords" hidden>查看更多</button>' +
      button('accounts','刷新战绩','secondary') + button('logout','退出登录，切换游客','secondary'));
    $('#who').textContent = u.name;
    const list = $('#matchHistory'), status = $('#syncState'), more = $('#moreRecords');
    $('#changePass').onclick=()=>resetPage(u);
    $('#managePlayers').onclick=()=>managerPage(u);
    $('#newCode').onclick=async e=>{
      if(!confirm('生成后，原个人找回码将立即失效。继续吗？'))return;
      const btn=e.currentTarget;
      btn.disabled=true;
      try {
        const data=await call(u,'recovery');
        if (list.isConnected && user===u) showCode(data.recovery);
      } catch(err) { status.textContent=err.message; }
      finally {btn.disabled=false;}
    };
    function render(data) {

      if (!list.isConnected || user !== u) return;
      $('#managePlayers').hidden=!data.manager;
      $('#who').textContent=u.name+(data.manager?' · 管理员':'');
      $('#cloudStats').innerHTML = '<section class="stats"><div><b>' + Number(data.games) + '</b>场次</div><div><b>' +
        Number(data.wins) + '</b>胜场</div><div><b>' + Number(data.mvp) + '</b>金色 MVP</div><div><b>' + Number(data.silver || 0) + '</b>银色 MVP</div></section>';
      status.textContent = data.games ? '云端已同步 · 仅本人可见' : '还没有比赛记录，完成一场对战后再来看看。';
      for (const r of data.history) {
        const row = document.createElement('article'), title = document.createElement('strong'), detail = document.createElement('small');
        const result = r.mode === 'solo' ? '第 ' + r.rank + ' 名' : r.won ? '胜利' : '失利';
        title.textContent = result + (r.mvp ? ' · 金色 MVP' : r.silver ? ' · 银色 MVP' : '') + '　' + modes[r.mode] + ' · ' + arenas[r.arena].name;
        title.style.color = r.won ? '#d5ff38' : '#ffada4';
        detail.textContent = new Date(r.played).toLocaleString('zh-CN') + ' · ' + (r.online ? '联机' : '单机');
        row.append(title, document.createTextNode(POWERS[r.power].name + '　' + r.kills + ' 击败 / ' + r.deaths +
          ' 阵亡 / ' + r.assists + ' 助攻　' + r.damage + ' 伤害' + (r.mode === 'tower' ? ' · 攻城 ' + (r.siege || 0) + ' · 参与拆塔 ' + (r.towers || 0) : '')), detail);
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
  function record(won,mvp,silver) {
    const u=user, m=match, f=m.me;
    if (!u || running === m) return;
    running=m;
    const r={ uuid:hex(random(16)),played:Date.now(),arena:m.map,mode:m.mode,power:f.p,rank:m.rank,
      online:+m.online,won:+won,mvp:+mvp,silver:+silver,siege:Math.round(f.siegeDamage),towers:f.towerTakes,kills:f.kills,deaths:f.deaths,assists:f.assists,damage:Math.round(f.total) };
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
