'use strict';
const $ = (s) => document.querySelector(s);
const icon = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
const modal = $('#modal'),
  canvas = $('#field');
const pref = (k, d) => {
  try {
    return localStorage.getItem('lx.' + k) ?? d;
  } catch {
    return d;
  }
};
const save = (k, v) => {
  try {
    localStorage.setItem('lx.' + k, v);
  } catch {}
};
let selected = +pref('power', 0) || 0,
  difficulty = +pref('level', 1),
  sound = pref('sound', '1') === '1',
  audio;
const keyActions = {
  w: '向上',
  a: '向左',
  s: '向下',
  d: '向右',
  j: '普攻',
  shift: '冲刺',
  ' ': '闪避',
  q: '技能一',
  e: '技能二',
  r: '大招',
  t: '觉醒',
  f: '安放 / 拆除',
  g: '丢下炸药包',
  b: '装备商店',
  1: '烟雾弹',
  2: '闪光弹',
  3: '燃烧弹',
};
const keyOrder = ['w', 'a', 's', 'd', 'j', 'shift', ' ', 'q', 'e', 'r', 't', 'f', 'g', 'b', '1', '2', '3'];
const defaultBindings = () => Object.fromEntries(keyOrder.map((k) => [k, k]));
const keySymbols = {
  ' ': '空格',
  shift: 'Shift',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};
const allowedBinding = (k) =>
  typeof k === 'string' && (/^[a-z0-9]$/.test(k) || Object.prototype.hasOwnProperty.call(keySymbols, k));
let bindings = defaultBindings(),
  recording = null;
try {
  const saved = JSON.parse(pref('bindings', 'null'));
  const keys = keyOrder.map((k) => saved?.[k]);
  if (keys.every(allowedBinding) && new Set(keys).size === keyOrder.length)
    bindings = Object.fromEntries(keyOrder.map((k) => [k, saved[k]]));
} catch {}
const keyLabel = (k) => keySymbols[bindings[k]] || bindings[k].toUpperCase();
const keyGroup = (keys) => Array.from(keys, keyLabel).join(' ');
function bindingsMenu() {
  state = 'bindings';
  recording = null;
  show(
    '自定义键位',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<p>点击动作后按新键。重复的键会交换，鼠标左键始终可以普攻。</p><div class="bindingGrid">' +
      keyOrder
        .map((k, i) => '<button data-bind="' + i + '">' + keyActions[k] + '<kbd></kbd></button>')
        .join('') +
      '</div><p role="status" id="keyNote"></p><div class="keyOptions">' +
      button('resetKeys', '恢复默认', 'secondary') +
      button('back', '完成') +
      '</div>',
  );
  renderBindings();
}
function renderBindings(message = '更改自动保存在本机') {
  modal.querySelectorAll('[data-bind]').forEach((b) => {
    const k = keyOrder[b.dataset.bind];
    b.setAttribute('aria-pressed', recording === k);
    b.querySelector('kbd').textContent = recording === k ? '按键…' : keyLabel(k);
  });
  $('#keyNote').textContent = message;
}
function applyKeys() {
  save('bindings', JSON.stringify(bindings));
  recording = null;
  choose(selected, difficulty);
  renderBindings();
}
function recordKey(e) {
  e.preventDefault();
  if (e.repeat) return;
  if (e.key === 'Escape') {
    recording = null;
    renderBindings();
    return;
  }
  const next = physicalKey(e);
  if (!allowedBinding(next) || e.altKey || e.ctrlKey || e.metaKey)
    return renderBindings('请选择字母、数字、方向键、空格或 Shift');
  const other = keyOrder.find((k) => bindings[k] === next);
  if (other) bindings[other] = bindings[recording];
  bindings[recording] = next;
  applyKeys();
}

const formats = { solo: '个人乱斗', bomb: '爆破', tower: '推塔', spy:'卧底' };
const savedMap = Number(pref('map', -1));
let chosenMap = Number.isInteger(savedMap) && arenas[savedMap] ? savedMap : -1;
const mapLabel = () => arenas[chosenMap]?.name || '随机地图';
const resolveMap = () => chosenMap < 0 ? Math.floor(Math.random() * arenas.length) : chosenMap;
const savedFormat = pref('format', 'solo');
let format = Object.prototype.hasOwnProperty.call(formats, savedFormat) ? savedFormat : 'solo',
  size = format==='spy' ? savedSpySize() : pref('size', '3') === '5' ? 5 : 3,
  room = null;
function savedSpySize() {
  const value=Number(pref('spySize',8));
  return undercover.sizes.includes(value)?value:8;
}
$('#spySize').innerHTML=undercover.sizes.map(n=>'<option value="'+n+'">'+n+' 人</option>').join('');
$('#spySize').onchange=e=>{size=Number(e.target.value);selectFormat();};
const modeTitle = (mode, n) => mode==='spy' ? n+' 人卧底' : (mode === 'solo' ? formats.solo : n + 'v' + n + ' ' + formats[mode]);
function showHealth() {
  const info = $('#detail h3 small');
  if (info) info.textContent = POWERS[selected].type + ' · ' + baseHealth(selected, format) + ' HP';
}
function selectFormat() {
  for (const node of document.querySelectorAll('[data-format]'))
    node.setAttribute('aria-pressed', node.dataset.format === format);
  for (const node of document.querySelectorAll('[data-size]'))
    node.setAttribute('aria-pressed', +node.dataset.size === size);
  $('#mapPick').textContent = mapLabel() + ' ▾';
  $('#modeName').textContent = modeTitle(format, size);
  $('#modePeople').textContent = '1 玩家 + ' + (format === 'solo' ? 7 : format==='spy' ? size-1 : size*2-1) + ' AI';
  $('#spySize').hidden = format !== 'spy';
  if(format==='spy') $('#spySize').value=size;
  $('#sizes').hidden = format === 'solo' || format==='spy';
  $('#soloSize').hidden = format !== 'solo';
  showHealth();
  save('format', format);
  save(format==='spy'?'spySize':'size',size);
}
selectFormat();
let state = 'lobby',
  match,
  renderer;
