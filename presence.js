'use strict';

const presenceId = protocolPrefix + 'online';
// 新网关直接统计连接。旧网关按预留房间汇总，超出单房容量只显示下限。
function joinPresence(report) {
  let ws, retry, stopped = false;
  report(null);
  function connect(role = 'presence', lane = 0) {
    if (stopped) return;
    const code = 'LXPSTAT' + relayLetters[lane];
    let socket;
    try { socket = ws = new WebSocket(roomGateway); }
    catch { report(false); return; }
    const members = new Set();
    let ready = false;
    socket.onopen = () => socket.send(JSON.stringify({role,code,token:role === 'host' ? relaySecret() : undefined}));
    socket.onmessage = ({data}) => {
      if (stopped || ws !== socket || typeof data !== 'string') return;
      if (role !== 'host') {
        if (data === 'ready') { ready = true; return; }
        if (!/^\{"count":[1-9]\d{0,3}\}$/.test(data)) return;
        ready = true;
        report(JSON.parse(data).count);
        return;
      }
      if (data === 'ready') ready = true;
      else {
        const m = data.match(/^(\d+)\|([+-])$/);
        if (!m) return;
        if (m[2] === '+') members.add(m[1]);
        else members.delete(m[1]);
      }
      const count = members.size + 1;
      report(count);
      for (const id of members) socket.send(id + '|' + JSON.stringify({count}));
    };
    socket.onclose = ({code}) => {
      if (stopped || ws !== socket) return;
      if (!ready && role === 'presence' && code === 4000) return connect('host');
      if (!ready && role === 'host' && code === 4009) return connect('join',lane);
      if (!ready && role === 'join' && code === 4004 && lane < 7) return connect('host',lane+1);
      report(role === 'join' && code === 4013 ? '13+' : false);
      retry = setTimeout(() => connect(), 5000 + Math.random()*3000);
    };
  }
  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    ws?.close();
  };
}

let leavePresence = null;
function renderPresence(count) {
  const el = $('#presence');
  el.classList.toggle('connected', Number.isInteger(count));
  el.textContent = Number.isInteger(count) || count === '13+' ? count + ' 人在线' : count === null ? '统计中…' : '统计暂不可用';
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
    '<p>仅统计已开启在线状态的玩家，含正在对战的玩家。网络变动时人数可能有延迟。</p>' +
      '<p>通过 Render 统计在线人数。统计不传输头像、名称或聊天记录。关闭此页面后自动退出统计。</p>' +
      (leavePresence ? button('offline', '关闭在线状态') : button('presenceOn', '开启在线状态')) +
      button('back', '返回大厅', 'secondary'),
  );
}
window.addEventListener('pagehide', disablePresence);
