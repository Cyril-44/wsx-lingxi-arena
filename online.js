'use strict';
// 房主运行模拟。自定头像和角色名仅在本机使用。
const protocolPrefix = 'lxarena-v7-';
const randomCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (v) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v % 32],
  ).join('');
// 保留 PeerJS 自带的直连和 UDP 中继，同时尝试同一组 TURN 服务器的 TCP 端口。
function createPeer(id) {
  const defaults = window.peerjs?.util.defaultConfig;
  if (!defaults) return new Peer(id, { secure: true });
  const iceServers = defaults.iceServers.map((server) => {
    const urls = [server.urls].flat();
    const tcp = urls.filter((url) => /^turn:[^?]+$/.test(url)).map((url) => url + '?transport=tcp');
    return tcp.length ? { ...server, urls: urls.concat(tcp) } : server;
  });
  iceServers.push({ urls: 'stun:stun.cloudflare.com:3478' });
  return new Peer(id, { secure: true, config: { ...defaults, iceServers } });
}
const onlineCards = () => CAST.map((entry, i) => ({ ...players[i], ...entry }));
const abilityLabel = (p) => CAST.find((v) => v.p === p)?.ability || POWERS[p].name;
const seatCount = (c) => (c.mode === 'solo' ? 8 : c.size * 2);
const validPower = (p) => Number.isInteger(p) && p >= 0 && p < POWERS.length;
function validMinimum(n, config) {
  return Number.isInteger(n) && n >= 2 && n <= seatCount(config);
}
function quickMenu() {
  const capacity = seatCount({ mode: format, size });
  const options = Array.from({ length: capacity - 1 }, (_, i) =>
    '<option value="' + (i + 2) + '">' + (i + 2) + ' 人' + (i + 2 === capacity ? ' · 全真人' : '') + '</option>',
  ).join('');
  state = 'room';
  show(
    '快速匹配',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<p><strong>' + modeTitle(format, size) + '</strong>　·　优先选择' + abilityLabel(selected) + '</p>' +
      '<label class="minimum">开局最低真人数<select id="minimum">' + options + '</select></label>' +
      '<p>匹配相同玩法和队伍规模的玩家。人数达到全房设置的最高值后，倒计时 15 秒自动开战。空位由 AI 补齐，地图和难度跟随房主。</p>' +
      '<p>你将通过 WebRTC 与陌生人直连，对方可能看到你的网络地址。聊天全房可见，请勿透露个人信息。房主退出会结束对局。</p>' +
      button('match', '开始匹配') + button('back', '返回大厅', 'secondary'),
  );
  const key = queueKey(format, size);
  const saved = Number(pref(key, 2));
  $('#minimum').value = validMinimum(saved, { mode: format, size }) ? saved : 2;
  $('#minimum').onchange = (e) => save(key, e.target.value);
}
// 每种玩法共用一个等待中的 Peer ID，开战时释放，已有数据通道继续传输。
function queueKey(mode, size) {
  return 'queue-' + mode + (mode === 'solo' ? '' : '-' + size);
}
const pickTime = 15000;
function refreshMinimum(r, now) {
  const min = Math.max(r.minimum, ...Array.from(r.links.keys(), (c) => c.minimum));
  r.config.minimum = min;
  if (r.links.size + 1 < min) {
    if (r.deadline) r.waitSince = now;
    r.deadline = 0;
  } else if (!r.deadline) r.deadline = now + pickTime;
}
function updateQueue(r) {
  if (r !== room || r.active || !r.ready) return;
  const now = performance.now();
  const status = $('#queueStatus');
  if (!r.deadline) {
    const needed = r.config.minimum - r.config.seats.filter(Boolean).length;
    status.textContent = '还差 ' + needed + ' 人 · ' + Math.floor((now - r.waitSince) / 1000) + ' 秒';
    return;
  }
  const left = Math.ceil((r.deadline - now) / 1000);
  status.textContent = left > 0 ? left + ' 秒后自动开战' : '准备开战…';
  if (left > 0 || !r.host) return;
  // 未选的真人随机分配剩余能力，最后一次同步先于 begin 送达。
  const free = POWERS.map((_, p) => p).filter((p) => !r.config.seats.some((s) => s?.p === p));
  for (const s of r.config.seats)
    if (s && s.p === null) s.p = free.splice(Math.floor(Math.random() * free.length), 1)[0];
  sendRoster(r, 0);
  launchRoom();
}

