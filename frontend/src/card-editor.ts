import { CAST } from '../../shared/powers.ts';
import { cardLimit, validCard } from '../../shared/cards.ts';
import { players, fillCanvas, applyCard, syncCards } from './portraits.ts';
import { gameProfiles } from './accounts.ts';
import { $, modal, setState, show, button, icon, back } from './app.ts';

export function editor(v: (typeof players)[number]) {
  if (!gameProfiles.canEdit()) return;
  setState('help');
  const draft = { ...v };
  show(
    '编辑角色',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<div class="editor"><canvas id="sample" width="480" height="480"></canvas><div><label>自定名称（选填）<input placeholder="默认显示能力名" maxlength="6" id="nameInput" autocomplete="off"></label><label>能力名<input maxlength="8" id="abilityInput" autocomplete="off"></label></div></div>' +
      '<label class="filePick">选取本地图片<input id="pickFile" type="file" accept="image/jpeg,image/png,image/webp"></label>' +
      '<div id="framing">' +
      [
        ['zoom', '缩放', 1, 10],
        ['cx', '左右', 0, 100],
        ['cy', '上下', 0, 100],
      ]
        .map(
          ([id, label, min, max]) =>
            '<label>' +
            label +
            '<input id="' +
            id +
            '" type="range" min="' +
            min +
            '" max="' +
            max +
            '" step=".05"></label>',
        )
        .join('') +
      '</div>' +
      '<p id="editorMsg">发布后所有玩家都能看到新称呼和裁剪后的头像。原图不会上传。</p>' +
      '<div class="editActions"><button id="resetCard">恢复默认</button><button id="keepCard" class="primary">发布到当前服务器</button></div>',
  );
  const preview = () => {
    $('#framing').hidden = !draft.custom;
    fillCanvas($('#sample'), draft);
    $('#nameInput').value = draft.alias;
    $('#abilityInput').value = draft.ability;
    for (const key of ['zoom', 'cx', 'cy'] as const)
      document.querySelector<HTMLInputElement>('#' + key)!.value = String(draft[key]);
  };
  preview();
  for (const key of ['zoom', 'cx', 'cy'] as const)
    $('#' + key).oninput = (e) => {
      draft[key] = +(e.target as HTMLInputElement).value;
      fillCanvas($('#sample'), draft);
    };
  let temp: string | undefined;
  modal.addEventListener(
    'close',
    () => {
      if (temp) URL.revokeObjectURL(temp);
    },
    { once: true },
  );
  $('#pickFile').onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const msg = $('#editorMsg');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 16 * 1024 * 1024) {
      msg.textContent = '请选择小于 16 MB 的 JPG、PNG 或 WebP 图片。';
      return;
    }
    const image = new Image(),
      url = URL.createObjectURL(file);
    $('#keepCard').disabled = true;
    try {
      image.src = url;
      await image.decode();
    } catch {
      URL.revokeObjectURL(url);
      msg.textContent = '无法打开这张图片，请重新选择。';
      return;
    } finally {
      if ($('#keepCard')) $('#keepCard').disabled = false;
    }
    if (!modal.hasAttribute('open') || !msg.isConnected) {
      URL.revokeObjectURL(url);
      return;
    }
    if (temp) URL.revokeObjectURL(temp);
    temp = url;
    Object.assign(draft, { image, custom: true, cx: 50, cy: 50, zoom: 1 });
    $('#framing').hidden = false;
    fillCanvas($('#sample'), draft);
    for (const key of ['zoom', 'cx', 'cy'] as const)
      document.querySelector<HTMLInputElement>('#' + key)!.value = String(draft[key]);
  };
  $('#resetCard').onclick = () => {
    Object.assign(draft, CAST[v.index], {
      custom: false,

      image: new Image(),
      cx: 50,
      cy: 50,
      zoom: 1,
    });
    draft.image.src = v.url;
    preview();
  };
  $('#keepCard').onclick = async () => {
    const msg = $('#editorMsg'), save = $('#keepCard');
    let image = draft.custom ? draft.image.src : '';
    if (image.startsWith('blob:') || (draft.custom && (draft.zoom !== 1 || draft.cx !== 50 || draft.cy !== 50))) {
      for (const quality of [0.9, 0.76, 0.6, 0.4]) {
        image = $('#sample').toDataURL('image/jpeg', quality);
        if (image.length <= cardLimit) break;
      }
    }
    const card = { p: v.p, revision: draft.revision, image, alias: $('#nameInput').value.trim(),
      ability: $('#abilityInput').value.trim() || CAST[v.index].ability };
    if (!validCard(card)) {
      msg.textContent = '请检查图片大小，并去掉称呼里的特殊符号。';
      return;
    }
    save.disabled = true;
    msg.textContent = '正在发布…';
    try {
      const { revision } = await gameProfiles.publish(card);
      await applyCard({ ...card, revision });
      if (msg.isConnected) back();
    } catch (e) {
      msg.textContent = e instanceof Error ? e.message : '未能确认发布，请稍后重试。';
      save.disabled = false;
      void syncCards();
    }
  };
}
