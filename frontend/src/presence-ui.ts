import { $ } from './app.ts';
import { joinPresence } from './presence.ts';
import { pref, save } from './preferences';
import { endpoints, configReady } from './config';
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
let suspended = false;
let visible = pref('presence', 'online') !== 'hidden';
export const presenceSettings = `<div class="settingRow">在线状态
  <div id="presenceOptions" role="group" aria-label="在线状态">
    <button data-visibility="online">在线</button><button data-visibility="hidden">隐身</button>
  </div></div><p>隐身后不计入公开在线人数。房间成员仍能看到你，管理员仍可查看已登录账号的在线状态、当前玩法和角色。卧底和旁观时隐藏角色。</p>`;

function refresh() {
  document.querySelectorAll<HTMLButtonElement>('#presenceOptions button').forEach(b =>
    b.setAttribute('aria-pressed', String(visible === (b.dataset.visibility === 'online'))));
  if (visible && !suspended && endpoints.rooms) enablePresence();
  else {
    disablePresence();
    $('#presence').textContent = visible ? '在线人数' : '隐身';
  }
}
export function suspendPresence(value: boolean) {
  suspended = value;
  refresh();
}
export function bindPresence() {
  refresh();
  document.querySelectorAll<HTMLButtonElement>('#presenceOptions button').forEach(b => {
    b.onclick = () => {
      visible = b.dataset.visibility === 'online';
      save('presence', visible ? 'online' : 'hidden');
      refresh();
    };
  });
}
export function initPresence() {
  void configReady.then(refresh);
  window.addEventListener('pagehide', disablePresence);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', e => {
    if (e.key !== 'lx.presence') return;
    visible = e.newValue !== 'hidden';
    refresh();
  });
}
