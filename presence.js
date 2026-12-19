'use strict';

// 统计连接独立于房间。占用公共 ID 的页面只汇总连接数，退出后由其余页面重新竞争。
const presenceId = typeof protocolPrefix === 'string' ? protocolPrefix + 'online' : null;
function joinPresence(report) {
  let peer, timeout, retry, stopped = false;
  function connect(host) {
    if (stopped) return;
    report(null);
    let p;
    try {
      p = peer = createPeer(host ? presenceId : presenceId + '-' + randomCode());
    } catch {
      report(false);
      return;
    }
    const current = () => !stopped && peer === p;
    function restart(taken = false) {
      if (!current()) return;
      peer = null;
      clearTimeout(timeout);
      p.destroy();
      if (!taken) report(false);
      retry = setTimeout(() => connect(!taken), taken ? 0 : 2000 + Math.random() * 3000);
    }
    timeout = setTimeout(restart, 18000);
    p.on('error', (e) => {
      if (host && p.open && e.type === 'webrtc') return;
      restart(host && e.type === 'unavailable-id');
    });
    p.on('disconnected', () => restart());
    const visitors = new Set();
    function broadcast() {
      if (!current()) return;
      const count = visitors.size + 1;
      report(count);
      for (const c of visitors) transmit(c, String(count));
    }
    p.on('connection', (c) => {
      if (!current() || !host || c.serialization !== 'raw' || !c.peer.startsWith(presenceId + '-'))
        return c.close();
      c.on('open', () => {
        visitors.add(c);
        broadcast();
      });
      c.on('close', () => {
        if (visitors.delete(c)) broadcast();
      });
      c.on('error', () => c.close());
    });
    p.on('open', () => {
      if (!current()) return;
      if (host) {
        clearTimeout(timeout);
        broadcast();
        return;
      }
      const c = p.connect(presenceId, { serialization: 'raw', reliable: true });
      c.on('data', (raw) => {
        if (!current() || typeof raw !== 'string' || !/^[1-9]\d{0,4}$/.test(raw)) return;
        clearTimeout(timeout);
        report(Number(raw));
      });
      c.on('close', () => restart());
      c.on('error', () => restart());
    });
  }
  connect(true);
  return () => {
    stopped = true;
    clearTimeout(timeout);
    clearTimeout(retry);
    peer?.destroy();
  };
}

let leavePresence = null;
function renderPresence(count) {
  const el = $('#presence');
  el.classList.toggle('connected', Number.isInteger(count));
  el.textContent = Number.isInteger(count) ? count + ' 人在线' : count === null ? '统计中…' : '统计暂不可用';
}
function enablePresence() {
  if (leavePresence) return;
  if (!navigator.locks || !window.BroadcastChannel) {
    leavePresence = joinPresence(renderPresence);
    return;
  }
  // 同源标签页共用一个连接。持锁页离开后，由下一个开启统计的标签页接替。
  const channel = new BroadcastChannel(presenceId);
  const controller = new AbortController();
  let release;
  renderPresence(null);
  channel.onmessage = ({ data }) => {
    if (data !== 'sync') renderPresence(data);
  };
  channel.postMessage('sync');
  navigator.locks.request(presenceId, { signal: controller.signal }, () => {
    let last = null;
    channel.onmessage = ({ data }) => {
      if (data === 'sync') channel.postMessage(last);
    };
    const stop = joinPresence((count) => {
      renderPresence(count);
      channel.postMessage(count);
      last = count;
    });
    return new Promise((resolve) => {
      release = () => {
        stop();
        resolve();
      };
    });
  }).catch(() => {
    if (!controller.signal.aborted) renderPresence(false);
  });
  leavePresence = () => {
    controller.abort();
    release?.();
    channel.close();
  };
}
function disablePresence() {
  leavePresence?.();
  leavePresence = null;
  $('#presence').classList.remove('connected');
  $('#presence').textContent = '在线人数';
}
function presenceMenu() {
  state = 'help';
  show(
    '全站在线人数',
    '<p>仅统计已开启在线状态的玩家，含正在对战的玩家。人数由玩家浏览器汇总，网络变动时可能有延迟。</p>' +
      '<p>开启后会通过 WebRTC 与其他玩家直连，对方可能看到你的网络地址。统计不传输头像、名称或聊天记录。关闭此页面后自动退出统计。</p>' +
      (leavePresence ? button('offline', '关闭在线状态') : button('presenceOn', '开启在线状态')) +
      button('back', '返回大厅', 'secondary'),
  );
}
window.addEventListener('pagehide', disablePresence);