function beep(kind) {
  if (!sound) return;
  try {
    playTone(kind);
  } catch {
    // 有些内置浏览器禁止创建音频上下文，音效失败不能阻断菜单点击。
    sound = false;
    showSound();
  }
}
function playTone(kind) {
  if (!audio) audio = new AudioContext();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  const [start, end, duration, type] = {
    pick: [520, 890, 0.085],
    start: [230, 930, 0.27],
    shot: [420, 92, 0.086, 'triangle'],
    skill: [200, 52, 0.26, 'sawtooth'],
    hit: [126, 33, 0.12, 'square'],
    kill: [580, 1450, 0.32],
    item: [620, 1260, 0.23],
    win: [330, 1320, 0.75],
    lose: [230, 55, 0.6, 'triangle'],
  }[kind] || [390, 670, 0.08];
  let osc = audio.createOscillator(),
    gain = audio.createGain(),
    now = audio.currentTime;
  osc.type = type || 'sine';
  osc.frequency.value = start;
  osc.frequency.exponentialRampToValueAtTime(end, now + duration);
  gain.gain.setValueAtTime(kind === 'shot' || type === 'square' || type === 'sawtooth' ? 0.027 : 0.07, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start();
  osc.stop(now + duration);
}
function showSound() {
  document.querySelectorAll('[data-action=sound]').forEach((b) => {
    b.innerHTML = icon(sound ? 'sound' : 'mute');
    b.title = sound ? '关闭音效' : '开启音效';
    b.setAttribute('aria-pressed', sound);
  });
}
let storyMode = pref('roster', 'cards') === 'cards';
function cardFor(p) {
  return storyMode ? players.find((a) => a.p === p) : null;
}
function selection() {
  const saved = Number(pref(storyMode ? 'card' : 'power', 0));
  return (storyMode ? cardFor(saved) : saved >= 0 && saved < 18) ? saved : 0;
}
function roster(extra) {
  const grid = $('#powers');
  grid.classList.toggle('extra', !storyMode && extra);
  $('#lobby').classList.toggle('characterMode', storyMode);
  $('#modeBtn').textContent = storyMode ? '自由模式' : '角色模式';
  $('#pickTitle').textContent = storyMode ? '选择出战角色' : '选择超能力';
  $('#changePage').dataset.action = storyMode ? 'edit' : 'roster';
  $('#changePage').innerHTML = (storyMode ? '编辑角色' : extra ? '返回第一页' : '更多能力') + icon('arrow');
  grid.textContent = '';
  if (storyMode) {
    for (const card of players) {
      const btn = document.createElement('button');
      btn.dataset.power = card.p;
      btn.className = 'power portrait';
      btn.style.setProperty('--tint', card.color);
      btn.title = [card.alias, card.ability, card.role].filter(Boolean).join(' · ');
      const img = document.createElement('canvas');
      img.width = 360;
      img.height = 315;
      fillCanvas(img, card, true);
      const caption = document.createElement('span');
      caption.textContent = card.alias || card.ability;
      btn.append(img, caption);
      grid.append(btn);
    }
  } else {
    grid.innerHTML = POWERS.slice(0, 18)
      .map((p, i) =>
        i >= 8 === extra
          ? '<button class="power" data-power="' +
            i +
            '" style="--tint:' +
            p.color +
            '">' +
            icon('p' + i) +
            p.name +
            '</button>'
          : '',
      )
      .join('');
  }
}
function choose(p, l, refresh = false) {
  selected = (storyMode ? cardFor(p) : p < 18 && POWERS[p]) ? p : 0;
  const hero = cardFor(selected);
  difficulty = LEVELS[l] ? l : 1;
  save(storyMode ? 'card' : 'power', selected);
  save('level', difficulty);
  const power = POWERS[selected];
  document.documentElement.style.setProperty('--accent', hero?.color || power.color);
  if (refresh || !document.querySelector('[data-power="' + selected + '"]')) roster(selected >= 8);
  document
    .querySelectorAll('[data-power]')
    .forEach((b) => b.setAttribute('aria-pressed', +b.dataset.power === selected));
  document
    .querySelectorAll('[data-level]')
    .forEach(b => b.setAttribute('aria-pressed', +b.dataset.level === difficulty));
  {
    const splash = document.createElement('canvas');
    splash.width = splash.height = 900;
    fillCanvas(splash, hero || players[selected % players.length]);
    $('#splash').textContent = '';
    $('#splash').append(splash);
  }
  if (hero) {
    const label = hero.alias || hero.ability;
    $('#profileIndex').textContent =
      'NO. 0' + (hero.index + 1) + '    /    ' + (hero.alias ? hero.role : '超能力');
    $('#callSign').textContent = label;
    $('#callSign').classList.toggle('long', label.length > 4);
    $('#signature').textContent = hero.alias ? hero.ability : hero.role;
  }
  $('#detail').innerHTML =
    '<h3><span></span><small></small><button id="guideBtn" data-action="moves">技能详解 ↗</button></h3><div class="skills">' +
    power.skills
      .map(
        ([name, desc, cost, cd], i) =>
          '<div title="' + skillNotes[selected][i] + ' 消耗 ' +
          cost +
          ' 体力，冷却 ' +
          cd +
          ' 秒"><kbd>' +
          keyLabel('qer'[i]) +
          '</kbd>' +
          name +
          '<small>' +
          desc +
          '</small></div>',
      )
      .join('') +
    '</div>';
  $('#detail h3 span').textContent = hero ? hero.ability : power.title;
  showHealth();
}
selected = selection();
stored('getAll')
  .then(async (list) => {
    await Promise.allSettled(list.map(updateCard));
    if (state === 'lobby' && list.length) choose(selected, difficulty, true);
  })
  .catch(() => {});
const levelOrder = [4, 0, 1, 2, 3];
$('#levels').innerHTML = levelOrder.map(
  (id, i) =>
    '<button data-level="' +
    id +
    '" title="' +
    LEVELS[id].desc +
    '"><span class="signal">' +
    levelOrder
      .map((_, j) => '<i style="height:' + (24 + 19 * j) + '%;opacity:' + (i >= j ? 1 : 0.18) + '"></i>')
      .join('') +
    '</span>' +
    LEVELS[id].name +
    '</button>',
).join('');
choose(selected, difficulty);
showSound();

const held = new Set();
let casts = {},
  previewKey = '',
  fingerAim = null;
let queue = [],
  mouse = null,
  stick = { x: 0, y: 0, id: null },
  shooting = false,
  clock = 0,
  lastTick = 0;
function clearInput() {
  $('#liveBoard').hidden = true;
  held.clear();
  previewKey = '';
  fingerAim = null;
  casts = {};
  queue = [];
  shooting = false;
  stick = { x: 0, y: 0, id: null };
  $('#stick i').style.transform = '';
}
const button = (action, txt, css = 'primary') =>
  '<button class="' + css + '" data-action="' + action + '">' + txt + '</button>';
const betaGroup = '1141011120';
function groupInvite() {
  return '<div class="groupInvite"><div><span>内测 QQ 群</span><strong>' + betaGroup +
    '</strong></div><button type="button" data-action="copyGroup" aria-live="polite">复制群号</button></div>';
}
function showBulletin(page) {
  state = 'help';
  const pages = [
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 1</div><div class="betaTitle">欢迎加入<br>内测群！</div></div>' +
      groupInvite() + '<p>点击「注册账号」即可自行注册。<br>现在国内用户也可以直接注册账号，欢迎加入灵犀宇宙！</p>' +
      '<div class="betaActions">' + button('register','注册账号','betaRegister') + button('back','进入游戏' + icon('arrow'),'primary') + '</div></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 2</div><div class="betaTitle">后端部署完成<br>体验持续优化！</div></div>' +
      '<p><strong>灵犀宇宙已经完成账号后端部署。</strong></p><p>我们接入了独立的云端账号服务，优化了注册、登录和跨设备访问体验。国内用户现在也可以正常注册和登录。</p>' +
      '<p>同时，我们正在持续改善服务稳定性。若服务器因空闲进入休眠，首次访问可能需要一些唤醒时间；登录时请稍候，页面会提示当前状态。</p><p>感谢每一位玩家的支持与反馈，我们会继续优化联机和游戏体验！</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 3</div><div class="betaTitle">上线后<br>确认在线状态</div></div>' +
      '<p><strong>进入游戏后，记得检查自己的在线状态。</strong></p>' +
      '<p>如果希望好友知道你已上线、方便互相邀请，请在在线状态菜单中确认已开启在线状态。</p>' +
      '<p>如果暂时不想被好友打扰，也可以主动切换为离线状态。状态设置后，记得确认显示结果符合自己的选择。</p>' +
      '<p>祝大家游戏愉快，记得和朋友一起开黑！</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 4</div><div class="betaTitle">主线任务<br>全模式上线！</div></div>' +
      '<p><strong>个人乱斗、爆破、推塔都新增了主线任务！</strong></p>' +
      '<p>八张地图各有一段故事，每局你都有三项个人任务。打开「剧情任务」查看目标，先去地图上标着青色菱形的联络站吧。</p>' +
      '<p>每完成一项任务，就会自动获得经验、金币和生命回复。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 5</div><div class="betaTitle">卧底模式<br>绝密快递</div></div>' +
      '<p><strong>八张地图，5–10 人。你身边的护送者，也可能刚刚调换了包裹。</strong></p>' +
      '<p>快递员要在 12 分钟内送达 5 件真件，或找出并淘汰全部卧底。卧底可调包、断电、伪造证据，送达 3 件假件、人数追平或拖到超时即可获胜。</p>' +
      '<p>在大厅选择「卧底」，可单人练习或邀请好友。按住 '+keyLabel('f')+' 取件、验货和救援，到中央站开会投票。别忘了，倒地后只有 15 秒可以获救！</p></div>'
  ];
  const last = pages.length - 1;
  page = Math.max(0, Math.min(last, page ?? last));
  const prev = page > 0 ? button('bulletin' + (page - 1),'上一则','secondary') : '<span></span>';
  const next = page < last ? button('bulletin' + (page + 1),'下一则公告 →') : button('back','进入游戏' + icon('arrow'));
  show('灵犀宇宙公告 · ' + (page + 1) + '/' + pages.length,
    '<div class="betaPages">' + pages[page] + '<div class="betaActions">' + prev + next + '</div></div>' +
    button('back',icon('cross')+'<span class="sr">关闭公告</span>','close'));
}
async function copyGroup(btn) {
  try {
    await navigator.clipboard.writeText(betaGroup);
    btn.textContent='已复制';
  } catch {
    const range=document.createRange();
    range.selectNodeContents(btn.closest('.groupInvite').querySelector('strong'));
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    btn.textContent='请手动复制';
  }
  setTimeout(()=>{btn.textContent='复制群号';},2200);
}
function show(title, html) {
  clearInput();
  modal.innerHTML = '<h2 id="menuTitle">' + title + '</h2>' + html;
  modal.classList.toggle('bulletin', !!modal.querySelector('.betaNotice'));
  modal.classList.toggle('picker', !!modal.querySelector('.roomPanel'));
  modal.scrollTop = 0;
  if (modal.hasAttribute('open')) return;
  // 部分旧浏览器和内置网页不支持原生对话框，仍可在页面内打开菜单。
  if (typeof modal.showModal === 'function' && typeof modal.close === 'function') {
    try {
      modal.showModal();
      if (modal.hasAttribute('open')) return;
    } catch {}
  }
  document.body.classList.add('menuOpen');
  modal.setAttribute('open', '');
  modal.focus();
}
function closeMenu() {
  if (!modal.hasAttribute('open')) return;
  if (!document.body.classList.contains('menuOpen')) return modal.close();
  document.body.classList.remove('menuOpen');
  modal.removeAttribute('open');
  modal.dispatchEvent(new Event('close'));
}
function editor() {
  state = 'help';
  const v = cardFor(selected);
  const draft = { ...v };
  show(
    '编辑角色',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<div class="editor"><canvas id="sample" width="400" height="400"></canvas><div><label>自定名称（选填）<input placeholder="默认显示能力名" maxlength="6" id="nameInput" autocomplete="off"></label><label>能力名<input maxlength="8" id="abilityInput" autocomplete="off"></label></div></div>' +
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
      '<p id="editorMsg">名字和图片只保存在这台设备的浏览器中。修改显示名称不会改变战斗效果。</p>' +
      '<div class="editActions"><button id="resetCard">恢复默认</button><button id="keepCard" class="primary">保存角色</button></div>',
  );
  const preview = () => {
    $('#framing').hidden = !draft.custom;
    fillCanvas($('#sample'), draft);
    $('#nameInput').value = draft.alias;
    $('#abilityInput').value = draft.ability;
    for (const key of ['zoom', 'cx', 'cy']) $('#' + key).value = draft[key];
  };
  preview();
  for (const key of ['zoom', 'cx', 'cy'])
    $('#' + key).oninput = (e) => {
      draft[key] = +e.target.value;
      fillCanvas($('#sample'), draft);
    };
  let temp;
  modal.addEventListener(
    'close',
    () => {
      if (temp) URL.revokeObjectURL(temp);
    },
    { once: true },
  );
  $('#pickFile').onchange = async (e) => {
    const file = e.target.files[0];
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
    Object.assign(draft, { file, image, custom: true, cx: 50, cy: 50, zoom: 1 });
    $('#framing').hidden = false;
    fillCanvas($('#sample'), draft);
    for (const key of ['zoom', 'cx', 'cy']) $('#' + key).value = draft[key];
  };
  $('#resetCard').onclick = () => {
    Object.assign(draft, CAST[v.index], {
      custom: false,
      file: null,
      image: new Image(),
      cx: 50,
      cy: 50,
      zoom: 1,
    });
    draft.image.src = v.url;
    preview();
  };
  $('#keepCard').onclick = async () => {
    const { index, cx, cy, zoom, file } = draft;
    const data = {
      index,
      cx,
      cy,
      zoom,
      file,
      nameVersion: 2,
      alias: $('#nameInput').value.trim(),
      ability: $('#abilityInput').value.trim() || CAST[index].ability,
    };
    const msg = $('#editorMsg');
    $('#keepCard').disabled = true;
    try {
      await updateCard(data);
    } catch {
      msg.textContent = '图片读取失败，请重试。';
      $('#keepCard').disabled = false;
      return;
    }
    choose(selected, difficulty, true);
    try {
      await stored('put', index, data);
    } catch {
      msg.textContent = '浏览器未允许存储，图片仅在当前页面生效。关闭此窗口即可试玩。';
      return;
    }
    if (msg.isConnected) back();
  };
}
// 用户自定名称只作为纯文本写入界面。
function displayName(p) {
  const v = cardFor(p),
    span = document.createElement('span');
  span.textContent = v ? [v.alias, v.ability].filter(Boolean).join(' · ') : POWERS[p].title;
  return span.innerHTML;
}

function moves(p) {
  const type = POWERS[p].type;
  return '<p><strong>' + type + '</strong>　' + schoolGuide[type] + '</p>' + POWERS[p].skills.map(([n, , cost, cd], i) =>
    '<article class="moveNote"><kbd>' + keyLabel('qer'[i]) + '</kbd> <strong>' + n +
    '</strong><small>' + cost + ' 体力 · 冷却 ' + cd + ' 秒</small><p>' + skillNotes[p][i] + '</p></article>').join('');
}
function moveGuide() {
  state = 'help';
  show('技能详解', button('back', icon('cross'), 'close') + '<p>' + displayName(selected) + ' · ' +
    (cardFor(selected)?.role || POWERS[selected].type) + ' · ' + baseHealth(selected, format) + ' HP</p>' +
    moves(selected) + '<p>以上为基础数值。大招蓄力 0.55 秒，强控可以打断。装备和状态会改变实际效果。</p>' +
    button('back', '返回选人', 'secondary'));
}
function mapMenu() {
  state = 'help';
  const rule = {
    spy: '绝密快递 · 金色取件，中央验货，青色签收',
    solo: '8 人乱斗 · 躲开风暴，争夺中心补给',
    bomb: '抢 8 · 7 比 7 后加赛，领先 2 局获胜',
    tower: '上中下三路 · 打穿任一路的两座塔，摧毁核心',
  };
  const cards = [{ name: '随机地图', detail: '每场随机抽取' }, ...arenas].map((a, i) =>
    '<button data-action="pickMap" data-map="' + (i - 1) + '" aria-pressed="' + (chosenMap === i - 1) + '">' +
    (i ? '<canvas width="212" height="212"></canvas>' : '<span aria-hidden="true">?</span>') +
    '<b>' + a.name + '</b><small>' + a.detail + '</small></button>');
  show('选择地图', button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
    '<p>' + rule[format] + '</p><div class="mapGrid">' + cards.join('') +
    '</div><p>联机跟随房主。每人有三项地图剧情任务，完成自动获得经验、金币和生命；青色菱形是联络站。另有共享支线，沿小地图信封取件，再送达签收站，回复 60 生命和全部体力，团战另得 200 金。</p>');
  const note = modal.querySelector('.mapGrid + p');
  if(format==='spy') note.textContent='每张地图都有六处收发点。中央监控区可验货或召开会议，卧底可调包、伪造线索或切断电力。';
  const guide = note.textContent;
  for (const btn of modal.querySelectorAll('[data-map]')) {
    const map = arenas[btn.dataset.map];
    btn.onmouseenter = btn.onfocus = () => { note.textContent = map ? map.story + ' ' + guide : guide; };
  }
  modal.querySelectorAll('.mapGrid canvas').forEach((tile, id) => mapPreview(tile, id, format));
}
function help() {
  state = 'help';
  show(
    '操作说明',
    button('back', icon('cross'), 'close') +
      '<p><strong>卧底</strong>　12 分钟内送达 5 件真件或淘汰全部卧底。卧底送达 3 件假件、人数追平或拖至超时获胜。按住 '+keyLabel('f')+' 取件、验货、交付、救援或开会。所有人都能互相攻击，倒地 15 秒内可以获救。票数相同无人出局。</p>' +
      '<p><strong>个人乱斗</strong>　躲开风暴，生存到最后。</p><p><strong>爆破</strong>　首局随机决定攻守，之后每局换边。每局从攻方随机选一人持包。先赢 8 局获胜，若打到 7 比 7，则加赛至一方领先 2 局。进攻方在 85 秒内到 A 或 B 点，站定按住 ' +
      keyLabel('f') +
      ' 或触屏按钮 3 秒安放。守方须在引爆前的 30 秒内长按 3 秒拆除。移动或松手会中断。</p><p><strong>推塔</strong>　开战 30 秒后三路出兵，之后每 45 秒一波。摧毁任一路的外塔和内塔，再击破水晶。外塔全队每人 +300 金币、100 经验，内塔 +450 金币、150 经验。拆塔前 12 秒内伤害过该塔再得 150 金币、50 经验。水晶减伤 25%，多人集火最高 55%。获得经验、攻击小兵或野怪都能回血。己方塔后有血包，靠近核心也能回血。</p>' +
      '<div class="help-grid">' +
      [
        [keyGroup('wasd'), '移动'],
        ['左键 / ' + keyLabel('j'), '持续普攻'],
        [keyGroup('qer'), '松开施放'],
        [keyLabel('f'), '安放 / 拆除'],
        [keyLabel('g'), '丢下炸药包'],
        [keyLabel('b'), '装备商店'],
        [keyGroup('123'), '烟 / 闪 / 火'],
        [keyLabel('shift'), '冲刺'],
        [keyLabel(' '), '闪避'],
        [keyLabel('t'), '满能量觉醒'],
        ['Tab', '按住查看本局战绩'],
        ['Esc', '取消 / 菜单'],
      ]
        .map(([a, b]) => '<span><kbd>' + a + '</kbd>' + b + '</span>')
        .join('') +
      '</div>' +
      '<p>按住 ' +
      keyGroup('qer') +
      ' 查看范围，移动鼠标瞄准，松开施放。按 Esc 取消瞄准。手机拖动技能键瞄准，轻点自动选敌。</p>' +
      '<p>大招蓄力 0.55 秒，眩晕和强制位移可打断蓄力、连斩、锁定和拆装。草丛能隐藏行踪，近身或开火会暴露。红蓝守卫提供 35 秒增益，击败后 180 秒刷新。普通野怪 120 秒刷新。</p><p>打破箱子拾取补给。体力不足时强行施法会过载 2.4 秒。乱斗可进化两次，觉醒会重置技能冷却并强化攻击 8 秒。</p>' +
      '<p><strong>' +
      LEVELS[difficulty].name +
      '模式</strong>　' +
      LEVELS[difficulty].desc +
      '</p>' +
      button('back', '知道了'),
  );
}
function showShop(open) {
  if (open && (!match?.teamGame || state !== 'battle')) return;
  $('#store').hidden = !open;
  (open ? $('#store') : $('#gearHud')).append($('#readyButton'));
  $('#shopToggle').setAttribute('aria-expanded', String(open));
  if (open) {
    clearInput();
    toggleChat(false);
  }
}
let shoppingRound = 0;
function setupShop() {
  shoppingRound = 0;
  $('#readyButton').hidden = true;
  showShop(false);
  $('#gearHud').hidden = !match.teamGame;
  if (!match.teamGame) return;
  const bomb = match.mode === 'bomb';
  $('#belt').hidden = !bomb;
  $('#currencyName').textContent = bomb ? '赏金' : '金币';
  $('#goods').innerHTML = equipment
    .map((o, i) => {
      if (o.mode && o.mode !== match.mode) return '';
      return (
        '<button data-buy="' +
        i +
        '"><span>' +
        icon(o.icon) +
        '</span><span><b>' +
        o.name +
        (o.r ? ' · ' + keyLabel(String(i - 3)) : '') +
        '</b><small>' +
        o.desc +
        '</small></span><em></em></button>'
      );
    })
    .join('');
  $('#storeInfo').textContent = bomb
    ? (renderer.touch ? '按住左上角投掷物拖动，松手投掷。' :
      '按住 ' + keyGroup('123') + ' 瞄准，松手投掷。') + '每种最多 2 枚。'
    : '常规装备可升 5 阶，每次进阶追加初始效果的 35%。';
  refreshShop();
}
function refreshShop() {
  if (!match.teamGame) return;
  const m = match.me;
  const put = (node, s) => {
    if (node.textContent !== s) node.textContent = s;
  };
  const readyButton = $('#readyButton');
  readyButton.hidden = !clock;
  if (clock > 0) {
    const { ready, total } = match.shoppingStatus();
    readyButton.disabled = match.readySeats.includes(m.id);
    const title = readyButton.disabled ? '已确认' : '确认开战';
    put(readyButton, title + ' · ' + ready + '/' + total + ' 人 · ' + Math.ceil(clock) + 's');
    if (shoppingRound !== match.round) {
      shoppingRound = match.round;
      if (state === 'battle') showShop(true);
    }
  } else if (shoppingRound) {
    shoppingRound = 0;
    showShop(false);
  }
  put($('#wallet'), keyLabel('b') + ' 商店 · ' + m.gold);
  $('#xpTrack').style.width = (m.level >= levelCap ? 100 : Math.floor(m.xp)) + '%';
  if (match.mode === 'bomb') {
    for (const k of utilityKeys) {
      const i = utilityIndex(k),
        btn = $('#belt [data-input="' + k + '"]');
      put(btn, keyLabel(k) + ' ' + ['烟', '闪', '火'][i - 4] + '×' + m.gear[i]);
      btn.disabled = m.dead;
      btn.classList.toggle('empty', !m.gear[i]);
      const usage = m.gear[i] ? '按住瞄准，松手投掷' : '点击打开商店';
      const title = equipment[i].name + ' · ' + usage;
      if (btn.title !== title) btn.title = title;
    }
    $('#dropPack').hidden = match.bomb.owner !== m.id || m.dead;
    put($('#dropPack'), keyLabel('g') + ' 丢包');
  }
  if ($('#store').hidden) return;
  put($('#balance'), String(m.gold));
  put(
    $('#rankLine'),
    'Lv.' + m.level + ' · ' + (m.level >= levelCap ? '已满级' : Math.floor(m.xp) + ' / 100 经验'),
  );
  for (const btn of $('#goods').children) {
    const i = Number(btn.dataset.buy),
      o = equipment[i];
    btn.disabled = !!match.pauseRound || !canBuy(match.mode, m, i);
    const owned = m.gear[i] >= gearLimit(i);
    btn.classList.toggle('owned', owned);
    put(btn.querySelector('em'), owned ? (o.r || gearLimit(i) > 1 ? '已满' : '已装备') : String(gearPrice(m, i)));
    if (gearLimit(i) > 2) put(btn.querySelector('b'), o.name + ' · ' + m.gear[i] + '/5');
    if (o.r) put(btn.querySelector('b'), o.name + ' · ' + keyLabel(String(i - 3)) + (m.gear[i] ? ' ×' + m.gear[i] : ''));
  }
}
function storySummary(b) {
  if (b.storyEnabled === false) return '房主使用旧版，剧情任务未启用';
  const tasks = b.storyMissions().filter((q, i) => b.me.story.done & (1 << i));
  return '剧情任务 ' + tasks.length + '/3 · +' + tasks.reduce((n,q) => n+q.xp,0) +
    ' 经验 · +' + tasks.reduce((n,q) => n+q.gold,0) + ' 金币';
}
function refreshStory(reset = false) {
  if(match.caseFile) return;
  const b = match, f = b.me, hud = $('#storyHud'), list = $('#storyList');
  if (reset) {
    hud.open = innerWidth >= 950 && innerHeight >= 620;
    list.textContent = '';
    for (const q of b.storyMissions()) {
      const row = document.createElement('section');
      row.innerHTML = '<b></b><small></small><progress></progress><span></span>';
      row.querySelector('b').textContent = q.title;
      row.querySelector('small').textContent = q.text;
      list.append(row);
    }
  }
  const enabled = b.storyEnabled !== false;
  list.hidden = !enabled;
  const progress = b.storyProgress(f);
  const quests = b.storyMissions();
  const count = quests.filter((q,i) => f.story.done & (1 << i)).length;
  const heading = enabled ? '剧情任务 ' + count + '/3' + (!b.teamGame ? ' · ' + f.gold + ' 金' : '') : '剧情任务 · 房主需刷新';
  if ($('#storyTitle').textContent !== heading) $('#storyTitle').textContent = heading;
  quests.forEach((q,i) => {
    const row = list.children[i], done = !!(f.story.done & (1 << i));
    const current = done ? q.target : Math.min(q.target, Math.floor(progress[i]));
    row.classList.toggle('complete', done);
    const bar = row.querySelector('progress');
    if (bar.max !== q.target) bar.max = q.target;
    if (bar.value !== current) bar.value = current;
    const message = (done ? '已领取' : current + '/' + q.target) +
      ' · +' + q.xp + '经验 · +' + q.hp + '生命 · +' + q.gold + '金';
    const line = row.querySelector('span');
    if (line.textContent !== message) line.textContent = message;
  });
  const supply = $('#storySupply');
  supply.hidden = b.teamGame || !enabled;
  supply.disabled = !!clock || f.dead || f.gold < 100 || (f.hp >= f.max && f.energy >= 100);
}
function start(config = null) {
  if (config) clearInterval(room.countdown);
  closeMenu();
  // 关闭对话框会把焦点还给大厅按钮，避免回车再次打开匹配。
  document.activeElement.blur();
  clearInput();
  mouse = null;
  state = 'battle';
  lastTick = performance.now();
  $('#lobby').hidden = true;
  $('#game').hidden = false;
  window.scrollTo(0, 0);
  if (!renderer) renderer = new View(canvas);
  const opts = config ? {...config,client:!room.host} : { mode: format, size, map: resolveMap() };
  match = new Battle(
    config ? config.seats[0].p : selected,
    config ? config.level : difficulty,
    beep,
    config ? onlineCards() : storyMode ? players : null,
    opts,
  );
  if (config) match.me = match.fighters[room.slot];
  startBattleChat(!!config);
  clock = match.teamGame ? shoppingSeconds : 3;
  setupShop();
  setupCase();
  refreshStory(true);
  resetMetrics();
  $('#interact').hidden = opts.mode !== 'bomb';
  renderer.draw(match, null, clock);
  beep('start');
}
function pause() {
  if (state !== 'battle') return;
  toggleChat(false);
  showShop(false);
  state = 'paused';
  const p = POWERS[match.me.p];
  show(
    match.online ? '联机对战仍在进行' : '对战暂停',
    '<p><strong>' +
      arenas[match.map].name + ' · ' + LEVELS[match.level].name +
      ' · ' +
      (match.online ? abilityLabel(match.me.p) : displayName(selected)) +
      '</strong>　生存 ' +
      timeText(match.me.eliminatedAt ?? match.time) +
      '　击败 ' +
      match.me.kills +
      '</p>' +
      moves(match.me.p) +
      '<p>按住左键攻击。按住 ' +
      keyGroup('qer') +
      ' 瞄准，松开施放。' +
      keyLabel('shift') +
      ' 冲刺，' +
      keyLabel(' ') +
      ' 闪避，' +
      keyLabel('t') +
      ' 觉醒。</p>' +
      button('resume', '继续对战') +
      button('home', match.online ? (room?.host ? '解散房间' : '离开对局') : '返回大厅', 'secondary'),
  );
}
function resume() {
  clearInput();
  state = 'battle';
  closeMenu();
  lastTick = performance.now();
  resetMetrics();
}
function evolve() {
  state = 'evolve';
  beep('item');
  show(
    '超能力进化',
    '<p>对战已暂停，选择本局强化效果。</p>' +
      UPGRADES.map(
        (u, i) =>
          '<button class="choice" data-evolve="' +
          i +
          '"><b><kbd>' +
          (i + 1) +
          '</kbd>　' +
          u.name +
          '</b><small>' +
          u.text +
          '</small></button>',
      ).join(''),
  );
}
function pickUpgrade(i) {
  match.evolve(match.me, i);
  resume();
  beep('start');
}
function finish() {
  state = 'end';
  let f = match.me,
    won = match.rank === 1;
  if(match.caseFile) return finishCase(won);
  const gold = match.fighters[match.mvpId] || match.bestPlayer();
  const silver = match.fighters[match.silverId] || match.bestPlayer(false, true);
  gameProfiles.record(won, gold === f, silver === f);
  const medal = '<div id="medal"></div><p class="storyResult">' + storySummary(match) + '</p>';
  function showMedal() {
    for (const star of [gold, silver]) {
      if (!star) continue;
      const first = star === gold;
      const card = document.createElement('section');
      card.className = first ? 'gold' : 'silver';
      card.innerHTML = '<b>MVP</b><span></span><small></small>';
      card.querySelector('span').textContent = (match.teamGame ? (first ? '胜方' : '败方') : (first ? '冠军' : '银牌')) +
        ' · ' + star.name + (star === f ? ' · 你' : '');
      card.querySelector('small').textContent = star.kills + ' 击败 · ' + star.assists + ' 助攻 · ' +
        Math.round(star.total) + ' 伤害' + (match.mode === 'tower' ? ' · 攻城 ' + Math.round(star.siegeDamage) +
        ' · 参与拆塔 ' + star.towerTakes : '') + (star.objectives ? ' · 目标分 ' + star.objectives : '');
      $('#medal').append(card);
    }
  }
  beep(won ? 'win' : 'lose');
  if (match.teamGame || match.online) {
    const m = match;
    const result = m.teamGame
      ? won
        ? '团队胜利'
        : '团队失利'
      : won
        ? '对战胜利'
        : '本局第 ' + m.rank + ' 名';
    const summary =
      m.mode === 'bomb'
        ? m.score[0] + ' ∶ ' + m.score[1] + '　' + m.reason
        : m.mode === 'tower'
          ? '敌我核心攻防 · ' + m.reason
          : m.fastForward
            ? '个人乱斗 · AI 残局已快进'
            : '个人乱斗';
    const order = m.fighters
      .slice()
      .sort((a, b) => (m.teamGame ? a.team - b.team || m.performance(b) - m.performance(a) : a.rank - b.rank));
    const rows = order
      .map(
        (v) =>
          '<div class="scoreRow"><b style="color:' +
          (v === f ? LIME : m.teamGame ? TEAM_COLORS[v.team] : WHITE) +
          '"></b><span>' +
          v.kills +
          ' / ' +
          v.deaths + ' / ' + v.assists +
          '</span><span>' +
          Math.round(v.total) + (m.mode === 'tower' ? ' / ' + Math.round(v.siegeDamage) : '') +
          '</span></div>',
      )
      .join('');
    const online = m.online;
    if (online) closeRoom(true);
    show(
      result,
      medal + '<p><strong id="summary"></strong>　' +
        timeText(m.time) +
        '</p><div class="scoreRow"><span>选手</span><span>击败 / 阵亡 / 助攻</span><span>' + (m.mode === 'tower' ? '英雄 / 攻城' : '伤害') + '</span></div>' +
        rows +
        (online ? '' : button('start', '再来一局')) +
        button('home', '返回大厅', online ? 'primary' : 'secondary'),
    );
    showMedal();
    $('#summary').textContent = summary + (m.mode === 'bomb' && m.fighters[m.roundMvp]
      ? ' · 末局金牌 ' + m.fighters[m.roundMvp].name + (m.fighters[m.roundSilver] ? ' · 银牌 ' + m.fighters[m.roundSilver].name : '') : '');
    document
      .querySelectorAll('.scoreRow b')
      .forEach((el, i) => (el.textContent = (order[i] === f ? '你 · ' : '') + order[i].name));
    return;
  }
  const k = (storyMode ? 'bestCast' : 'best') + difficulty,
    best = Math.min(+pref(k, 9), match.rank);
  save(k, best);
  show(
    won ? '对战胜利！' : '本局第 ' + match.rank + ' 名',
    medal + '<p>' +
      LEVELS[difficulty].name +
      '难度　·　' +
      displayName(f.p) +
      '　·　最佳排名 <strong>#' +
      best +
      '</strong></p>' +
      '<section class="stats"><div><b>' +
      timeText(match.me.eliminatedAt ?? match.time) +
      '</b>存活时间</div><div><b>' +
      f.kills +
      '</b>击败</div><div><b>' +
      Math.round(f.total) +
      '</b>伤害</div></section>' +
      button('start', '再来一局') +
      button('home', match.online ? (room?.host ? '解散房间' : '离开对局') : '返回大厅', 'secondary'),
  );
  showMedal();
}
function back() {
  if (room) deleteReturn(room.record);
  closeRoom();
  $('#returnGame').hidden = !readReturn();
  closeMenu();
  state = 'lobby';
  match = null;
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  clearInput();
}
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button');
  if (!el) return;
  const { action, power, level, evolve } = el.dataset;
  if (/^bulletin\d+$/.test(action)) return showBulletin(Number(action.slice(8)));
  if (el.dataset.bind !== undefined) {
    recording = keyOrder[el.dataset.bind];
    renderBindings('按下新的按键，按 Esc 取消');
    return;
  }
  if (el.dataset.buy !== undefined && state === 'battle') {
    queue.push('buy' + el.dataset.buy);
    return;
  }
  if (action !== 'sound' && action !== 'start') beep('pick');
  if (power !== undefined || level !== undefined) choose(+(power ?? selected), +(level ?? difficulty));
  if (evolve !== undefined && state === 'evolve') pickUpgrade(+evolve);
  if (el.dataset.format) {
    if(el.dataset.format==='spy') size=savedSpySize();
    else if(format==='spy') size=pref('size','3')==='5'?5:3;
    format = el.dataset.format;
    selectFormat();
  }
  if (el.dataset.size) {
    size = +el.dataset.size;
    selectFormat();
  }
  switch (action) {
    case 'moves':
      moveGuide();
      break;
    case 'notice':
      showBulletin();
      break;
    case 'copyGroup':
      copyGroup(el);
      break;
    case 'accounts':
    case 'register':
      gameProfiles.menu(action === 'register' ? true : undefined);
      break;
    case 'logout':
      gameProfiles.logout();
      break;
    case 'maps':
      mapMenu();
      break;
    case 'pickMap':
      chosenMap = Number(el.dataset.map);
      save('map', chosenMap);
      selectFormat();
      back();
      break;
    case 'presence':
      presenceMenu();
      break;
    case 'presenceOn':
      enablePresence();
      back();
      break;
    case 'offline':
      disablePresence();
      back();
      break;
    case 'quick':
      quickMenu();
      break;
    case 'match':
      connectRoom('', 0, Number($('#minimum').value));
      break;
    case 'chat':
      toggleChat($('#chat').hidden);
      break;
    case 'bindings':
      bindingsMenu();
      break;
    case 'resetKeys':
      bindings = defaultBindings();
      applyKeys();
      break;
    case 'ready':
      if (state === 'battle' && match.teamGame && clock > 0) queue.push('ready');
      break;
    case 'shop':
      showShop($('#store').hidden);
      break;
    case 'storySupply':
      if (state === 'battle' && !clock) queue.push('storySupply');
      break;
    case 'drop':
      if (state === 'battle' && !clock) queue.push('g');
      break;
    case 'returnGame':
      resumeGame();
      break;
    case 'online':
      onlineMenu(el.dataset.invite);
      break;
    case 'create':
      connectRoom();
      break;
    case 'netDebug':
      $('#netDebug').hidden = !$('#netDebug').hidden;
      el.setAttribute('aria-expanded', String(!$('#netDebug').hidden));
      if (room?.active) $('#netDebug').textContent = debugNetwork(room, performance.now());
      el.blur();
      break;
    case 'join':
      joinRoom();
      break;
    case 'launch':
      launchRoom();
      break;
    case 'copy':
      copyRoom();
      break;
    case 'switchTeam':
      switchTeam();
      break;
    case 'mode':
      storyMode = !storyMode;
      save('roster', storyMode ? 'cards' : 'free');
      choose(selection(), difficulty, true);
      break;
    case 'edit':
      editor();
      break;
    case 'roster':
      choose(selected < 8 ? 8 : 0, difficulty);
      break;
    case 'help':
      help();
      break;
    case 'back':
    case 'home':
      back();
      break;
    case 'start':
      start();
      break;
    case 'pause':
      pause();
      break;
    case 'resume':
      resume();
      break;
    case 'sound':
      sound = !sound;
      save('sound', +sound);
      showSound();
      beep('pick');
      break;
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        state = 'help';
        show(
          '全屏提示',
          '<p>此浏览器未允许全屏。可以尝试按 F11 或将设备横屏。</p>' + button('back', '知道了'),
        );
      }
  }
});
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (state === 'paused') resume();
  else if (['help', 'end', 'room', 'bindings'].includes(state)) back();
});
function aimPoint() {
  if (fingerAim) {
    const { x, y } = fingerAim;
    if (Math.hypot(x, y) < 6) return previewKey === '1' ? { x: match.me.x, y: match.me.y } : null;
    const f = match.me;
    return offset(f, Math.atan2(y, x), Math.min(730, Math.hypot(x, y) * 5));
  }
  return mouse ? renderer.position(mouse.x, mouse.y) : null;
}
function prepareThrow(key, fromBelt = false) {
  if (match.mode !== 'bomb') {
    match.hint('投掷物仅在爆破模式可用');
    return false;
  }
  if (match.me.dead || match.pauseRound) return false;
  const i = utilityIndex(key);
  const item = equipment[i];
  if (!match.me.gear[i]) {
    match.hint('没有' + item.name + ' · 按 ' + keyLabel('b') + ' 购买（' + item.price + '）', 1.8);
    if (fromBelt) {
      showShop(true);
      const product = $('#goods [data-buy="' + i + '"]');
      product.scrollIntoView({ block: 'nearest' });
      product.focus({ preventScroll: true });
    }
    return false;
  }
  if (!$('#store').hidden) showShop(false);
  match.noticeTime = 0;
  return true;
}
function releaseSkill(key) {
  if (!key || previewKey !== key) return;
  if (state === 'battle' && !match.me.dead && !match.pauseRound) {
    const f = match.me;
    if (clock) match.hint('倒计时结束后才能投掷');
    else if (utilityKeys.includes(key) && f.toss) match.hint('投掷冷却中 · ' + f.toss.toFixed(1) + ' 秒');
    else if (utilityKeys.includes(key) && (f.stun || f.windup))
      match.hint(f.stun ? '眩晕中，暂时无法投掷' : '正在施法，暂时无法投掷');
    else {
      const aim = aimPoint();
      if (aim) casts[key] = aim;
      queue.push(key);
    }
  }
  previewKey = '';
  fingerAim = null;
}
const physicalKey = (e) =>
  /^Key[A-Z]$/.test(e.code)
    ? e.code[3].toLowerCase()
    : /^Digit[0-9]$/.test(e.code)
      ? e.code[5]
      : e.key.toLowerCase();
