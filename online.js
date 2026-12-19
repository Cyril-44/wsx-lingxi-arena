'use strict';
// 房主运行模拟。客端只上传控制输入，不发送本地头像、文件或自定文字。
const protocolPrefix = 'lxarena-v2-';
const randomCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (v) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v % 32],
  ).join('');
const onlineCards = () => CAST.map((entry, i) => ({ ...players[i], ...entry }));
const abilityLabel = (p) => CAST.find((v) => v.p === p)?.ability || POWERS[p].name;
const seatCount = (c) => (c.mode === 'solo' ? 8 : c.size * 2);
const validPower = (p) => Number.isInteger(p) && p >= 0 && p < POWERS.length;
function onlineMenu(invite = '') {
  state = 'room';
  const code = invite || (/^#room=[A-Z0-9]{8}$/.test(location.hash) ? location.hash.slice(6) : '');
  show(
    '联机房间',
    button('back', icon('cross'), 'close') +
      '<p>已选 <strong>' +
      abilityLabel(selected) +
      '</strong>　·　' +
      modeTitle(format, size) +
      '</p>' +
      button('create', '创建房间') +
      '<div class="joinRow"><input id="roomCode" maxlength="8" placeholder="输入 8 位房间码" aria-label="房间码" autocomplete="off"><button data-action="join">加入</button></div>' +
      '<p>把房间码发给好友，至少两人即可开局。空位由 AI 补齐。加入时使用你在大厅选择的能力。</p><p>仅与信任的朋友分享。直连时对方可能看到你的网络地址，房主退出会结束对局。</p><p id="netStatus" role="status"></p>',
  );
  $('#roomCode').value = code;
  $('#roomCode').onkeydown = (e) => {
    if (e.key === 'Enter') joinRoom();
  };
}
function joinRoom() {
  const code = $('#roomCode').value.toUpperCase().trim();
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    $('#netStatus').textContent = '请输入 8 位房间码';
    return;
  }
  connectRoom(code);
}
function closeRoom(finished = false) {
  if (!room) return;
  const r = room;
  room = null;
  clearTimeout(r.timer);
  clearInterval(r.watch);
  if (finished && r.host) setTimeout(() => r.peer?.destroy(), 750);
  else r.peer?.destroy();
}
function netFail(msg) {
  if (!room) return;
  closeRoom();
  clearInput();
  state = 'room';
  match = null;
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  show(
    '联机提示',
    '<p id="netProblem" role="alert"></p>' +
      button('online', '重新连接') +
      button('back', '返回大厅', 'secondary'),
  );
  $('#netProblem').textContent = msg;
}
function transmit(c, message) {
  if (!c?.open) return;
  const json = typeof message === 'string' ? message : JSON.stringify(message);
  try {
    c.send(json);
  } catch {
    c.close();
  }
}
function validConfig(c) {
  return (
    c &&
    ['solo', 'tower', 'bomb'].includes(c.mode) &&
    [3, 5].includes(c.size) &&
    Number.isInteger(c.level) &&
    LEVELS[c.level] &&
    Array.isArray(c.seats) &&
    c.seats.length === seatCount(c) &&
    c.seats.every((s) => s === null || validPower(s?.p))
  );
}
function connectRoom(code, attempt = 0) {
  closeRoom();
  const host = !code;
  const config = { mode: format, size, level: difficulty, online: true };
  config.seats = Array(seatCount(config)).fill(null);
  config.seats[0] = { p: selected };
  const r = (room = {
    host,
    slot: 0,
    config,
    code: code || randomCode(),
    links: new Map(),
    inputs: {},
    active: false,
    stamp: 0,
    lastSeen: performance.now(),
  });
  state = 'room';
  show(
    '联机房间',
    '<p role="status">' +
      (attempt ? '重新连接中…' : host ? '正在创建房间…' : '正在加入房间…') +
      '</p>' +
      button('back', '取消', 'secondary'),
  );
  if (!window.Peer || !window.RTCPeerConnection)
    return netFail('浏览器未开启 WebRTC，请尝试新版 Chrome、Edge 或 Firefox。');
  const retry = () => {
    if (room !== r) return;
    if (!r.ready && attempt < 2) {
      closeRoom();
      const marker = (room = {});
      marker.timer = setTimeout(() => {
        if (room === marker) connectRoom(code, attempt + 1);
      }, 850);
    } else if (!r.active) netFail('无法连接房间服务。请检查网络后重试。');
  };
  let peer;
  try {
    peer = r.peer = new Peer(protocolPrefix + (host ? r.code : 'guest-' + randomCode() + randomCode()), {
      secure: true,
    });
  } catch {
    return netFail('当前浏览器无法建立联机连接。');
  }
  r.timer = setTimeout(() => {
    if (room === r) netFail('连接超时。请核对房间码，或换一个允许 WebRTC 连接的网络。');
  }, 22000);
  peer.on('error', (e) => {
    if (room !== r || r.active) return;
    if (e.type === 'peer-unavailable') return netFail('房间不存在或已关闭，请核对房间码。');
    if (e.type === 'network' || e.type === 'socket-error' || e.type === 'unavailable-id') retry();
    else if (!host || !r.ready) netFail('连接出错，请重试或更换网络。');
  });
  peer.on('open', () => {
    if (room !== r) return;
    if (host) {
      r.ready = true;
      clearTimeout(r.timer);
      showSeats();
    } else
      attach(
        peer.connect(protocolPrefix + code, {
          serialization: 'raw',
          reliable: true,
          metadata: { p: selected },
        }),
        r,
      );
  });
  peer.on('connection', (c) => {
    if (room !== r || !host || !validPower(c.metadata?.p) || c.serialization !== 'raw') {
      c.close();
      return;
    }
    attach(c, r);
  });
  peer.on('disconnected', () => {
    if (room !== r || !r.ready || r.active) return;
    if (host) netFail('房间服务连接已中断，请重新建房。');
  });
  r.watch = setInterval(() => {
    if (r !== room || !r.active) return;
    const now = performance.now();
    if (!host && now - r.lastSeen > 14000) netFail('房主连接中断。');
    if (host) for (const [c] of r.links) if (now - c.lastSeen > 14000) c.close();
  }, 2000);
}
function attach(c, r) {
  c.on('open', () => {
    if (room !== r) {
      c.close();
      return;
    }
    c.lastSeen = performance.now();
    if (!r.host) {
      r.server = c;
      return;
    }
    const slot = r.config.seats.indexOf(null);
    if (r.active || slot < 0) {
      transmit(c, { type: 'refuse', busy: r.active });
      setTimeout(() => c.close(), 450);
      return;
    }
    r.links.set(c, slot);
    r.config.seats[slot] = { p: c.metadata.p };
    reportSeats();
  });
  c.on('data', (raw) => {
    if (room !== r || typeof raw !== 'string' || raw.length > (r.host ? 1024 : 180000)) return;
    try {
      const m = JSON.parse(raw);
      if (r.host) {
        const i = r.links.get(c);
        if (!i) return;
        c.lastSeen = performance.now();
        if (!r.active && m.type === 'swap') {
          const j = r.config.seats.findIndex((v, j) => !v && j % 2 !== i % 2);
          if (j > 0) {
            r.config.seats[j] = r.config.seats[i];
            r.config.seats[i] = null;
            r.links.set(c, j);
            reportSeats();
          }
        }
        if (r.active && m.type === 'input') r.inputs[i] = cleanInput(m, r.inputs[i], c.lastSeen);
      } else {
        if (m.type === 'refuse') return netFail(m.busy ? '对局已经开始。' : '房间已满。');
        if (
          m.type === 'roster' &&
          !r.active &&
          validConfig(m.config) &&
          Number.isInteger(m.slot) &&
          m.slot > 0 &&
          m.config.seats[m.slot]?.p === selected
        ) {
          clearTimeout(r.timer);
          r.ready = true;
          r.config = m.config;
          r.slot = m.slot;
          showSeats();
        }
        if (m.type === 'begin' && r.ready && !r.active) {
          r.active = true;
          r.lastSeen = performance.now();
          start({ ...r.config, online: true });
        }
        if (m.type === 'frame' && r.active) {
          readWorld(m);
          r.lastSeen = performance.now();
        }
      }
    } catch {
      if (!r.host) netFail('收到的对局数据有误，请重新连接。');
    }
  });
  c.on('error', () => c.close());
  c.on('close', () => {
    if (room !== r) return;
    if (!r.host) {
      if (!match?.rank) netFail('与房主的连接已关闭。');
      return;
    }
    const i = r.links.get(c);
    if (!i) return;
    r.links.delete(c);
    delete r.inputs[i];
    r.config.seats[i] = null;
    if (r.active) {
      const f = match.fighters[i];
      f.human = false;
      f.sprint = false;
      f.interact = false;
      f.name = 'AI·' + abilityLabel(f.p);
      match.hint('P' + (i + 1) + ' 离开 · AI 接管');
    } else reportSeats();
  });
}
function reportSeats() {
  for (const [c, slot] of room.links) transmit(c, { type: 'roster', slot, config: room.config });
  showSeats();
}
function showSeats() {
  const r = room,
    conf = r.config,
    solo = conf.mode === 'solo',
    count = conf.seats.filter(Boolean).length;
  const list = conf.seats
    .map(
      (o, i) =>
        '<div class="seat ' +
        (i === r.slot ? 'current' : '') +
        '"><span style="color:' +
        (solo ? WHITE : TEAM_COLORS[i % 2]) +
        '">' +
        (solo ? 'P' + (i + 1) : (i % 2 ? '红' : '蓝') + ' · P' + (i + 1)) +
        '</span><b>' +
        (o ? abilityLabel(o.p) : 'AI 补位') +
        '</b><small>' +
        (i === r.slot ? '你' : i === 0 ? '房主' : o ? '已就位' : '空位') +
        '</small></div>',
    )
    .join('');
  show(
    '联机房间',
    button('back', icon('cross'), 'close') +
      '<div class="invite"><strong>' +
      r.code +
      '</strong><button data-action="copy">复制邀请</button></div><p>' +
      modeTitle(conf.mode, conf.size) +
      '　·　' +
      LEVELS[conf.level].name +
      '　·　' +
      count +
      ' / ' +
      conf.seats.length +
      ' 真人</p><div class="seats">' +
      list +
      '</div>' +
      (r.host
        ? button('launch', count > 1 ? '全员开战' : '等待好友加入')
        : solo
          ? ''
          : button('switchTeam', '切换阵营', 'secondary')) +
      '<p id="netStatus" role="status">' +
      (r.host ? '房主请保持此页面在前台。' : '已就位，等待房主开始。') +
      '</p>',
  );
  const launch = $('[data-action=launch]');
  if (launch) launch.disabled = count < 2;
  const swap = $('[data-action=switchTeam]');
  if (swap) swap.disabled = !conf.seats.some((s, i) => !s && i % 2 !== r.slot % 2);
}
function switchTeam() {
  if (room && !room.host && !room.active) transmit(room.server, { type: 'swap' });
}
async function copyRoom() {
  const text = location.protocol.startsWith('http')
    ? location.href.split('#')[0] + '#room=' + room.code
    : room.code;
  const status = $('#netStatus');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = '已复制，发给好友即可。';
  } catch {
    status.textContent = text;
  }
}
function launchRoom() {
  if (!room?.host || !room.links.size || room.active) return;
  room.active = true;
  for (const [c] of room.links) {
    c.lastSeen = performance.now();
    transmit(c, { type: 'begin' });
  }
  start(room.config);
}
function cleanInput(m, previous, now) {
  const number = (v, limit) => (Number.isFinite(v) ? clamp(v, -limit, limit) : 0);
  const point = (p) => (p ? { x: number(p.x, 3200), y: number(p.y, 3200) } : null);
  const input = {
    stamp: now,
    attack: !!m.attack,
    sprint: !!m.sprint,
    interact: !!m.interact,
    mx: number(m.mx, 1),
    my: number(m.my, 1),
    aim: point(m.aim),
    keys: previous?.keys || [],
    casts: previous?.casts || {},
  };
  if (Array.isArray(m.keys))
    for (const k of m.keys)
      if (['q', 'e', 'r', 't', ' '].includes(k) && !input.keys.includes(k)) {
        input.keys.push(k);
        input.casts[k] = point(m.casts?.[k]);
      }
  return input;
}
function sendControls(input, now) {
  if (now - room.stamp < 33 && !input.keys.length) return;
  room.stamp = now;
  transmit(room.server, { type: 'input', ...input });
}
function peerInputs(now) {
  const inputs = {};
  for (const [id, v] of Object.entries(room.inputs)) {
    if (now - v.stamp < 350) inputs[id] = { ...v };
    v.keys = [];
    v.casts = {};
  }
  return inputs;
}
// 可见状态按固定字段排序，跳过 AI 决策、历史队列和循环引用。
const fighterFields =
  'x y vx vy p hp max charge energy angle kills deaths total dead stock level combo respawn action ultTime human'
    .split(' ')
    .concat(timers);
