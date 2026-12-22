import { watchEffect } from 'vue';
import { checkServer, directory } from './directory';
import { current, custom, recommended, selectBackend } from './config';
import './settings.css';

const tabs = { settings: '常规', bindings: '键位设置', help: '操作说明', handbook: '角色图鉴', advanced: '高级设置' };
export type SettingsTab = keyof typeof tabs;
export function settingsView(tab: SettingsTab, content: string) {
  return `<button class="close" data-action="closeSettings" aria-label="关闭设置">×</button>
    <div id="settingsPanel">
      <nav>${Object.entries(tabs)
        .map(([id, text]) => `<button data-action="${id}" aria-pressed="${id === tab}">${text}</button>`)
        .join('')}</nav>
      <section tabindex="0" aria-label="${tabs[tab]}">${content}</section>
    </div>`;
}
export const serverSettings = `
  <form id="backendForm">
    <div class="serverCheck"><strong id="backendStatus" role="status"></strong><button type="button" id="checkServer">重新检测</button></div>
    <p id="backendCurrent"></p>
    <p id="backendRecommended"></p>
    <label for="backendAddress">游戏服务器</label>
    <input id="backendAddress" type="url" inputmode="url" autocomplete="off" placeholder="https://…" required aria-describedby="backendHint">
    <p id="backendHint">仅连接你信任的服务器。切换后页面会刷新，账号和正式战绩按服务器独立保存。</p>
    <p role="alert" id="backendError"></p>
    <button class="primary" type="submit">保存并切换</button>
    <button class="secondary" type="button" id="backendReset">恢复默认服务器</button>
  </form>`;
export function bindServerSettings(inGame: boolean) {
  const form = document.querySelector<HTMLFormElement>('#backendForm')!;
  const address = form.querySelector<HTMLInputElement>('#backendAddress')!;
  const reset = form.querySelector<HTMLButtonElement>('#backendReset')!;
  const local = location.protocol === 'file:';
  form.querySelector('#backendCurrent')!.textContent = '当前 · ' + (current || '单人游戏与好友直连');
  form.querySelector('#backendRecommended')!.textContent = '默认服务器 · ' + (recommended || '暂不可用');
  address.value = custom || recommended;
  reset.disabled = !custom || inGame || local;
  address.disabled = inGame || local;
  form.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = address.disabled;
  if (address.disabled)
    form.querySelector('#backendHint')!.textContent = local
      ? '使用网页版可选择服务器。'
      : '请先结束对局，再切换服务器。';
  const apply = (value: string | null) => {
    if (address.disabled) return;
    try {
      selectBackend(value);
    } catch (error) {
      form.querySelector('#backendError')!.textContent = error instanceof Error ? error.message : '切换失败';
    }
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    apply(address.value);
  };
  reset.onclick = () => apply(null);
  directory.inspecting = true;
  form.querySelector<HTMLButtonElement>('#checkServer')!.onclick = checkServer;
  const stop = watchEffect(() => {
    form.querySelector('#backendStatus')!.textContent = directory.label;
  });
  return () => {
    stop();
    directory.inspecting = false;
  };
}
