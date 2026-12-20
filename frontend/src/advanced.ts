import { current, custom, recommended, selectBackend } from './config';

export function advancedSettings(show: (title: string, html: string) => void) {
  show('高级设置', `
    <button data-action="back" class="close" aria-label="返回大厅">×</button>
    <form id="backendForm">
      <label for="backendAddress">游戏服务器</label>
      <p id="backendCurrent"></p>
      <p id="backendRecommended"></p>
      <input id="backendAddress" type="url" inputmode="url" autocomplete="off"
        placeholder="https://…" required aria-describedby="backendHint">
      <p id="backendHint">仅连接你信任的服务器。各服账号和正式战绩独立。加入服务器房间需选择同一服务器，好友直连不受影响。切换后页面会刷新。</p>
      <p role="alert" id="backendError"></p>
      <button class="primary" type="submit">保存并切换</button>
      <button class="secondary" type="button" id="backendReset">恢复推荐</button>
    </form>`);
  const form = document.querySelector<HTMLFormElement>('#backendForm')!;
  const address = form.querySelector<HTMLInputElement>('#backendAddress')!;
  const reset = form.querySelector<HTMLButtonElement>('#backendReset')!;
  form.querySelector('#backendCurrent')!.textContent = '当前 · ' + (current || '单机与好友直连');
  form.querySelector('#backendRecommended')!.textContent = '推荐 · ' + (recommended || '暂不可用');
  address.value = custom || recommended;
  reset.disabled = !custom;
  const apply = (value: string | null) => {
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
}