const worldFields =
  'time radius score timer round pauseRound roundWinner reason attacking bomb winner wave'.split(' ');
function encodeWorld(b, clock) {
  const state = {};
  for (const k of worldFields) state[k] = b[k];
  const people = b.fighters.map((f) => [
    ...fighterFields.map((k) => f[k]),
    ...f.cd,
    f.history[0]?.x,
    f.history[0]?.y,
  ]);
  const shots = b.shots.map((s) => [s.x, s.y, s.vx, s.vy, s.r, s.color]);
  const fx = b.fx
    .slice(-46)
    .map(({ type, x, y, r, color, life, d, msg, dx, to }) => ({
      type,
      x,
      y,
      r,
      color,
      life,
      d,
      msg,
      dx,
      to: to && { x: to.x, y: to.y },
    }));
  const fields = b.fields.map(({ f, ...z }) => z);
  const blocks = b.blocks
    .filter((o) => o.hp)
    .map((o) => [o.x, o.y, o.w, o.h, o.type, o.hp, o.max, o.style, o.flash]);
  return JSON.stringify(
    {
      type: 'frame',
      clock,
      state,
      people,
      shots,
      fx,
      blocks,
      fields,
      items: b.items,
      news: b.news,
      towers: b.towers,
      minions: b.minions,
      result: b.rank ? b.fighters.map((f) => (b.teamGame ? (b.winner === f.team ? 1 : 2) : f.rank)) : null,
    },
    (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v),
  );
}
function sendWorld(now) {
  if (!room.links.size || (!match.rank && now - room.stamp < 60)) return;
  room.stamp = now;
  const data = encodeWorld(match, clock);
  for (const [c] of room.links) if (match.rank || c.dataChannel.bufferedAmount < 64000) transmit(c, data);
}
function readWorld(m) {
  const b = match;
  if (
    !Array.isArray(m.people) ||
    m.people.length !== b.fighters.length ||
    !Number.isFinite(m.state?.time) ||
    !Array.isArray(m.state.score)
  )
    throw Error();
  if (b.mode === 'bomb' && m.state.bomb?.owner != null && !b.fighters[m.state.bomb.owner]) throw Error();
  for (const k of worldFields) b[k] = m.state[k];
  clock = m.clock;
  const cards = onlineCards();
  const oldUlt = b.me.ultTime,
    oldHP = b.me.hp,
    oldAttack = b.me.attack;
  m.people.forEach((values, id) => {
    const f = b.fighters[id],
      n = fighterFields.length;
    const prev = { x: f.x, y: f.y };
    fighterFields.forEach((k, i) => (f[k] = values[i]));
    if (
      !validPower(f.p) ||
      !Number.isSafeInteger(f.kills) ||
      !Number.isSafeInteger(f.deaths) ||
      !Number.isFinite(f.total)
    )
      throw Error();
    f.cd = values.slice(n, n + 3);
    f.history = values[n + 3] == null ? [] : [{ x: values[n + 3], y: values[n + 4] }];
    f.profile = cards.find((c) => c.p === f.p);
    f.color = f.profile?.color || POWERS[f.p].color;
    f.name = (f.human ? 'P' + (id + 1) : 'AI') + '·' + abilityLabel(f.p);
    f.aim = { x: f.x, y: f.y };
    f.from = distance(prev, f) < 100 ? prev : null;
    f.to = { x: f.x, y: f.y };
  });
  b.shots = m.shots.map(([x, y, vx, vy, r, color]) => ({ x, y, vx, vy, r, color }));
  b.blocks = m.blocks.map(([x, y, w, h, type, hp, max, style, flash]) => ({
    x,
    y,
    w,
    h,
    type,
    hp,
    max,
    style,
    flash,
  }));
  for (const k of ['fx', 'fields', 'items', 'news', 'towers', 'minions']) b[k] = m[k];
  if (b.me.ultTime != null && oldUlt !== b.me.ultTime && b.me.profile)
    b.special = { profile: b.me.profile, title: b.me.profile.ability, time: b.time };
  if (b.me.hp < oldHP) beep('hit');
  else if (b.me.attack > oldAttack) beep('shot');
  if (m.result) {
    if (
      !Array.isArray(m.result) ||
      m.result.length !== b.fighters.length ||
      m.result.some((n) => !Number.isInteger(n) || n < 1 || n > b.fighters.length)
    )
      throw Error();
    b.rank = m.result[room.slot];
    for (const f of b.fighters) f.rank = m.result[f.id];
  }
}
function smoothGuests(now) {
  const t = clamp((now - room.lastSeen) / 60, 0, 1);
  for (const f of match.fighters)
    if (f.from) for (const k of ['x', 'y']) f[k] = f.from[k] + (f.to[k] - f.from[k]) * t;
  match.me.aim = aimPoint() || match.autoAim(match.me);
  match.me.angle = angle(match.me, match.me.aim);
}
