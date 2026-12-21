import { pref, save } from '../preferences';
import { iceConfig, probeIce } from './ice';

export const iceSettings = `<section id="iceSettings">
 <div class="iceRow">
 <label class="rtcChoice"><input id="useStun" type="checkbox">跨网辅助 STUN</label>
 <select id="stunGroup" aria-label="STUN 节点"><option value="cn">国内 · 小米 / 哔哩哔哩</option><option value="global">海外 · Cloudflare / Google</option><option value="custom">自定义</option></select>
 </div>
 <textarea id="stunUrls" class="rtcText" hidden rows="2" aria-label="自定义 STUN 地址" placeholder="stun:example.org:3478"></textarea>
 <details id="relayOptions"><summary>直连困难？配置 TURN 中继</summary>
 <label class="rtcChoice"><input id="useTurn" type="checkbox">使用自己的 TURN 服务</label>
 <div id="relayFields" hidden>
 <textarea class="rtcText" id="turnUrls" rows="2" aria-label="TURN 地址" placeholder="turn:example.org:3478?transport=udp&#10;turns:example.org:443?transport=tcp"></textarea>
 <div class="iceRow"><input id="turnUser" aria-label="TURN 用户名" autocomplete="off" placeholder="TURN 用户名">
 <input id="turnPass" aria-label="TURN 密码" autocomplete="new-password" type="password" placeholder="TURN 密码"></div>
 <label class="rtcChoice"><input id="relayOnly" type="checkbox">仅用中继</label>
 <small>请使用可信服务的临时凭据，仅本次房间有效。中继可能产生流量费用。</small>
 </div></details>
 <button type="button" id="iceCheck">检测节点</button>
 <p id="iceResult" role="status"></p>
</section>`;

const input = (id: string) => document.querySelector<HTMLInputElement>('#' + id)!;
const group = () => document.querySelector<HTMLSelectElement>('#stunGroup')!;
const result = () => document.getElementById('iceResult')!;
function text(id: string) {
  return document.querySelector<HTMLTextAreaElement>('#' + id)!.value.trim();
}

export function readIceSettings(): RTCConfiguration | null {
  try {
    const stun = group().value;
    const relay = input('useTurn').checked
      ? {
          urls: text('turnUrls'),
          username: input('turnUser').value,
          credential: input('turnPass').value,
          only: input('relayOnly').checked,
        }
      : undefined;
    const enabled = input('useStun').checked && !relay?.only;
    const source = stun === 'custom' ? text('stunUrls') : stun;
    if (enabled && stun === 'custom' && !source.startsWith('stun:')) throw Error('请填写以 stun: 开头的地址。');
    return iceConfig(enabled ? source : '', relay);
  } catch (error) {
    result().textContent = error instanceof Error ? error.message : '请检查节点设置。';
    return null;
  }
}

export function bindIceSettings() {
  const panel = document.getElementById('iceSettings')!;
  const check = panel.querySelector<HTMLButtonElement>('#iceCheck')!;
  const status = result();
  const enabled = input('useStun'),
    turn = input('useTurn'),
    only = input('relayOnly'),
    select = group();
  enabled.checked = pref('stun', '1') === '1';
  select.value = pref('stunGroup', 'cn') === 'global' ? 'global' : 'cn';
  let controller: AbortController | undefined;
  const dialog = panel.closest('dialog')!;
  // The shared dialog can be closed or reused without a close event.
  const cleanup = new MutationObserver(() => {
    if (panel.isConnected && dialog.open) return;
    cleanup.disconnect();
    controller?.abort();
    panel.querySelector<HTMLInputElement>('#turnPass')!.value = '';
    panel.querySelector<HTMLInputElement>('#turnUser')!.value = '';
  });
  cleanup.observe(dialog, { childList: true, attributes: true, attributeFilter: ['open'] });
  function refresh() {
    controller?.abort();
    check.disabled = false;
    status.textContent = '';
    enabled.disabled = turn.checked && only.checked;
    select.disabled = !enabled.checked || enabled.disabled;
    document.getElementById('stunUrls')!.hidden = select.disabled || select.value !== 'custom';
    document.getElementById('relayFields')!.hidden = !turn.checked;
  }
  refresh();
  panel.oninput = refresh;
  panel.onchange = () => {
    refresh();
    save('stun', Number(enabled.checked));
    if (select.value !== 'custom') save('stunGroup', select.value);
  };
  check.onclick = async () => {
    const config = readIceSettings();
    if (!config) return;
    const services = (config.iceServers ?? []).flatMap((s) => [s.urls].flat().map((urls) => ({ ...s, urls })));
    if (!services.length) {
      status.textContent = '未启用外部节点，可尝试局域网直连。';
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    check.disabled = true;
    status.textContent = '正在获取连接地址…';
    const lines = await Promise.all(
      services.map(async (service) => {
        const ms = await probeIce(service, signal);
        return (
          service.urls +
          ' · ' +
          (ms === null
            ? '未获取到地址'
            : (service.credential ? '中继可用' : '已获取映射') + '（' + ms + ' ms）')
        );
      }),
    );
    if (signal.aborted || !panel.isConnected) return;
    status.textContent = lines.join('\n') + '\n耗时仅代表获取地址的时间。';
    check.disabled = false;
  };
}
