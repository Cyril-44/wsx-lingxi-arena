'use strict';
// 本机档案仅在当前浏览器有效。凭据和昵称都不经过联机通道。
const localPlayers = (() => {
  const key = 'lx.localProfiles.v1';
  let user = null;
  const read = () => JSON.parse(localStorage.getItem(key) || '[]');
  const write = (rows) => localStorage.setItem(key, JSON.stringify(rows));
  const current = (rows) => rows.find((a) => a.id === user && !a.disabled);
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
  async function derive(pass, salt) {
    const encoder = new TextEncoder();
    const k = await crypto.subtle.importKey('raw', encoder.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({
      name: 'PBKDF2', salt: encoder.encode(salt), hash: 'SHA-256', iterations: 600000,
    }, k, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  function update() {
    let account;
    try { account = current(read()); } catch {}
    if (!account) user = null;
    const btn = $('#accountBtn');
    btn.textContent = account ? account.name : '游客 · 账号';
    btn.title = account ? '本机账号 · ' + account.name : '本机注册或登录';
  }
  function menu(signup = false) {
    state = 'help';
    const close = button('back', icon('cross') + '<span class="sr">返回</span>', 'close');
    let rows;
    try { rows = read(); } catch {
      return show('本机账号', close + '<p>无法读取本机存储，仍可作为游客游玩。</p>');
    }
    const me = current(rows);
    const privacy = '<p>账号和战绩只存于当前浏览器。清除网站数据会删除全部档案。管理员仅能管理本机账号。</p>';
    if (me) {
      show('本机档案', close + '<h3 id="who"></h3><section class="stats"><div><b>' + me.games +
        '</b>场次</div><div><b>' + me.wins + '</b>胜场</div><div><b>' + me.mvp +
        '</b>MVP</div></section><div id="members"></div>' + privacy + button('logout', '退出登录，切换游客', 'secondary'));
      $('#who').textContent = me.name + (me.admin ? ' · 本机管理员' : '');
      if (me.admin) {
        const list = $('#members');
        list.textContent = '账号管理';
        for (const other of rows) {
          const line = document.createElement('div');
          const name = document.createElement('span');
          name.textContent = other.name + ' · ' + other.games + ' 场';
          line.append(name);
          list.append(line);
          if (other.admin) continue;
          for (const action of ['toggle', 'delete']) {
            const b = document.createElement('button');
            b.textContent = action === 'delete' ? '删除' : other.disabled ? '启用' : '停用';
            b.onclick = () => {
              if (action === 'delete' && !confirm('永久删除 ' + other.name + ' 的本机账号和战绩？')) return;
              const latest = read(), target = latest.find((a) => a.id === other.id);
              if (!current(latest)?.admin || !target || target.admin) return menu();
              if (action === 'delete') latest.splice(latest.indexOf(target), 1);
              else target.disabled = !target.disabled;
              write(latest);
              menu();
            };
            line.append(b);
          }
        }
      }
      return;
    }
    signup = signup || !rows.length;
    show(signup ? '注册本机账号' : '登录本机账号', close + privacy +
      (!rows.length ? '<p><strong>首个注册账号将成为本机管理员。</strong></p>' : '') +
      '<form id="accountForm"><label>昵称<input name="nickname" required minlength="2" maxlength="12" placeholder="2–12 个汉字、字母或数字" autocomplete="username"></label>' +
      '<label>本机密码<input type="password" name="pass" minlength="8" maxlength="80" required placeholder="至少 8 位，请勿使用常用密码" autocomplete="' +
      (signup ? 'new-password' : 'current-password') + '"></label><p id="accountError" role="alert"></p>' +
      '<button type="submit" class="primary">' + (signup ? '注册并登录' : '登录') + '</button></form>' +
      (rows.length ? button(signup ? 'accounts' : 'register', signup ? '已有账号，去登录' : '注册新账号', 'secondary') : '') +
      button('back', '继续游客模式', 'secondary'));
    const form = $('#accountForm');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const msg = $('#accountError'), submit = form.querySelector('button');
      const name = form.elements.nickname.value.trim(), pass = form.elements.pass.value;
      if (!/^[一-鿿a-zA-Z0-9]{2,12}$/.test(name)) {
        msg.textContent = '昵称限 2–12 个汉字、字母或数字。';
        return;
      }
      const find = (rows) => rows.find((a) => a.name.toLowerCase() === name.toLowerCase());
      submit.disabled = true;
      try {
        const salt = signup ? random() : find(rows)?.salt || random();
        const proof = await derive(pass, salt);
        if (state !== 'help' || $('#accountForm') !== form) return;
        rows = read();
        let record = find(rows);
        if (signup) {
          if (record) return void (msg.textContent = '本机已有同名账号。');
          record = { id: random(), name, salt, proof, admin: !rows.length, games: 0, wins: 0, mvp: 0 };
          rows.push(record);
          write(rows);
        } else if (!record || record.disabled || record.proof !== proof) {
          msg.textContent = '昵称或密码错误，或账号已停用。';
          return;
        }
        user = record.id;
        update();
        menu();
      } catch {
        msg.textContent = '本机注册需要 HTTPS 和浏览器存储权限，可继续游客游玩。';
      } finally { submit.disabled = false; }
    };
  }
  function record(win, mvp) {
    if (!user) return;
    try {
      const rows = read(), me = current(rows);
      if (!me) return update();
      me.games++;
      if (win) me.wins++;
      if (mvp) me.mvp++;
      write(rows);
    } catch { update(); }
  }
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === key) {
      update();
      if (state === 'help' && $('#members')) menu();
    }
  });
  return { update, menu, record, logout() { user = null; update(); back(); } };
})();
