import { $, setState, show, button } from './app.ts';
import { joinPresence } from './presence.ts';
import { endpoints } from './config';
let leavePresence: (() => void) | null = null;
function renderPresence(count: number | false | null | '13+') {
  const el = $('#presence');
  el.classList.toggle('connected', Number.isInteger(count));
  el.textContent =
    Number.isInteger(count) || count === '13+' ? count + ' 人在线' : count === null ? '统计中…' : '统计暂不可用';
}
function enablePresence() {
  const presenceId = 'lx.presence.' + endpoints.rooms;
  if (leavePresence) return;
  if (!navigator.locks || !window.BroadcastChannel) {
    leavePresence = joinPresence(renderPresence);
    return;
  }
  // 同源标签页共用一个连接。持锁页离开后，由下一个开启统计的标签页接替。
  const channel = new BroadcastChannel(presenceId);
  const controller = new AbortController();
  let release: (() => void) | undefined;
  renderPresence(null);
  channel.onmessage = ({ data }) => {
    if (data !== 'sync') renderPresence(data);
  };
  channel.postMessage('sync');
  navigator.locks
    .request(presenceId, { signal: controller.signal }, () => {
      let last: number | false | null = null;
      channel.onmessage = ({ data }) => {
        if (data === 'sync') channel.postMessage(last);
      };
      const stop = joinPresence((count) => {
        renderPresence(count);
        channel.postMessage(count);
        last = count;
      });
      return new Promise<void>((resolve) => {
        release = () => {
          stop();
          resolve();
        };
      });
    })
    .catch(() => {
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
  setState('help');
  show(
    '本服在线人数',
    '<p>公开人数只统计已开启在线状态的玩家。登录后，管理员可查看账号在线状态和累计时长。</p>' +
      '<p>统计不传输头像、名称或聊天记录。关闭此页面后自动退出统计。</p>' +
      (leavePresence ? button('offline', '关闭在线状态') : button('presenceOn', '开启在线状态')) +
      button('back', '返回', 'secondary'),
  );
}
window.addEventListener('pagehide', disablePresence);

export { presenceMenu, enablePresence, disablePresence };
