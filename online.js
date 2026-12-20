'use strict';
// 房主运行模拟。自定头像和角色名仅在本机使用。
const protocolPrefix = 'lxarena-v8-';
const randomCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (v) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v % 32],
  ).join('');
// 保留 PeerJS 自带的直连和 UDP 中继，同时尝试同一组 TURN 服务器的 TCP 端口。
function createPeer(id, relayOnly = false) {
  const defaults = window.peerjs?.util.defaultConfig;
  if (!defaults) return new Peer(id, {
    secure: true,
    config: relayOnly ? { iceTransportPolicy: 'relay' } : {},
  });
  const iceServers = defaults.iceServers.map((server) => {
    const urls = [server.urls].flat();
    const tcp = urls.filter((url) => /^turn:[^?]+$/.test(url)).map((url) => url + '?transport=tcp');
    return tcp.length ? { ...server, urls: urls.concat(tcp) } : server;
  });
  iceServers.push({ urls: 'stun:stun.cloudflare.com:3478' });
  return new Peer(id, {
    secure: true,
    config: {
      ...defaults,
      iceServers,
      // 首次优先直连；重试时强制 TURN 中继，避免双方 NAT 限制导致永远卡在 ICE。
      iceTransportPolicy: relayOnly ? 'relay' : 'all',
    },
  });
}
const onlineCards = () => CAST.map((entry, i) => ({ ...players[i], ...entry }));
const abilityLabel = (p) => CAST.find((v) => v.p === p)?.ability || POWERS[p].name;
const seatCount = (c) => (c.mode === 'solo' ? 8 : c.mode === 'spy' ? c.size : c.size * 2);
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
  if (r.holds?.size || r.links.size + 1 < min) {
    if (r.deadline) r.waitSince = now;
    r.deadline = 0;
  } else if (!r.deadline) r.deadline = now + pickTime;
}
function updateQueue(r) {
  if (r !== room || r.active || !r.ready) return;
  const now = performance.now();
  const status = $('#queueStatus');
  if (r.rejoining || r.config.seats.some((s) => s?.away)) {
    status.textContent = '等待断线玩家重连 · 最多 3 分钟';
    return;
  }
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
// 单机记录独立于网络房间，不会进入匹配、存档或联机传输。
let localChat = null;
function resetChat() {
  localChat = null;
  $('#game').append($('#chat'));
  $('#chat').hidden = $('#chatToggle').hidden = true;
  $('#chatToggle').classList.remove('unread');
  $('#chatToggle').setAttribute('aria-expanded','false');
  $('#chatInput').value = '';
  $('#chatLog').textContent = '';
  $('#muteChat').setAttribute('aria-pressed', false);
  $('#muteChat').textContent = '屏蔽消息';
}
function startBattleChat(online) {
  if (!online) {
    resetChat();
    localChat = { slot:0, local:true, config:{mode:match.mode} };
  }
  $('#game').append($('#chat'));
  $('#chatToggle').hidden = false;
  toggleChat(false);
}
function localTip(mode) {
  return {
    solo:'利用草丛避开交火，留好闪避，注意安全区。',
    bomb:'安放和拆除时站定并长按互动键，移动会中断。',
    tower:'跟着兵线拆塔，打穿一路后再进攻水晶。',
    spy:'在中央站验货或开会。遇到倒地队友，先确认周围是否安全。'
  }[mode];
}
function cleanChat(value) {
  if (typeof value !== 'string' || value.length > 80) return '';
  return value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
}
function displayChat(r, slot, text, secret=false) {
  if (r.muted && slot !== r.slot) return;
  const log = $('#chatLog');
  const row = document.createElement('div');
  const sender = document.createElement('b');
  sender.textContent = (secret?'[密聊] ':'') + (slot === r.slot ? '你 · ' : '') + 'P' + (slot + 1);
  if (r.local) sender.textContent = slot === 0 ? '你' : '对战提示';
  sender.style.color = ['solo','spy'].includes(r.config.mode) ? WHITE : TEAM_COLORS[slot % 2];
  row.append(sender, document.createTextNode(text));
  log.append(row);
  if (log.childElementCount > 40) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
  if ($('#chat').hidden) $('#chatToggle').classList.add('unread');
}
function relayChat(r, sender, slot, value, secret=false) {
  const covertMatch = r.active && r.config?.mode==='spy';
  if (covertMatch && match.fighters[slot]?.dead) return;
  const allowed = id => match.secret.spies.includes(id) && !match.fighters[id].dead;
  if (secret && (!covertMatch || !allowed(slot))) return;
  const text = cleanChat(value);
  const now = performance.now();
  if (!text || now - (sender.lastChat ?? -Infinity) < chatInterval) return;
  sender.lastChat = now;
  if (!secret || allowed(0)) displayChat(r,slot,text,secret);
  for (const [c,id] of r.links)
    if (!secret || allowed(id)) transmit(c,{type:'chat',slot,text,...(secret?{secret:true}:{})});
}
function toggleChat(open) {
  if (open && state === 'battle' && !$('#store').hidden) showShop(false);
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
  $('#spyChannel').onclick = () => {
    if (room?.active && match?.caseFile && !match.me.dead && undercover.brief(match,room.slot)?.agent) {
      room.secretChat=!room.secretChat;
      updateChannel();
    }
  };
  $('#muteChat').onclick = () => {
    if (!room) return;
    room.muted = !room.muted;
    $('#muteChat').setAttribute('aria-pressed', room.muted);
    $('#muteChat').textContent = room.muted ? '恢复消息' : '屏蔽消息';
    if (room.muted) $('#chatLog').textContent = '';
  };
  $('#chatForm').onsubmit = (event) => {
    event.preventDefault();
    const input = $('#chatInput');
    const text = cleanChat(input.value);
    const r = room || localChat;
    if (!r || input.disabled || !text) return;
    if (!r.local && (!r.ready || r.rejoining || (!r.host && !r.server?.open))) {
      input.setCustomValidity('等待重连，消息尚未发送');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    if (!r.local && performance.now() - (r.lastSent ?? -Infinity) < chatInterval) {
      input.setCustomValidity('发送太快，请稍后再试');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    r.lastSent = performance.now();
    if (r.local) {
      displayChat(r, 0, text);
      if (/^(提示|帮助|怎么打|[?？])$/.test(text)) displayChat(r, 1, localTip(r.config.mode));
    } else if (r.host) relayChat(r, r, 0, text, r.secretChat);
    else transmit(r.server, { type: 'chat', text, secret:!!r.secretChat });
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
      button('joinRelay', '通过服务器加入', 'secondary') +
      '<p>加入失败会自动换线。跨网络或校园网可点「通过服务器加入」，无需开启在线状态。</p><p>仅与信任的朋友分享。直连可能暴露网络地址，服务器线路会转发对局和聊天。房主退出会结束对局。</p><p id="netStatus" role="status"></p>',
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
function joinRoom(viaServer = false) {
  const code = $('#roomCode').value.toUpperCase().trim();
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    $('#netStatus').textContent = '请输入 8 位房间码';
    return;
  }
  connectRoom(code, viaServer ? 1 : 0);
}
function closeRoom(finished = false) {
  if (!room) {
    if (localChat) resetChat();
    return;
  }
  const r = room;
  room = null;
  updateChannel();
  if (finished) deleteReturn(r.record);
  clearTimeout(r.timer);
  clearTimeout(r.reconnect);
  clearTimeout(r.nextTry);
  clearTimeout(r.restoreTimer);
  clearTimeout(r.relayTimer);
  if (!finished && r.ready) {
    if (r.host) for (const [c] of r.links) transmit(c, { type: 'ended' });
    else transmit(r.server, { type: 'leave' });
  }
  clearInterval(r.watch);
  clearInterval(r.countdown);
  resetChat();
  const destroy = () => { r.relaySocket?.close(); r.peer?.destroy(); r.recovery?.destroy(); };
  if (r.ready) setTimeout(destroy, finished ? 750 : 120);
  else destroy();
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
  return people.length >= (config.minimum ?? 2) && people.every((s) => !s.away && validPower(s.p));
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
    ['solo', 'tower', 'bomb', 'spy'].includes(c.mode) &&
    (c.mode==='spy' ? [5,6,7,8,9,10].includes(c.size) : [3,5].includes(c.size)) &&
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
  if (/^#room=[A-Z0-9]{8}$/.test(location.hash)) {
    try { history.replaceState(null,'',location.pathname + location.search); } catch {}
  }
  const config = { mode: format, size, level: difficulty, map: resolveMap(), online: true };
  config.seats = Array(seatCount(config)).fill(null);
  config.seats[0] = { p: quick ? selected : null };
  const r = (room = {
    host,
    quick,
    minimum,
    relayOnly: quick ? attempt === 1 : attempt === 2,
    waitSince: performance.now(),
    slot: 0,
    config,
    code: quick ? queueKey(format, size) : code || randomCode(),
    links: new Map(),
    holds: new Map(),
    recoveryId: host ? 'resume-' + randomCode() + randomCode() : null,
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
  const rtc = !!(window.Peer && window.RTCPeerConnection);
  if (!rtc && quick) return netFail('快速匹配需要 WebRTC，可改用好友房间。');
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
  r.watch = setInterval(() => watchRoom(r), 2000);
  if (!quick && host) hostRelay(r);
  if (!quick && !host && (attempt===1 || !rtc)) {
    $('#netProgress').textContent = '正在通过服务器加入房间…';
    let retries=0;
    const failed = status => {
      if (room!==r || r.ready) return;
      if ((status===1006 || status===4004) && retries++<2) {
        $('#netProgress').textContent=status===4004 ? '等待房主连接服务器…' : '正在重新连接房间服务器…';
        r.relayTimer=setTimeout(()=>{ if(room===r && !r.ready) guestRelay(r,failed); },1000*retries);
        return;
      }
      if (rtc && attempt<3) return retry(150);
      netFail(status===4004 ? '服务器没有找到这个房间，请核对房间码并让房主保持在线。' :
        '未能连接房间服务器，请确认房主的服务器线路已就绪。');
    };
    r.timer = setTimeout(failed,rtc ? 16000 : 60000);
    return guestRelay(r,failed);
  }
  if (host && !quick) {
    r.timer=setTimeout(()=>{if (room===r && !r.ready) netFail('无法连接房间服务，请检查网络。');},60000);
    if (!rtc) return;
  }
  let peer;
  try {
    peer = r.peer = createPeer(protocolPrefix + (host ? r.code : 'guest-' + randomCode() + randomCode()), r.relayOnly);
  } catch {
    if (!quick) return host ? undefined : retry(100);
    return netFail('当前浏览器无法建立联机连接。');
  }
  if (!host || quick) r.timer = setTimeout(() => {
    if (room !== r || r.ready) return;
    if (attempt < 3) return retry();
    netFail(peer.open
      ? '已连接房间服务，但无法建立玩家间的 WebRTC 通道。请双方刷新到同一版本，或切换网络后重试。'
      : '连接房间服务超时，请检查网络后重试。');
  }, !quick && !attempt ? 5500 : attempt === 0 ? 9000 : 13000);
  peer.on('error', (e) => {
    if (room !== r || peer !== r.peer || r.active || r.ready) return;
    if (!quick && host) {
      $('#netProgress').textContent='正在唤醒房间服务器…';
      return;
    }
    if (!quick && !host && !attempt) return retry(100);
    if (quick && host && !r.ready && e.type === 'unavailable-id')
      return connectRoom(r.code, attempt, minimum);
    if (e.type === 'peer-unavailable' && (quick || !attempt)) return retry();
    if (!r.ready && e.type === 'webrtc') return retry();
    if (e.type === 'peer-unavailable') return netFail('房间不存在或已关闭，请核对房间码。');
    if (e.type === 'network' || e.type === 'socket-error' || e.type === 'unavailable-id') retry();
    else if (!host || !r.ready) netFail('连接出错，请重试或更换网络。');
  });
  peer.on('open', () => {
    if (room !== r || peer !== r.peer || r.active) return;
    if (host) {
      r.ready = true;
      r.reconnects = 0;
      clearTimeout(r.timer);
      reportSeats();
    } else {
      $('#netProgress').textContent = r.relayOnly ? '正在通过 TURN 中继建立安全连接…' : '正在与房主建立 WebRTC 直连…';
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
    if (room !== r || peer !== r.peer || r.active || r.rejoining) return;
    if (!r.ready) return host && !quick ? undefined : retry();
    if (!host) return;
    $('#netStatus').textContent = '正在恢复房间服务…';
    r.reconnect = setTimeout(() => {
      if (room !== r || r.active || !peer.disconnected || peer.destroyed) return;
      try { peer.reconnect(); } catch {}
    }, Math.min(5000, 1000 * ++r.reconnects));
  });
}
// 公开队列开战后立即让给下一组。断线的老玩家只连本房私有入口，凭各自的随机票据恢复。
const holdMs = 180000;
function openRecovery(r) {
  if (r !== room || !r.host || !r.recoveryId || r.recovery || !window.Peer || !window.RTCPeerConnection) return;
  let peer;
  const retry = () => {
    if (room !== r || peer !== r.recovery) return;
    r.recovery = null;
    peer.destroy();
    r.restoreTimer = setTimeout(() => openRecovery(r), 3000);
  };
  try {
    peer = r.recovery = createPeer(protocolPrefix + r.recoveryId);
    peer.on('connection', (c) => {
      if (room !== r || c.serialization !== 'raw' || !c.metadata?.resume) return c.close();
      attach(c, r);
    });
    peer.on('error', (e) => {
      if (peer.destroyed || e.type === 'unavailable-id') retry();
    });
    peer.on('disconnected', () => {
      if (room !== r || r.recovery !== peer) return;
      r.restoreTimer = setTimeout(() => {
        if (room !== r || r.recovery !== peer || peer.open) return;
        try { peer.reconnect(); } catch { retry(); }
      }, 2000);
    });
    peer.on('close', retry);
  } catch {
    r.restoreTimer = setTimeout(() => openRecovery(r), 3000);
  }
}
function reconnectSeat(r, ttl = holdMs) {
  if (r !== room || r.host || !r.ticket || r.rejoining) return;
  r.rejoining = performance.now() + ttl;
  r.viaServer = !!r.server?.relay || r.viaServer;
  r.server = null;
  r.previous = null;
  clearInput();
  if (!r.active) {
    r.deadline = 0;
    $('#netStatus').textContent = '正在寻找原房间，若房主掉线请等房主回来…';
  }
  let tries=0;
  const tryAgain = () => {
    if (room !== r || !r.rejoining) return;
    if (performance.now() >= r.rejoining) return netFail('重连超时，原席位已释放。');
    const old = r.peer;
    r.peer = null;
    r.server = null;
    old?.destroy();
    const socket=r.relaySocket;
    r.relaySocket=null;
    socket?.close();
    r.nextTry = setTimeout(tryAgain, 8500);
    if (navigator.onLine === false) return;
    if (!r.quick && (!window.Peer || !window.RTCPeerConnection || (tries++ % 2 === 0) === !!r.viaServer)) {
      return guestRelay(r,()=>{
        if (room!==r || !r.rejoining) return;
        clearTimeout(r.nextTry);
        r.nextTry=setTimeout(tryAgain,1400);
      });
    }
    try {
      const peer = r.peer = createPeer(protocolPrefix + 'guest-' + randomCode() + randomCode());
      const retry = () => {
        if (r.peer !== peer || room !== r || !r.rejoining) return;
        clearTimeout(r.nextTry);
        r.nextTry = setTimeout(tryAgain, 1800);
      };
      peer.on('error', retry);
      peer.on('open', () => {
        if (room !== r || peer !== r.peer || !r.rejoining) return;
        const c = peer.connect(protocolPrefix + r.recoveryId, {
          serialization: 'raw', reliable: true, metadata: { resume: r.ticket },
        });
        if (!c) return retry();
        r.server = c;
        attach(c, r);
      });
    } catch {}
  };
  r.retryNow = () => {
    clearTimeout(r.nextTry);
    tryAgain();
  };
  r.nextTry = setTimeout(tryAgain, 650);
}
function restoreSeat(r, c) {
  const ticket = c.metadata.resume;
  if (typeof ticket !== 'string' || ticket.length !== 32) return c.close();
  const previous = [...r.links.keys()].find((link) => link.ticket === ticket);
  const saved = r.holds.get(ticket);
  if (!previous && (!saved || performance.now() >= saved.until)) return c.close();
  const slot = previous ? r.links.get(previous) : saved.slot;
  c.minimum = previous?.minimum ?? saved?.minimum;
  c.ticket = ticket;
  c.lastSync = c.lastSeen;
  r.holds.delete(ticket);
  if (previous) {
    r.links.delete(previous);
    previous.close();
  }
  r.links.set(c, slot);
  delete r.inputs[slot];
  const seat = r.config.seats[slot];
  delete seat.away;
  if (!r.active) return reportSeats();
  const f = match.fighters[slot];
  f.human = true;
  f.interact = f.sprint = f.shooting = false;
  f.mx = f.my = 0;
  f.name = 'P' + (slot + 1) + '·' + abilityLabel(f.p);
  transmit(c, { type: 'resume', slot, config: r.config });
  transmit(c, encodeWorld(match, clock, slot));
  match.hint('P' + (slot + 1) + ' 已重连');
  saveReturn(r,true);
}
function releaseSeat(r, i) {
  r.config.seats[i] = null;
  if (r.active) return saveReturn(r,true);
  // 只有确认离开或保留超时才回收席位。掉线期间不移动其他席位。
  if (r.quick && !r.holds.size && !['solo','spy'].includes(r.config.mode)) {
    for (const [player, slot] of r.links) {
      if (slot <= r.links.size) continue;
      const free = r.config.seats.indexOf(null);
      r.config.seats[free] = r.config.seats[slot];
      r.config.seats[slot] = null;
      r.links.set(player, free);
    }
  }
  reportSeats();
}
function watchRoom(r) {
  if (room !== r) return;
  saveReturn(r);
  const now = performance.now();
  if (!r.host) {
    if (r.rejoining) {
      if (!r.active && $('#netStatus')) $('#netStatus').textContent =
        '正在重连 · 剩余 ' + Math.max(0,Math.ceil((r.rejoining-now)/1000)) + ' 秒。若房主掉线，请等房主回来。';
      if (now >= r.rejoining) netFail('重连超时，请重新加入。');
      return;
    }
    if (!r.ready && r.server?.open) transmit(r.server, { type: 'sync' });
    if (r.ready && now - r.lastSeen > 12000) {
      const c = r.server;
      reconnectSeat(r);
      c?.close();
    } else if (r.ready && !r.active) transmit(r.server, { type: 'alive' });
    return;
  }
  for (const [c] of r.links) {
    if (now - c.lastSeen > 12000) c.close();
    else if (!r.active) transmit(c, { type: 'alive' });
  }
  for (const [ticket, saved] of r.holds) {
    if (saved.until > now) continue;
    r.holds.delete(ticket);
    releaseSeat(r, saved.slot);
  }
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
    if (room !== r || (!r.host && r.rejoining && r.server !== c)) {
      c.close();
      return;
    }
    c.lastSeen = performance.now();
    if (!r.host) {
      r.server = c;
      r.viaServer=!!c.relay;
      if (!r.ready) $('#netProgress').textContent = '已连接房主，正在同步选人名单…';
      return;
    }
    if (c.metadata?.resume) return restoreSeat(r, c);
    const slot = r.config.seats.indexOf(null);
    if (r.active || slot < 0) {
      transmit(c, { type: 'refuse', busy: r.active });
      setTimeout(() => c.close(), 450);
      return;
    }
    openRecovery(r);
    c.ticket = randomCode() + randomCode() + randomCode() + randomCode();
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
      if (!r.host && (r.server && c !== r.server || r.rejoining && c !== r.server)) return;
      const m = JSON.parse(raw);
      if (!r.host && m.type === 'alive') r.lastSeen = performance.now();
      if (m.type === 'ping' || m.type === 'pong') {
        if (r.active && (r.host ? r.links.has(c) : c === r.server)) handlePing(c, m, performance.now());
        return;
      }
      if (r.host) {
        const i = r.links.get(c);
        if (!i) return;
        c.lastSeen = performance.now();
        if (m.type === 'leave') {
          c.left = true;
          c.close();
          return;
        }
        if (!r.active && m.type === 'sync' && c.lastSeen - c.lastSync >= 1000) {
          c.lastSync = c.lastSeen;
          sendSeat(c, i, r, remainingTime(r));
        }
        if (m.type === 'chat') return relayChat(r, c, i, m.text, m.secret===true);
        if (!r.active && m.type === 'pick' && validPower(m.p)) {
          // 席位只从连接读取，抢选以房主收到请求的先后顺序为准。
          if (claimPower(r.config, i, m.p)) reportSeats();
          else transmit(c, { type: 'taken', p: m.p });
        }
        if (!r.quick && !r.active && m.type === 'swap' && !['solo','spy'].includes(r.config.mode)) {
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
        if (m.type === 'ended') {
          deleteReturn(r.record);
          if (r.quick && !r.active && r.retry) return r.retry();
          return netFail('房主已主动解散房间。');
        }
        if (m.type === 'resume' && r.rejoining && validConfig(m.config) && m.config.seats[m.slot] && m.slot === r.slot) {
          r.config = m.config;
          r.lastSeen = performance.now();
          r.rejoining = 0;
          clearTimeout(r.nextTry);
          if (!r.active) {
            r.active = true;
            start(r.config);
          }
          match.hint('已重连 · 恢复原席位');
          saveReturn(r,true);
          return;
        }
        if (m.type === 'chat' && r.ready) {
          const text = cleanChat(m.text);
          if (text && Number.isInteger(m.slot) && r.config.seats[m.slot])
            displayChat(r, m.slot, text,m.secret===true);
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
          clearTimeout(r.nextTry);
          if (/^[A-Z2-9]{32}$/.test(m.ticket) && /^resume-[A-Z2-9]{16}$/.test(m.recoveryId)) {
            r.ticket = m.ticket;
            r.recoveryId = m.recoveryId;
          }
          r.lastSeen = performance.now();
          r.rejoining = 0;
          r.ready = true;
          r.config = m.config;
          r.slot = m.slot;
          saveReturn(r,true);
          showSeats();
        }
        if (m.type === 'begin' && r.ready && !r.active && canLaunch(r.config)) {
          r.active = true;
          r.lastSeen = performance.now();
          start({ ...r.config, online: true, openingCarrier: m.openingCarrier });
          saveReturn(r,true);
        }
        if ((m.type === 'frame' || m.type === 'delta') && r.active) {
          if (m.type === 'delta' && !r.previous) return;
          r.previous = m.type === 'frame' ? m : applyChanges(r.previous, m.patch);
          readWorld(r.previous);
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
      if (r.server && r.server !== c || r.rejoining) return;
      if (r.ready && r.ticket) return reconnectSeat(r);
      if ((r.quick || !r.ready) && !r.active) return r.retry();
      if (!match?.rank) netFail('与房主的连接已关闭。');
      return;
    }
    const i = r.links.get(c);
    if (!i) return;
    r.links.delete(c);
    delete r.inputs[i];
    if (r.active) {
      const f = match.fighters[i];
      f.human = false;
      f.sprint = f.interact = false;
      f.name = 'AI·' + abilityLabel(f.p);
      match.hint('P' + (i + 1) + (c.left ? ' 离开' : ' 掉线') + ' · AI 接管');
    }
    if (c.left || !c.ticket) return releaseSeat(r, i);
    r.config.seats[i].away = true;
    r.holds.set(c.ticket, { slot: i, minimum: c.minimum, until: performance.now() + holdMs });
    if (!r.active) reportSeats();
    else saveReturn(r,true);
  });
}
function sendSeat(c, slot, r, remaining) {
  transmit(c, { type: 'roster', slot, config: r.config, remaining, ticket: c.ticket, recoveryId: r.recoveryId });
}
function remainingTime(r) {
  return r.deadline ? Math.max(0, r.deadline - performance.now()) : -1;
}
function sendRoster(r, remaining) {
  for (const [c, slot] of r.links) sendSeat(c, slot, r, remaining);
}
function reportSeats() {
  const r = room;
  const now = performance.now();
  if (r.quick) refreshMinimum(r, now);
  sendRoster(r, remainingTime(r));
  saveReturn(r,true);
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
        : '<div class="invite"><strong>' + r.code + '</strong><button data-action="copy">复制邀请</button></div><small id="roomRoute" role="status"></small>') +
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
          : ['solo','spy'].includes(conf.mode)
            ? ''
            : button('switchTeam', '切换阵营', 'secondary')) +
      '</div></div>',
  );
  $('.teamList').append($('#chat'));
  updateChannel();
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
    solo = ['solo','spy'].includes(conf.mode);
  if (!$('#castPicks')) buildPicker(r);
  updateRoute(r);
  const count = conf.seats.filter((s) => s && !s.away).length;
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
        (i === r.slot ? '你' : i === 0 ? '房主' : s?.away ? '重连中' : s ? '' : 'AI 补位') +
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
  const invite = new URL(location.href);
  invite.searchParams.set('v',room.config.mode==='spy'?'undercover2':'rooms1');
  invite.hash = 'room=' + room.code;
  const text = location.protocol.startsWith('http') ? invite.href : room.code;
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
  saveReturn(room,true);
}
function cleanInput(m, previous, now) {
  const number = (v, limit) => (Number.isFinite(v) ? clamp(v, -limit, limit) : 0);
  const point = (p) => (p ? { x: number(p.x, 4400), y: number(p.y, 4400) } : null);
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
        (['q', 'e', 'r', 't', ' ', 'g', '1', '2', '3', 'ready', 'storySupply'].includes(k) ||
          (typeof k === 'string' && /^(?:vote[0-9]|abstain|skipTalk|trick[0-5])$/.test(k)) ||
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
  if (!room.server?.open || room.rejoining) return;
  const wire = JSON.stringify({ type: 'input', ...input }, (_, n) =>
    typeof n === 'number' ? Math.round(n * 1000) / 1000 : n);
  if (!input.keys.length && wire === room.lastInput && now - room.stamp < 150) return;
  room.lastInput = wire;
  room.stamp = now;
  transmit(room.server, wire);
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
  'x y vx vy p hp max charge energy angle kills deaths total assists objectives siegeDamage dead stock level combo respawn action ultTime human gold xp gear windup'
    .split(' ')
    .concat(timers);
const worldFields =
  'time radius score timer round pauseRound fastForward roundWinner roundMvp roundSilver reason attacking bomb winner delivery wave camps clouds grenades towerReward'.split(
    ' ',
  );
function publicCase(c,slot) {
  if(!c?.pack) return c;
  const owner=c.pack.owner;
  return {...c,pack:{...c.pack,owner:owner==null || owner===slot ? owner : -1},
    progress:c.progress.map((v,i)=>i===slot?v:0)};
}
function encodeWorld(b, clock, slot) {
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
      caseFile:publicCase(b.caseFile,slot),
      personal:b.caseFile && slot!=null ? undercover.brief(b,slot) : undefined,
      clock,
      state,
      people,
      stories: b.fighters.map(f => f.story),
      shots,
      fx,
      blocks,
      fields,
      items: b.items,
      news: b.news,
      towers: b.towers,
      minions: b.minions,
      mvp: b.rank ? b.bestPlayer()?.id : null,
      silver: b.rank ? b.bestPlayer(false, true)?.id : null,
      towerTakes: b.rank && b.mode === 'tower' ? b.fighters.map(f => f.towerTakes) : undefined,
      result: b.rank ? b.fighters.map((f) => (b.teamGame ? (b.winner === f.team ? 1 : 2) : f.rank)) : null,
    },
    (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v),
  );
}
// 可靠有序通道。路径只允许修改上一帧已有的自有键，数组长度变化时替换整段。
function changes(old, next) {
  if (old === next) return undefined;
  const array = Array.isArray(next);
  if (!old || !next || typeof old !== 'object' || typeof next !== 'object' ||
      Array.isArray(old) !== array || (array ? old.length !== next.length :
        Object.keys(old).length !== Object.keys(next).length)) return [next];
  const patch = [];
  for (const k of Object.keys(next)) {
    if (!Object.prototype.hasOwnProperty.call(old, k)) return [next];
    const diff = changes(old[k], next[k]);
    if (diff) patch.push(array ? Number(k) : k, diff);
  }
  if (patch.length) return patch;
}
function applyChanges(base, patch, depth = 0) {
  if (!Array.isArray(patch) || depth > 12) throw Error();
  if (patch.length === 1) return patch[0];
  if (patch.length % 2 || !base || typeof base !== 'object') throw Error();
  for (let n = 0; n < patch.length; n += 2) {
    const k = patch[n];
    if (!['number', 'string'].includes(typeof k) || ['__proto__', 'constructor', 'prototype', 'length'].includes(k) ||
        !Object.prototype.hasOwnProperty.call(base, k)) throw Error();
    base[k] = applyChanges(base[k], patch[n + 1], depth + 1);
  }
  return base;
}
function sendWorld(now) {
  if (!room.links.size || (!match.rank && now - room.stamp < 60)) return;
  room.stamp = now;
  const shared = encodeWorld(match, clock);
  const base = JSON.parse(shared);
  let delta;
  for (const [c] of room.links) {
    if (!match.rank && (c.dataChannel?.bufferedAmount > 8192 ||
        (c.rtt > 240 && now - c.sentAt < 110))) continue;
    // 公开快照可复用，身份、投票和线索只能与本连接上一帧比较。
    const next=match.caseFile ? {...base,caseFile:JSON.parse(JSON.stringify(publicCase(match.caseFile,room.links.get(c)))),personal:JSON.parse(JSON.stringify(undercover.brief(match,room.links.get(c))))} : base;
    const full=match.caseFile ? JSON.stringify(next) : shared;
    let data = full;
    if (!match.rank && c.baseline && now - c.keyAt < 3000) {
      const diff = !match.caseFile && c.baseline === room.baseline && delta ||
        JSON.stringify({ type: 'delta', patch: changes(c.baseline, next) || [] });
      if (!match.caseFile && c.baseline === room.baseline) delta = diff;
      if (diff.length < full.length) data = diff;
    }
    if (data === full) c.keyAt = now;
    transmit(c, data);
    c.baseline = next;
    c.sentAt = now;
  }
  room.baseline = match.caseFile ? null : base;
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
  // 独立可选字段：旧版客户端仍能读普通战斗帧，不改变原有匹配协议。
  b.storyEnabled = Array.isArray(m.stories) && m.stories.length === b.fighters.length;
  if (b.storyEnabled) {
    if (!m.stories.every(q => q && [0,1].includes(q.visited) &&
      Number.isFinite(q.safe) && q.safe >= 0 && q.safe <= 35 &&
      Number.isSafeInteger(q.actions) && q.actions >= 0 &&
      Number.isInteger(q.done) && q.done >= 0 && q.done <= 7)) throw Error();
    b.fighters.forEach((f,i) => { f.story = m.stories[i]; });
  }
  if (b.mode==='spy') {
    if(!m.caseFile?.pack || !Array.isArray(m.personal?.partners) || !Array.isArray(m.personal.cds)) throw Error();
    b.caseFile=m.caseFile;
    b.personal=m.personal;
    b.storyEnabled=false;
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
      !f.gear.every((n, i) => Number.isInteger(n) && n >= 0 && n <= gearLimit(i)) ||
      !Number.isSafeInteger(f.kills) ||
      !Number.isSafeInteger(f.deaths) ||
      !Number.isFinite(f.total)
    )
      throw Error();
    f.cd = values.slice(n, n + 3);
    f.history = values[n + 3] == null ? [] : [{ x: values[n + 3], y: values[n + 4] }];
    f.profile = cards.find((c) => c.p === f.p);
    f.color = f.profile?.color || POWERS[f.p].color;
    f.name = (f.human || b.caseFile ? 'P' + (id + 1) : 'AI') + '·' + abilityLabel(f.p);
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
    b.mvpId = m.mvp;
    b.silverId = m.silver;
    if (Array.isArray(m.towerTakes)) b.fighters.forEach((f,i) => {
      if (Number.isInteger(m.towerTakes[i]) && m.towerTakes[i] >= 0 && m.towerTakes[i] <= 6) f.towerTakes = m.towerTakes[i];
    });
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
