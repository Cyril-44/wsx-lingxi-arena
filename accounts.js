'use strict';
// 玩家密钥仅在当前页面使用。对局连接和房主都不会收到账号凭据。
const gameProfiles = (() => {
  const endpoint = 'https://lingxi-account-gateway.onrender.com/profile';
  // 只有核实运营方和 HTTPS 域名后才写入备用地址。禁止从链接、缓存或玩家输入加载地址。
  const backupEndpoint = '';
  let preferred=endpoint, nextCheck=0, checking;
  async function chooseEndpoint() {
    if (!backupEndpoint || navigator.onLine === false) return endpoint;
    if (Date.now() < nextCheck) return preferred;
    if (checking) return checking;
    // 用无账号信息的请求检查直连，不并行提交带凭据的请求。
    checking=(async()=>{
      const abort=new AbortController(), timeout=setTimeout(()=>abort.abort(),3500);
      try {
        const res=await fetch(endpoint,{method:'OPTIONS',credentials:'omit',referrerPolicy:'no-referrer',
          redirect:'error',signal:abort.signal});
        preferred=res.status===204 || res.status===429 ? endpoint : backupEndpoint;
      } catch { preferred=backupEndpoint; }
      finally { clearTimeout(timeout); }
      nextCheck=Date.now()+180000;
      return preferred;
    })();
    try { return await checking; } finally { checking=null; }
  }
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
    const aesKey = hex(bits.slice(32));
    const secret = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { name, key:hex(bits.slice(0,32)), aesKey, secret, queue:[], prefix:'lx.sync.' + name.toLowerCase() + '.' };
  }
  const nickname = raw => raw.trim().replace(/[Ａ-Ｚａ-ｚ０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0));
  async function call(u, action, data = {}) {
    const target = await chooseEndpoint();
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), target === endpoint ? 70000 : 70000);
    try {
      const res = await fetch(target, {method:'POST', redirect:'error', credentials:'omit', referrerPolicy:'no-referrer',
        body:JSON.stringify({action,name:u.name,key:u.key,...data}), signal:controller.signal, keepalive:action === 'save'});
      if (res.status === 429) throw Object.assign(Error('请求过于频繁，请稍后再试。'),{status:429});
      if (res.status >= 500 || res.status === 408) throw Error();
      const result = await res.json();
      if (!res.ok || result.error) throw Object.assign(new Error(result.error || '同步失败'), {status:res.status});
      if ((action === 'register' || action === 'history') && result.name?.toLowerCase() !== u.name.toLowerCase())
        throw Error();
      return result;
    } catch (e) {
      if (e.status) throw e;
      // 只有下一次请求会换线。改密、激活、管理等写入不能在结果未知时自动重放。
      if (backupEndpoint && navigator.onLine !== false) {
        preferred=target===endpoint ? backupEndpoint : endpoint;
        nextCheck=Date.now()+60000;
      }
      throw Object.assign(Error(navigator.onLine === false ? '当前已离线，请联网后再试。' :
        '账号服务连接中断，请检查网络后重试。若刚提交过注册，可用相同昵称和密码登录。'), {temporary:true});
    } finally { clearTimeout(timer); }
  }
  // 注册回包丢失时，先用刚才输入的凭据确认是否已经创建。避免重试后把成功注册误报成重名。
  async function enterAccount(u,signup,attached,notify) {
    const action = signup ? 'register' : 'history';
    try { return await call(u,action); }
    catch (error) {
      if (!error.temporary || !attached() || navigator.onLine === false) throw error;
      notify(signup ? '连接中断，正在确认注册结果…' : '连接中断，正在重新登录…');
      await new Promise(resolve => setTimeout(resolve,800));
      if (!attached()) throw error;
      if (!signup) return call(u,action);
      try { return await call(u,'history'); }
      catch (check) {
        if (!attached() || check.status === 429) throw check;
        if (check.temporary) throw error;
      }
      return call(u,action);
    }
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
  const sessionKey = 'lx.account.session.v1';
  async function restore() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(sessionKey) || sessionStorage.getItem(sessionKey) || 'null'); } catch {}
    if (!saved || typeof saved.name !== 'string' || !/^[0-9a-f]{64}$/.test(saved.key || '') ||
        !/^[0-9a-f]{64}$/.test(saved.aesKey || '')) return false;
    const btn = $('#accountBtn');
    if (btn) { btn.textContent = '正在恢复登录…'; btn.title = '正在验证账号会话'; }
    const secret = await crypto.subtle.importKey('raw',
      Uint8Array.from(saved.aesKey.match(/../g), x => parseInt(x,16)),
      'AES-GCM', false, ['encrypt','decrypt']);
    const u = {name:saved.name,key:saved.key,aesKey:saved.aesKey,secret,queue:[],
      prefix:'lx.sync.' + saved.name.toLowerCase() + '.'};
    let lastError;
    for (let attempt=0; attempt<3; attempt++) {
      try {
        const page = await call(u,'history');
        if (page.name?.toLowerCase() !== u.name.toLowerCase()) throw Object.assign(Error('账号校验失败'),{status:401});
        await recover(u);
        user = u;
        update();
        return true;
      } catch (e) {
        lastError = e;
        if (e.status === 401 || e.status === 403 || /账号校验失败/.test(e.message)) {
          try { sessionStorage.removeItem(sessionKey); localStorage.removeItem(sessionKey); } catch {}
          break;
        }
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
      }
    }
    if (btn) {
      btn.textContent = '恢复登录失败 · 点击重试';
      btn.title = lastError?.message || '账号服务暂时不可用';
      btn.onclick = async () => {
        btn.onclick = null;
        btn.textContent = '正在恢复登录…';
        const ok = await restore();
        if (!ok) { btn.textContent = '注册 / 登录'; btn.onclick = null; }
      };
    }
    return false;
  }
  function update() {
    const btn = $('#accountBtn');
    btn.textContent = user ? user.name + (user.queue.length ? ' ↑' : '') : '注册 / 登录';
    btn.title = user ? '个人比赛记录' : '注册或登录全站账号';
  }
  function close() { return button('back', icon('cross') + '<span class="sr">返回</span>', 'close'); }
  function showCode(code, target, created=false) {
    show(target ? '临时重置码' : created ? '注册成功 · 保存找回码' : '保存你的找回码', close() +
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
      const pass=fields.pass.value, name=nickname(fields.nickname.value);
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
        const page=u ? await call(u,'change',{nextKey:next.key}) : await call(next,'reset',{code:fields.code.value.trim()});
        if (!form.isConnected || state!=='help') return;
        next.name=page.name;
        user=next;
        save('hasAccount','1');
        update();
        showCode(page.recovery);
      } catch(err) {msg.textContent=err.message;}
      finally {submit.disabled=false;}
    };
  }
  const validName = name => /^[一-鿿a-zA-Z0-9]{2,12}$/.test(name);
  function batchEntries(rows) {
    const seen = new Set();
    return rows.map(({name:raw,pass}, i) => {
      const name = nickname(raw), label = '第 ' + (i+1) + ' 行';
      if (!validName(name)) throw Error(label+'昵称限 2–12 个汉字、字母或数字。');
      if (seen.has(name.toLowerCase())) throw Error(label+'昵称重复，请检查。');
      if (pass.length<8 || pass.length>80) throw Error(label+'密码需要 8–80 位。');
      seen.add(name.toLowerCase());
      return {name,pass};
    });
  }
  async function registerBatch(admin, entries, active, result) {
    const check = await call(admin,'manage',{cursor:0});
    if (!Array.isArray(check.players)) throw Error('无法确认管理员身份。');
    for (const {name,pass} of entries) {
      if (!active()) return;
      const player=await credential(name,pass);
      if (!active()) return;
      let created=true;
      try {
        await call(player,'register');
      } catch (e) {
        if (e.temporary) throw Error('未能确认「'+name+'」的结果，请先用刚才的账号密码尝试登录。');
        if (e.status!==409) throw e;
        created=false;
      }
      if (!active()) return;
      result(name,created);
    }
  }
  function batchPage(u) {
    show('创建账号', close() +
      '<p>每人一行，设置独立的游戏密码。创建后即可登录，已有账号会跳过。</p>' +
      '<form id="batchForm" autocomplete="off"><div id="batchRows"></div>' +
      '<button type="button" class="secondary" id="addPlayer">＋ 再加一人</button>' +
      '<button class="primary" type="submit">创建账号</button></form>' +
      '<p id="batchStatus" role="status"></p><div id="batchResults"></div>' +
      '<button id="backToPlayers" class="secondary">返回账号管理</button>');
    const form=$('#batchForm'), rows=$('#batchRows'), status=$('#batchStatus'), done=$('#backToPlayers');
    const active=()=>form.isConnected && state==='help' && user===u;
    done.onclick=()=>managerPage(u);
    function addRow() {
      const row=document.createElement('div');
      row.innerHTML='<label>游戏昵称<input autocomplete="off" placeholder="2–12 字" required></label>' +
        '<label>游戏密码<input type="password" autocomplete="new-password" placeholder="8–80 位" required></label>' +
        '<button type="button" aria-label="删除此行">×</button>';
      row.querySelector('button').onclick=()=>{row.remove(); if(!rows.childElementCount) addRow();};
      rows.append(row);
      return row;
    }
    addRow();
    $('#addPlayer').onclick=()=>addRow().querySelector('input').focus();
    form.onsubmit=async e=>{
      e.preventDefault();
      if (done.disabled) return;
      const items=[...rows.children];
      try {
        const entries=batchEntries(items.map(row=>{
          const [name,pass]=row.querySelectorAll('input');
          return {name:name.value,pass:pass.value};
        }));
        done.disabled=true;
        for (const el of form.elements) el.disabled=true;
        status.textContent='正在创建…';
        await registerBatch(u,entries,active,(name,created)=>{
          const row=items.shift();
          row.querySelector('input[type=password]').value='';
          row.remove();
          const item=document.createElement('div');
          item.textContent=name+(created?'　已创建，可直接登录':'　已存在，未修改密码');
          $('#batchResults').prepend(item);
        });
        if (active()) status.textContent='处理完成，请私下告知本人账号密码。';
      } catch(err) { if (active()) status.textContent=err.message; }
      finally {
        done.disabled=false;
        for (const el of form.elements) el.disabled=false;
        if (!rows.childElementCount) addRow();
      }
    };
  }
  async function managerPage(u) {
    show('账号管理',close() + '<p>核对本人身份后再重置。停用会暂停登录和同步，已同步战绩保留。</p>' +
      '<button id="batchCreate" class="primary" hidden>创建账号</button>' +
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
        if (!Array.isArray(players)) throw Error('无法确认管理员身份。');
        $('#batchCreate').hidden=false;
        $('#batchCreate').onclick=()=>batchPage(u);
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
  function menu(signup) {
    state = 'help';
    if (user) return historyPage(user);
    if (signup == null) signup = !pref('hasAccount','');
    const official = 'https://tpbl543.github.io/lingxi-arena/gh-pages/';
    if (location.origin !== new URL(official).origin || !window.crypto?.subtle) {
      const unsupported = location.origin === new URL(official).origin;
      show('游戏账号', close() +
        '<p>' + (unsupported ? '此浏览器不支持安全登录。请复制下方网址，在新版浏览器中打开。' :
          '本地文件和其他网址可以练习。注册、登录和同步战绩请使用正式游戏网址。') + '</p>' +
        '<a class="accountLink" href="'+official+'#register" target="_blank" rel="noopener noreferrer">打开正式注册页</a>' +
        '<a class="accountLink secondaryLink" href="'+official+'#login" target="_blank" rel="noopener noreferrer">已有账号，去登录</a>' +
        '<p class="gameAddress">'+official+'</p>' + button('back','返回大厅','secondary'));
      return;
    }
    if (signup === 'activate') return resetPage(null);
    show('游戏账号', close() +
      '<div id="accountTabs" role="group" aria-label="账号操作">' +
      '<button data-action="register">注册新账号</button><button data-action="login">登录</button></div>' +
      '<div id="betaSignup">' + groupInvite() + '<p>无法注册时，可加群联系群主申请账号。</p></div>' +
      '<form id="accountForm" novalidate><div class="accountLine"><label for="gameName">游戏昵称</label>' +
      '<button id="suggestName" type="button">随机昵称</button></div>' +
      '<input id="gameName" name="nickname" required placeholder="2–12 个汉字、字母或数字" autocomplete="username" autocapitalize="none" spellcheck="false">' +
      '<div class="accountLine"><label for="gamePass">游戏密码</label><button id="revealPass" type="button" aria-pressed="false">显示密码</button></div>' +
      '<input id="gamePass" type="password" name="pass" required placeholder="8–80 位，请使用独立密码">' +
      '<p id="accountError" role="alert"></p><button type="submit" class="primary"></button></form>' +
      '<button id="forgotPass" class="secondary">忘记密码</button><p id="accountNote"></p>' + button('back','继续游客模式','secondary'));
    const form = $('#accountForm'), fields = form.elements, msg = $('#accountError');
    const submit = form.querySelector('[type=submit]'), suggest = $('#suggestName'), reveal = $('#revealPass');
    const tabs = [...$('#accountTabs').querySelectorAll('button')];
    const attached = () => state === 'help' && form.isConnected;
    function toggle(next) {
      signup = next;
      msg.textContent = '';
      tabs.forEach((tab,i) => tab.setAttribute('aria-pressed', String((i === 0) === signup)));
      fields.pass.autocomplete = signup ? 'new-password' : 'current-password';
      submit.textContent = signup ? '注册并登录' : '登录';
      suggest.hidden = !signup;
      $('#forgotPass').hidden = signup;
      $('#betaSignup').hidden = !signup;
      $('#accountNote').textContent = signup
        ? '昵称全站唯一。注册后请保存找回码，换设备也能登录。'
        : '用注册时的昵称和密码登录。旧版本机账号请先注册全站账号。';
    }
    toggle(signup);
    tabs.forEach((tab,i) => tab.onclick = e => { e.stopPropagation(); toggle(i===0); });
    reveal.onclick = () => {
      const visible = fields.pass.type === 'password';
      fields.pass.type = visible ? 'text' : 'password';
      reveal.textContent = visible ? '隐藏密码' : '显示密码';
      reveal.setAttribute('aria-pressed', String(visible));
    };
    suggest.onclick = () => {
      const base = nickname(fields.nickname.value).replace(/[^一-鿿a-zA-Z0-9]/g,'').replace(/\d+$/,'').slice(0,6);
      fields.nickname.value = (base || '灵犀') + hex(random(3));
      msg.textContent = '';
      fields.pass.focus();
    };
    $('#forgotPass').onclick = () => resetPage(null,nickname(fields.nickname.value));
    form.onsubmit = async e => {
      e.preventDefault();
      if (submit.disabled) return;
      const name = nickname(fields.nickname.value), pass = fields.pass.value;
      fields.nickname.value = name;
      if (!validName(name)) {
        msg.textContent = '昵称限 2–12 个汉字、字母或数字。' + (signup ? '也可以点「随机昵称」。' : '');
        fields.nickname.focus();
        return;
      }
      if (pass.length < 8 || pass.length > 80) {
        msg.textContent = '密码需要 8–80 位，当前为 ' + pass.length + ' 位。';
        fields.pass.focus();
        return;
      }
      function busy(value) {
        for (const el of [...tabs, submit, suggest, $('#forgotPass')]) if(el) el.disabled = value;
        fields.pass.readOnly = fields.nickname.readOnly = value;
      }
      busy(true);
      msg.textContent = signup ? '正在注册…' : '正在登录…';
      const wakeHint = setTimeout(() => {
        if (attached()) msg.textContent = '服务器可能正在从休眠中唤醒，请稍候…首次连接可能需要几十秒。';
      }, 7000);
      try {
        const u = await credential(name, pass);
        if (!attached()) return;
        const page = await enterAccount(u,signup,attached,tip => {msg.textContent = tip;});
        if (!attached()) return;
        u.name = page.name;
        await recover(u);
        if (!attached()) return;
        user = u;
        try {
          const session = JSON.stringify({name:u.name,key:u.key,aesKey:u.aesKey});
          localStorage.setItem(sessionKey,session);
          sessionStorage.setItem(sessionKey,session);
        } catch {}
        save('hasAccount','1');
        update();
        if (page.recovery) showCode(page.recovery, null, signup);
        else if (signup) show('账号已确认', close() +
          '<p>登录成功。若未收到找回码，请进入个人战绩，点击「生成找回码」并妥善保存。</p>' + button('accounts','进入个人战绩'));
        else historyPage(u, u.queue.length ? null : page);
      } catch (err) {
        if (!attached()) return;
        const duplicate = signup && (err.status === 409 || /已被|已存在|重名|占用|已注册/.test(err.message));
        msg.textContent = duplicate ? '昵称已被使用。点「随机昵称」换一个，或切换到「登录」。' : err.message;
        if (duplicate) suggest.textContent = '换个随机昵称';
      } finally { clearTimeout(wakeHint); if (attached()) busy(false); }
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
  window.addEventListener('online', () => { nextCheck=0; if(user) saving=saving.then(()=>user && flush(user)).catch(()=>{}).finally(update); });
  return {update, menu, record, restore, logout(){user=null;running=null;try{sessionStorage.removeItem(sessionKey);localStorage.removeItem(sessionKey);}catch{}update();back();}};
})();