const gameKey = (e) => {
  const k = physicalKey(e);
  if (state !== 'battle' || !allowedBinding(k)) return k;
  return keyOrder.find((a) => bindings[a] === k) || '';
};
function refreshBoard() {
  const b = match, tower = b.mode === 'tower', bomb = b.mode === 'bomb';
  const kills = team => b.fighters.reduce((sum, f) => sum + (f.team === team ? f.kills : 0), 0);
  $('#liveScore').textContent = b.teamGame
    ? (bomb ? '局分 ' : '击败 ') + '蓝 ' + (bomb ? b.score[0] : kills(0)) + ' ∶ ' + (bomb ? b.score[1] : kills(1)) + ' 红'
    : b.caseFile ? '真件 ' + b.score[0] + ' / 假件 ' + b.score[1]
    : '存活 ' + b.fighters.filter(f => !f.dead).length + ' / ' + b.fighters.length;
  $('#liveExtra').textContent = tower ? '攻城伤害' : bomb ? '目标分' : '状态';
  const rows = $('#liveRows');
  rows.replaceChildren();
  const order = b.fighters.slice();
  if (b.teamGame) order.sort((a, z) => a.team - z.team);
  else if (!b.caseFile) order.sort((a, z) => z.kills - a.kills || z.total - a.total);
  for (const f of order) {
    const row = rows.insertRow();
    const mine = f === b.me;
    if (mine) row.className = 'mine';
    if (b.teamGame) row.dataset.team = f.team;
    const name = b.caseFile ? 'P' + (f.id + 1) : f.name === '你' ? POWERS[f.p].name : f.name;
    row.insertCell().textContent = (mine ? '你 · ' : '') + name;
    row.insertCell().textContent = [f.kills,f.deaths,f.assists].join(' / ');
    row.insertCell().textContent = Math.round(f.total);
    row.insertCell().textContent = tower ? Math.round(f.siegeDamage) : bomb ? f.objectives :
      b.caseFile?.down[f.id] ? '倒地' : f.dead ? '出局' : '存活';
  }
}
window.addEventListener('keydown', (e) => {
  if (state === 'bindings' && recording) return recordKey(e);
  const key = gameKey(e);
  if (e.target === $('#chatInput')) {
    if (key === 'escape' && !e.isComposing) {
      e.preventDefault();
      if (state === 'battle') toggleChat(false);
      else e.target.blur();
    }
    return;
  }
  if (key === 'escape' && document.body.classList.contains('menuOpen')) {
    e.preventDefault();
    modal.dispatchEvent(new Event('cancel', { cancelable: true }));
    return;
  }
  if (state === 'battle') {
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey &&
        !e.target.closest('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      if (!e.repeat) {
        refreshBoard();
        $('#liveBoard').hidden = false;
      }
      return;
    }
    if (key === 'enter' && !e.repeat && !e.target.closest('#game button')) {
      e.preventDefault();
      toggleChat(true);
      return;
    }
    if (key === 'escape' && !$('#chat').hidden) {
      e.preventDefault();
      toggleChat(false);
      return;
    }
  }
  if (state === 'evolve' && ['1', '2', '3'].includes(key)) pickUpgrade(+key - 1);
  if (state === 'lobby' && key === 'enter' && e.target === document.body) {
    start();
    return;
  }
  if (state !== 'battle') return;
  if (key === 'escape') {
    e.preventDefault();
    if (!$('#store').hidden) {
      showShop(false);
      return;
    }
    if (previewKey) {
      previewKey = '';
      fingerAim = null;
    } else pause();
    return;
  }
  if (!keyOrder.includes(key) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (key === 'b') {
    e.preventDefault();
    if (!e.repeat && match.teamGame) showShop($('#store').hidden);
    return;
  }
  e.preventDefault();
  held.add(key);
  if (utilityKeys.includes(key)) {
    if (!e.repeat && prepareThrow(key)) previewKey = key;
  } else if (!clock && !e.repeat) {
    if (['q', 'e', 'r'].includes(key)) {
      if (!match.me.dead && !match.pauseRound) previewKey = key;
    } else if (['t', ' ', 'g'].includes(key)) queue.push(key);
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Tab') $('#liveBoard').hidden = true;
  if (e.target === $('#chatInput')) return;
  const key = gameKey(e);
  held.delete(key);
  releaseSkill(key);
});
window.addEventListener('blur', () => (match?.online ? clearInput() : pause()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    saveReturn(room,true);
    match?.online ? clearInput() : pause();
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  mouse = { x: e.clientX, y: e.clientY };
  shooting = true;
});
canvas.oncontextmenu = (e) => e.preventDefault();
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) shooting = false;
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch' && e.button === 0) shooting = false;
});
function setStick(e) {
  const box = $('#stick').getBoundingClientRect();
  let x = e.clientX - box.left - box.width / 2,
    y = e.clientY - box.top - box.height / 2;
  const mag = Math.max(37, Math.hypot(x, y));
  stick.x = x / mag;
  stick.y = y / mag;
  $('#stick i').style.transform = 'translate(' + 37 * stick.x + 'px,' + 37 * stick.y + 'px)';
}
$('#stick').onpointerdown = (e) => {
  stick.id = e.pointerId;
  e.currentTarget.setPointerCapture(stick.id);
  setStick(e);
};
$('#stick').onpointermove = (e) => {
  if (e.pointerId === stick.id) setStick(e);
};
$('#stick').onlostpointercapture = () => {
  stick = { x: 0, y: 0, id: null };
  $('#stick i').style.transform = '';
};
for (const el of document.querySelectorAll('[data-input]')) {
  const key = el.dataset.input;
  el.onpointerdown = (e) => {
    if (state !== 'battle' || e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (key === 'f') held.add('f');
    else if (['q', 'e', 'r'].includes(key) || utilityKeys.includes(key)) {
      if (utilityKeys.includes(key) ? prepareThrow(key, true) : !clock && !match.me.dead && !match.pauseRound) {
        previewKey = key;
        fingerAim = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: 0, y: 0 };
      }
    } else if (key === 'attack') shooting = true;
    else if (!clock) queue.push(key);
  };
  el.onpointermove = (e) => {
    if (fingerAim?.id === e.pointerId) {
      fingerAim.x = e.clientX - fingerAim.startX;
      fingerAim.y = e.clientY - fingerAim.startY;
    }
  };
  el.onpointerup = (e) => {
    if (fingerAim?.id === e.pointerId) releaseSkill(key);
  };
  el.onlostpointercapture = (e) => {
    if (fingerAim?.id === e.pointerId) {
      previewKey = '';
      fingerAim = null;
    }
    if (key === 'f') held.delete('f');
    if (key === 'attack') shooting = false;
  };
}
const fpsNode = $('#fps'), pingNode = $('#ping');
let sampleStart = 0, frameCount = 0;
function resetMetrics() {
  sampleStart = performance.now();
  frameCount = 0;
  $('#metrics').classList.toggle('online', match.online);
  $('#debugButton').hidden = !match.online;
  $('#debugButton').setAttribute('aria-expanded','false');
  $('#netDebug').hidden = true;
  fpsNode.textContent = 'FPS —';
  pingNode.textContent = match.online ? 'Ping —' : 'Ping 本地';
  fpsNode.classList.remove('slow');
  pingNode.classList.remove('slow');
}
function updateMetrics(now) {
  // 只数实际绘制帧，10 倍速观战的模拟子步不计入帧率。
  const elapsed = now - sampleStart;
  frameCount++;
  if (elapsed < 500) return;
  if (!$('#liveBoard').hidden) refreshBoard();
  const fps = Math.round(frameCount * 1000 / elapsed);
  fpsNode.textContent = 'FPS ' + fps;
  fpsNode.classList.toggle('slow', fps < 30);
  frameCount = 0;
  sampleStart = now;
  if (!room?.active) return;
  const at = performance.now(), ms = measurePing(room, at);
  if (!$('#netDebug').hidden) $('#netDebug').textContent = debugNetwork(room, at);
  const prefix = room.host && room.links.size > 1 ? '最高 Ping ' : 'Ping ';
  pingNode.textContent = prefix + (ms == null ? '—' : ms + ' ms');
  pingNode.classList.toggle('slow', ms != null && ms >= 150);
}
function frame(now) {
  requestAnimationFrame(frame);
  if (state !== 'battle' && !(state === 'paused' && match?.online)) return;
  updateMetrics(now);
  const elapsed = Math.max(0, (now - lastTick) / 1000);
  let dt = Math.min(0.1, elapsed);
  lastTick = now;
  const aim = aimPoint();
  if (clock > 0 || (room && !room.host)) match.noticeTime -= dt;
  const input = {
    mx: held.has('d') - held.has('a') + stick.x,
    my: held.has('s') - held.has('w') + stick.y,
    sprint: held.has('shift'),
    keys: queue,
    casts,
    interact: held.has('f'),
    attack: shooting || held.has('j'),
    aim,
  };
  const waiting = room?.host && room.holds.size && !room.links.size;
  if (waiting || room?.rejoining) {
    match.hint(waiting ? '保留房间中 · 等待队友重连' : '网络中断 · 自动重连中');
    queue = [];
    casts = {};
  } else if (room && !room.host) {
    sendControls(input, now);
    queue = [];
    casts = {};
    smoothGuests(now, input);
  } else if (clock > 0) {
    const prev = Math.ceil(clock);
    clock = match.teamGame
      ? match.shoppingStep(clock, elapsed, input, room ? peerInputs(now) : {})
      : Math.max(0, clock - dt);
    queue = [];
    casts = {};
    if (Math.ceil(clock) < prev && clock <= 3) beep(clock ? 'pick' : 'start');
  } else {
    const round = match.round;
    while (dt > 0) {
      const step = Math.min(1 / 60, dt);
      match.step(step, input, room ? peerInputs(now) : {});
      dt -= step;
      input.keys = queue = [];
      casts = {};
      if (match.mode === 'bomb' && round !== match.round) {
        clock = shoppingSeconds;
        clearInput();
        break;
      }
    }
  }
  if (room?.host) {
    saveReturn(room);
    sendWorld(now);
  }
  if (match.me.dead || match.pauseRound) {
    previewKey = '';
    fingerAim = null;
  }
  if (match.mode === 'bomb') {
    const task = match.bombAction(match.me);
    $('#interact').hidden = !task;
    if (task) $('#interact').textContent = task.name + ' · 长按 ' + (task.duration - match.me.action).toFixed(1) + ' 秒';
  }
  refreshShop();
  refreshStory();
  if (match.caseFile) refreshCase();
  renderer.draw(match, aim, clock, previewKey ? 'qer123'.indexOf(previewKey) : -1);
  if (match.rank) finish();
  else if (match.upgrade) evolve();
}
// 所有入口就绪后再显示大厅，避免加载期间按钮只出现按压动画。
if (typeof bindChat === 'function' && typeof quickMenu === 'function' && typeof presenceMenu === 'function') {
  gameProfiles.update();
  gameProfiles.restore().catch(() => {});
  bindChat();
  $('#bootStatus')?.remove();
  $('#lobby').hidden = false;
  requestAnimationFrame(frame);
  if (['#register','#login','#activate'].includes(location.hash)) {
    gameProfiles.menu(location.hash === '#activate' ? 'activate' : location.hash === '#register');
    try { history.replaceState(null,'',location.pathname+location.search); } catch {}
  } else if (!offerReturn()) {
    if (/^#room=[A-Z0-9]{8}$/.test(location.hash)) onlineMenu(location.hash.slice(6));
    else showBulletin();
  }
  window.addEventListener('online', () => {
    if (room?.rejoining) room.retryNow?.();
  });
  window.addEventListener('pagehide', () => {
    if (!room) return;
    const r = room;
    saveReturn(r,true);
    try { if (r.record) sessionStorage.setItem(returnMarker + '.returning',r.record); } catch {}
    // 页面卸载不同于主动离开，不发送解散或让出席位的消息。
    room = null;
    r.relaySocket?.close();
  });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
}