const chatInterval = 800;
function cleanChat(value) {
  if (typeof value !== 'string' || value.length > 80) return '';
  return value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
}
function displayChat(r, slot, text) {
  if (r.muted && slot !== r.slot) return;
  const log = $('#chatLog');
  const row = document.createElement('div');
  const sender = document.createElement('b');
  sender.textContent = (slot === r.slot ? '你 · ' : '') + 'P' + (slot + 1);
  sender.style.color = r.config.mode === 'solo' ? WHITE : TEAM_COLORS[slot % 2];
  row.append(sender, document.createTextNode(text));
  log.append(row);
  if (log.childElementCount > 40) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if ($('#chat').hidden) $('#chatToggle').classList.add('unread');
}
function relayChat(r, sender, slot, value) {
  const text = cleanChat(value);
  const now = performance.now();
  if (!text || now - (sender.lastChat ?? -Infinity) < chatInterval) return;
  sender.lastChat = now;
  displayChat(r, slot, text);
  for (const [c] of r.links) transmit(c, { type: 'chat', slot, text });
}
function toggleChat(open) {
  clearInput();
  $('#chat').hidden = !open;
  $('#chatToggle').setAttribute('aria-expanded', open);
  if (open) {
    $('#chatToggle').classList.remove('unread');
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    $('#chatInput').focus();
  } else if ($('#game').contains(document.activeElement)) document.activeElement.blur();
}
function bindChat() {
  $('#muteChat').onclick = () => {
    room.muted = !room.muted;
    $('#muteChat').setAttribute('aria-pressed', room.muted);
    $('#muteChat').textContent = room.muted ? '恢复消息' : '屏蔽消息';
    if (room.muted) $('#chatLog').textContent = '';
  };
  $('#chatForm').onsubmit = (event) => {
    event.preventDefault();
    const input = $('#chatInput');
    const text = cleanChat(input.value);
    if (!room?.ready || !text) return;
    if (performance.now() - (room.lastSent ?? -Infinity) < chatInterval) {
      input.setCustomValidity('发送太快，请稍后再试');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    room.lastSent = performance.now();
    if (room.host) relayChat(room, room, 0, text);
    else transmit(room.server, { type: 'chat', text });
    input.value = '';
    input.focus();
  };
}

function onlineMenu(invite = '') {
  state = 'room';
  const code = invite || (/^#room=[A-Z0-9]{8}$/.test(location.hash) ? location.hash.slice(6) : '');
  show(
    '联机房间',
    button('back', icon('cross'), 'close') +
      '<p>创建房间　·　' +
      modeTitle(format, size) + ' · ' + mapLabel() +
      '</p>' +
      button('create', '创建房间') +
      '<div class="joinRow"><input id="roomCode" maxlength="8" placeholder="输入 8 位房间码" aria-label="房间码" autocomplete="off"><button data-action="join">加入</button></div>' +
      '<p>把房间码发给好友，至少两人即可开局。进房后自由选人，开战时由 AI 补齐空位。</p><p>仅与信任的朋友分享。直连时对方可能看到你的网络地址，房主退出会结束对局。</p><p id="netStatus" role="status"></p>',
  );
  $('#roomCode').value = code;
  $('#roomCode').onpaste = (e) => {
    const pasted = e.clipboardData?.getData('text').trim().match(/(?:^|#room=)([a-z0-9]{8})$/i);
    if (!pasted) return;
    e.preventDefault();
    $('#roomCode').value = pasted[1].toUpperCase();
  };
  $('#roomCode').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) joinRoom();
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
  clearTimeout(r.reconnect);
  clearInterval(r.watch);
  clearInterval(r.countdown);
  $('#game').append($('#chat'));
  $('#chat').hidden = $('#chatToggle').hidden = true;
  $('#chatToggle').classList.remove('unread');
  $('#chatInput').value = '';
  $('#chatLog').textContent = '';
  $('#muteChat').setAttribute('aria-pressed', false);
  $('#muteChat').textContent = '屏蔽消息';
  if (finished && r.host) setTimeout(() => r.peer?.destroy(), 750);
  else r.peer?.destroy();
}
function netFail(msg) {
  if (!room) return;
  const quick = room.quick;
  const code = !quick && !room.host ? room.code : '';
  closeRoom();
  clearInput();
  state = 'room';
  match = null;
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  show(
    '联机提示',
    '<p id="netProblem" role="alert"></p>' +
      (quick ? button('quick', '重新匹配') : button('online', '重新连接')) +
      button('back', '返回大厅', 'secondary'),
  );
  $('#netProblem').textContent = msg;
  if (code) modal.querySelector('[data-action=online]').dataset.invite = code;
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
// null 表示空位，{p: null} 表示已经入房、尚未选人。
function canLaunch(config) {
  const people = config.seats.filter(Boolean);
  return people.length >= (config.minimum ?? 2) && people.every((s) => validPower(s.p));
}
function claimPower(config, slot, p) {
  if (!config.seats[slot] || !validPower(p)) return false;
  if (config.seats.some((s, i) => i !== slot && s?.p === p)) return false;
  config.seats[slot].p = p;
  return true;
}
function validConfig(c) {
  const picks = new Set();
  return (
    c &&
    ['solo', 'tower', 'bomb'].includes(c.mode) &&
    [3, 5].includes(c.size) &&
    Number.isInteger(c.map) && !!arenas[c.map] &&
    Number.isInteger(c.level) &&
    LEVELS[c.level] &&
    Array.isArray(c.seats) &&
    c.seats.length === seatCount(c) &&
    (c.minimum === undefined || validMinimum(c.minimum, c)) &&
    !!c.seats[0] &&
    c.seats.every((s) => {
      if (s === null || s?.p === null) return true;
      if (!validPower(s?.p) || picks.has(s.p)) return false;
      picks.add(s.p);
      return true;
    })
  );
}
function connectRoom(code = '', attempt = 0, minimum = null) {
  const quick = minimum !== null;
  closeRoom();
  const host = !code;
  const config = { mode: format, size, level: difficulty, map: resolveMap(), online: true };
  config.seats = Array(seatCount(config)).fill(null);
  config.seats[0] = { p: quick ? selected : null };
  const r = (room = {
    host,
    quick,
    minimum,
    waitSince: performance.now(),
    slot: 0,
    config,
    code: quick ? queueKey(format, size) : code || randomCode(),
    links: new Map(),
    inputs: {},
    active: false,
    stamp: 0,
    lastSeen: performance.now(),
  });
  state = 'room';
  show(
    quick ? '快速匹配' : '联机房间',
    '<p role="status" id="netProgress">' +
      (attempt ? '第 ' + attempt + ' 次重试连接…' : quick ? '正在寻找对手…' : host ? '正在创建房间…' : '正在加入房间…') +
      '</p>' +
      button('back', '取消', 'secondary'),
  );
  if (!window.Peer || !window.RTCPeerConnection)
    return netFail('浏览器未开启 WebRTC，请尝试新版 Chrome、Edge 或 Firefox。');
  const retry = (delay = 850) => {
    if (room !== r) return;
    if ((quick || !r.ready) && attempt < 3) {
      closeRoom();
      const marker = (room = { quick, minimum });
      show(quick ? '快速匹配' : '联机房间',
        '<p role="status">' + (quick ? '正在重新匹配…' : '正在重新连接…') + '</p>' +
        button('back', '取消', 'secondary'));
      marker.timer = setTimeout(() => {
        if (room === marker) connectRoom(quick ? '' : code, attempt + 1, minimum);
      }, delay);
    } else if (!r.active) netFail('无法连接房间服务。请检查网络后重试。');
  };
  r.retry = retry;
  let peer;
  try {
    peer = r.peer = createPeer(protocolPrefix + (host ? r.code : 'guest-' + randomCode() + randomCode()));
  } catch {
    return netFail('当前浏览器无法建立联机连接。');
  }
  r.timer = setTimeout(() => {
    if (room !== r) return;
    if (attempt < 2) return retry();
    netFail(peer.open
      ? '已连接房间服务，但无法建立玩家间的 WebRTC 通道。请双方刷新到同一版本，或切换网络后重试。'
      : '连接房间服务超时，请检查网络后重试。');
  }, attempt === 0 ? 9000 : 13000);
  peer.on('error', (e) => {
    if (room !== r || r.active) return;
    // 信令短暂中断时保留已建立的数据通道，交给 disconnected 处理。
    if (r.ready && ['network', 'socket-error', 'socket-closed', 'peer-unavailable'].includes(e.type)) return;
    if (quick && host && !r.ready && e.type === 'unavailable-id')
      return connectRoom(r.code, attempt, minimum);
    if (e.type === 'peer-unavailable' && (quick || !attempt)) return retry();
    if (!r.ready && e.type === 'webrtc') return retry();
    if (e.type === 'peer-unavailable') return netFail('房间不存在或已关闭，请核对房间码。');
    if (e.type === 'network' || e.type === 'socket-error' || e.type === 'unavailable-id') retry();
    else if (!host || !r.ready) netFail('连接出错，请重试或更换网络。');
  });
  peer.on('open', () => {
    if (room !== r) return;
    if (host) {
      r.ready = true;
      r.reconnects = 0;
      clearTimeout(r.timer);
      reportSeats();
    } else {
      $('#netProgress').textContent = '正在与房主建立 WebRTC 连接…';
      attach(
        peer.connect(protocolPrefix + code, {
          serialization: 'raw',
          metadata: quick ? { p: selected, minimum } : {},
          reliable: true,
        }),
        r,
      );
    }
  });
  peer.on('connection', (c) => {
    if (room !== r || !host || c.serialization !== 'raw') {
      c.close();
      return;
    }
    attach(c, r);
  });
  peer.on('disconnected', () => {
    if (room !== r || r.active) return;
    if (!r.ready) return retry();
    if (!host) return;
    if (++r.reconnects > 3 || peer.destroyed) {
      if (quick) return retry();
      return netFail('房间服务连接已中断，请重新建房。');
    }
    $('#netStatus').textContent = '正在恢复房间服务…';
    r.reconnect = setTimeout(() => {
      if (room !== r || r.active || !peer.disconnected) return;
      try {
        peer.reconnect();
      } catch {
        retry();
      }
    }, 1000 * r.reconnects);
  });
  r.watch = setInterval(() => {
    if (r !== room) return;
    if (!r.active) {
      if (!host && r.server?.open && !r.ready) transmit(r.server, { type: 'sync' });
      if (!host && quick && r.deadline && performance.now() > r.deadline + 7000) retry();
      return;
    }
    const now = performance.now();
    if (!host && now - r.lastSeen > 14000) netFail('房主连接中断。');
    if (host) for (const [c] of r.links) if (now - c.lastSeen > 14000) c.close();
  }, 2000);
}
// 用游戏数据通道往返测时，不依赖两台设备的系统时钟一致。
function measurePing(r, now) {
  const links = r.host ? r.links.keys() : [r.server];
  let worst = null;
  for (const c of links) {
    if (!c?.open) continue;
    if (c.pingAt != null && now - c.pingAt < 5000) worst = Math.max(worst ?? 0, c.rtt);
    if (c.pendingPing != null && now - c.pendingPing < 3000) continue;
    if (now - (c.lastProbe ?? -Infinity) < 1000 || c.dataChannel?.bufferedAmount > 8192) continue;
    c.pendingPing = c.lastProbe = now;
    transmit(c, { type: 'ping', stamp: now });
  }
  return worst;
}
function handlePing(c, m, now) {
  if (!Number.isFinite(m.stamp)) return;
  if (m.type === 'ping' && now - (c.lastPong ?? -Infinity) >= 250) {
    c.lastPong = now;
    transmit(c, { type: 'pong', stamp: m.stamp });
  } else if (m.type === 'pong' && m.stamp === c.pendingPing) {
    c.pendingPing = null;
    if (now < m.stamp || now - m.stamp > 3000) return;
    c.pingAt = now;
    c.rtt = Math.round(now - m.stamp);
  }
}
function attach(c, r) {
  c.on('open', () => {
    if (room !== r || (r.quick && r.active)) {
      c.close();
      return;
    }
    c.lastSeen = performance.now();
    if (!r.host) {
      r.server = c;
      if (!r.ready) $('#netProgress').textContent = '已连接房主，正在同步选人名单…';
      return;
    }
    const slot = r.config.seats.indexOf(null);
    if (r.active || slot < 0) {
      transmit(c, { type: 'refuse', busy: r.active });
      setTimeout(() => c.close(), 450);
      return;
    }
    r.links.set(c, slot);
    r.config.seats[slot] = { p: null };
    c.lastSync = c.lastSeen;
    if (r.quick) {
      c.minimum = validMinimum(c.metadata?.minimum, r.config) ? c.metadata.minimum : 2;
      claimPower(r.config, slot, c.metadata?.p);
    }
    reportSeats();
  });
  c.on('data', (raw) => {
    if (room !== r || typeof raw !== 'string' || raw.length > (r.host ? 1024 : 180000)) return;
    try {
      const m = JSON.parse(raw);
      if (m.type === 'ping' || m.type === 'pong') {
        if (r.active && (r.host ? r.links.has(c) : c === r.server)) handlePing(c, m, performance.now());
        return;
      }
      if (r.host) {
        const i = r.links.get(c);
        if (!i) return;
        c.lastSeen = performance.now();
        if (!r.active && m.type === 'sync' && c.lastSeen - c.lastSync >= 1000) {
          c.lastSync = c.lastSeen;
          transmit(c, { type: 'roster', slot: i, config: r.config, remaining: remainingTime(r) });
        }
        if (m.type === 'chat') return relayChat(r, c, i, m.text);
        if (!r.active && m.type === 'pick' && validPower(m.p)) {
          // 席位只从连接读取，抢选以房主收到请求的先后顺序为准。
          if (claimPower(r.config, i, m.p)) reportSeats();
          else transmit(c, { type: 'taken', p: m.p });
        }
        if (!r.quick && !r.active && m.type === 'swap' && r.config.mode !== 'solo') {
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
        if (m.type === 'chat' && r.ready) {
          const text = cleanChat(m.text);
          if (text && Number.isInteger(m.slot) && r.config.seats[m.slot])
            displayChat(r, m.slot, text);
          return;
        }
        if (!r.active && r.ready && m.type === 'taken' && validPower(m.p))
          $('#netStatus').textContent = abilityLabel(m.p) + ' 已被选走，请另选一个。';
        if (r.quick && !r.active && m.type === 'refuse') return r.retry(m.busy ? 850 : 5500);
        if (m.type === 'refuse') return netFail(m.busy ? '对局已经开始。' : '房间已满。');
        if (
          m.type === 'roster' &&
          !r.active &&
          validConfig(m.config) &&
          Number.isInteger(m.slot) &&
          m.slot > 0 &&
          m.config.seats[m.slot]
        ) {
          if (r.quick) {
            if (
              queueKey(m.config.mode, m.config.size) !== r.code ||
              !validMinimum(m.config.minimum, m.config) ||
              m.config.minimum < r.minimum ||
              !Number.isFinite(m.remaining)
            )
              return netFail('匹配房间信息有误，请重新匹配。');
            if (r.deadline && m.remaining < 0) r.waitSince = performance.now();
            r.deadline = m.remaining < 0 ? 0 : performance.now() + Math.min(m.remaining, pickTime);
          }
          clearTimeout(r.timer);
          r.ready = true;
          r.config = m.config;
          r.slot = m.slot;
          showSeats();
        }
        if (m.type === 'begin' && r.ready && !r.active && canLaunch(r.config)) {
          r.active = true;
          r.lastSeen = performance.now();
          start({ ...r.config, online: true, openingCarrier: m.openingCarrier });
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
      if ((r.quick || !r.ready) && !r.active) return r.retry();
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
    } else {
      // 匹配时补上退出玩家留下的空档，保持两队真人数之差不超过一。
      if (r.quick && r.config.mode !== 'solo' && i <= r.links.size) {
        for (const [player, slot] of r.links) {
          if (slot <= r.links.size) continue;
          r.config.seats[i] = r.config.seats[slot];
          r.config.seats[slot] = null;
          r.links.set(player, i);
          break;
        }
      }
      reportSeats();
    }
  });
}
function remainingTime(r) {
  return r.deadline ? Math.max(0, r.deadline - performance.now()) : -1;
}
function sendRoster(r, remaining) {
  for (const [c, slot] of r.links) transmit(c, { type: 'roster', slot, config: r.config, remaining });
}
function reportSeats() {
  const r = room;
  const now = performance.now();
  if (r.quick) refreshMinimum(r, now);
  sendRoster(r, remainingTime(r));
  showSeats();
}
function pickInRoom(p) {
  if (!room?.ready || room.active || room.config.seats[room.slot].p === p) return;
  if (room.host) {
    if (claimPower(room.config, 0, p)) reportSeats();
  } else {
    $('#netStatus').textContent = '正在选择' + abilityLabel(p) + '…';
    transmit(room.server, { type: 'pick', p });
  }
}
function buildPicker(r) {
  const conf = r.config;
  show(
    r.quick ? '快速匹配' : '联机房间',
    button('back', icon('cross') + '<span class="sr">离开房间</span>', 'close') +
      '<div class="roomPanel">' +
      (r.quick
        ? '<strong id="queueStatus"></strong>'
        : '<div class="invite"><strong>' + r.code + '</strong><button data-action="copy">复制邀请</button></div>') +
      '<div class="draft"><section><h3>选择出战角色</h3><div id="castPicks"></div>' +
      '<h3>其他超能力</h3><div id="extraPicks"></div></section>' +
      '<section class="teamList"><h3>' +
      modeTitle(conf.mode, conf.size) +
      ' · ' +
      LEVELS[conf.level].name + ' · ' + arenas[conf.map].name +
      '</h3><div class="seats"></div><p id="roomCount"></p></section></div>' +
      '<div class="roomFooter"><div><strong id="myPick"></strong><div id="netStatus" role="status"></div></div>' +
      (r.quick
        ? button('back', '取消匹配', 'secondary')
        : r.host
          ? button('launch', '全员开战')
          : conf.mode === 'solo'
            ? ''
            : button('switchTeam', '切换阵营', 'secondary')) +
      '</div></div>',
  );
  $('.teamList').append($('#chat'));
  $('#chat').hidden = false;
  if (r.quick) r.countdown = setInterval(() => updateQueue(r), 250);
  const cards = onlineCards();
  const add = (p, card) => {
    const btn = document.createElement('button');
    btn.dataset.pick = p;
    btn.style.setProperty('--tint', card?.color || POWERS[p].color);
    btn.title = POWERS[p].skills.map(([n, d], i) => keyLabel('qer'[i]) + ' ' + n + ' · ' + d).join('\n');
    if (card) {
      const img = document.createElement('canvas');
      img.width = 256;
      img.height = 190;
      fillCanvas(img, card, true);
      btn.append(img);
    } else btn.innerHTML = icon('p' + p);
    btn.append(abilityLabel(p), document.createElement('small'));
    btn.onclick = () => pickInRoom(p);
    $(card ? '#castPicks' : '#extraPicks').append(btn);
  };
  for (const card of cards) add(card.p, card);
  POWERS.forEach((_, p) => {
    if (!cards.some((c) => c.p === p)) add(p);
  });
}
function showSeats() {
  const r = room,
    conf = r.config,
    solo = conf.mode === 'solo';
  if (!$('#castPicks')) buildPicker(r);
  const count = conf.seats.filter(Boolean).length;
  const waiting = conf.seats.filter((s) => s?.p === null).length;
  const mine = conf.seats[r.slot].p;
  const seatName = (i) => (solo ? '' : i % 2 ? '红 · ' : '蓝 · ') + 'P' + (i + 1);
  $('.seats').innerHTML = conf.seats
    .map(
      (s, i) =>
        '<div class="seat ' +
        (i === r.slot ? 'current' : '') +
        '"><span style="color:' +
        (solo ? WHITE : TEAM_COLORS[i % 2]) +
        '">' +
        seatName(i) +
        '</span><b>' +
        (s ? (s.p === null ? '选人中' : abilityLabel(s.p)) : '空位') +
        '</b><small>' +
        (i === r.slot ? '你' : i === 0 ? '房主' : s ? '' : 'AI 补位') +
        '</small></div>',
    )
    .join('');
  for (const btn of modal.querySelectorAll('[data-pick]')) {
    const owner = conf.seats.findIndex((s) => s?.p === +btn.dataset.pick);
    btn.disabled = owner >= 0 && owner !== r.slot;
    btn.setAttribute('aria-pressed', owner === r.slot);
    btn.querySelector('small').textContent = owner < 0 ? '' : owner === r.slot ? '你' : 'P' + (owner + 1);
  }
  $('#roomCount').textContent =
    count + ' / ' + conf.seats.length + ' 真人　·　' + (waiting ? waiting + ' 人选人中' : '已选好');
  $('#myPick').textContent =
    seatName(r.slot) +
    '　' +
    (mine === null ? '请选择角色或能力' : abilityLabel(mine) + ' · ' + baseHealth(mine, conf.mode) + ' HP');
  if (r.quick) {
    $('#netStatus').textContent = !r.deadline
      ? '匹配中 · 至少 ' + conf.minimum + ' 名真人开战'
      : mine === null
        ? '首选已被占用，请改选。超时将随机分配。'
        : '可改选，空位由 AI 补齐。';
    updateQueue(r);
    return;
  }
  $('#netStatus').textContent =
    mine === null
      ? '点击可用的选项，开战前可改选。'
      : count < 2
        ? '复制邀请，等好友加入。'
        : waiting
          ? '等待其他玩家选好。'
          : r.host
            ? '全员就位，请保持页面在前台。'
            : '全员就位，等待房主开始。';
  const launch = $('[data-action=launch]');
  if (launch) launch.disabled = !canLaunch(conf);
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
  if (!room?.host || room.active || !canLaunch(room.config)) return;
  room.active = true;
  if (room.quick) room.peer.disconnect();
  start(room.config);
  // 让客端在首个购物画面就显示与房主相同的攻守、出生点和持包人。
  const openingCarrier = room.config.mode === 'bomb' ? match.bomb.owner : undefined;
  for (const [c] of room.links) {
    c.lastSeen = performance.now();
    transmit(c, { type: 'begin', openingCarrier });
  }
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
      if (
        (['q', 'e', 'r', 't', ' ', 'g', '1', '2', '3', 'ready'].includes(k) ||
          (typeof k === 'string' && /^buy(?:0|[1-9]\d?)$/.test(k) && Number(k.slice(3)) < equipment.length)) &&
        !input.keys.includes(k)
      ) {
        input.keys.push(k);
        input.casts[k] = point(m.casts?.[k]);
      }
  return input;
}
function sendControls(input, now) {
  if (!input.keys.length && (now - room.stamp < 33 || room.server.dataChannel?.bufferedAmount > 2048)) return;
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
  'x y vx vy p hp max charge energy angle kills deaths total dead stock level combo respawn action ultTime human gold xp gear windup'
    .split(' ')
    .concat(timers);
const worldFields =
  'time radius score timer round pauseRound fastForward roundWinner reason attacking bomb winner wave camps clouds grenades'.split(
    ' ',
  );
function encodeWorld(b, clock) {
  const state = { readySeats: b.readySeats };
  for (const k of worldFields) state[k] = b[k];
  const people = b.fighters.map((f) => [
    ...fighterFields.map((k) => f[k]),
    ...f.cd,
    f.history[0]?.x,
    f.history[0]?.y,
  ]);
  const shots = b.shots.map((s) => [s.x, s.y, s.vx, s.vy, s.r, s.color]);
  const fx = b.fx.slice(-46).map(({ type, x, y, r, color, life, d, msg, dx, to }) => ({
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
  // 优先发送最新画面，弱网时避免排队积压多帧。结算必须送达。
  for (const [c] of room.links)
    if (match.rank || c.dataChannel?.bufferedAmount < 8192) transmit(c, data);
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
  if (b.teamGame && Array.isArray(m.state.readySeats)) {
    b.readySeats = m.state.readySeats.filter((i) => Number.isInteger(i) && i >= 0 && i < b.fighters.length);
  }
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
      !Number.isFinite(f.gold) ||
      !Number.isFinite(f.xp) ||
      !Array.isArray(f.gear) ||
      f.gear.length !== equipment.length ||
      !f.gear.every((n) => Number.isInteger(n) && n >= 0 && n <= 2) ||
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
