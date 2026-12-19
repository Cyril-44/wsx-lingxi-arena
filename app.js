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
const formats = { solo: '个人乱斗', bomb: '爆破', tower: '推塔' };
const savedMap = Number(pref('map', -1));
let chosenMap = Number.isInteger(savedMap) && arenas[savedMap] ? savedMap : -1;
const mapLabel = () => arenas[chosenMap]?.name || '随机地图';
const resolveMap = () => chosenMap < 0 ? Math.floor(Math.random() * arenas.length) : chosenMap;
const savedFormat = pref('format', 'solo');
let format = Object.prototype.hasOwnProperty.call(formats, savedFormat) ? savedFormat : 'solo',
  size = pref('size', '3') === '5' ? 5 : 3,
  room = null;
const modeTitle = (mode, n) => (mode === 'solo' ? formats.solo : n + 'v' + n + ' ' + formats[mode]);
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
  $('#modePeople').textContent = '1 玩家 + ' + (format === 'solo' ? 7 : size * 2 - 1) + ' AI';
  $('#sizes').hidden = format === 'solo';
  $('#soloSize').hidden = format !== 'solo';
  showHealth();
  save('format', format);
  save('size', size);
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
    .forEach((b, i) => b.setAttribute('aria-pressed', i === difficulty));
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
    '<h3><span></span><small></small></h3><div class="skills">' +
    power.skills
      .map(
        ([name, desc, cost, cd], i) =>
          '<div title="消耗 ' +
          cost +
          ' 体力，冷却 ' +
          cd +
          ' 秒"><kbd>' +
          'QER'[i] +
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
$('#levels').innerHTML = LEVELS.map(
  (l, i) =>
    '<button data-level="' +
    i +
    '" title="' +
    l.desc +
    '"><span class="signal">' +
    [0, 1, 2, 3]
      .map((j) => '<i style="height:' + (35 + 21 * j) + '%;opacity:' + (i >= j ? 1 : 0.18) + '"></i>')
      .join('') +
    '</span>' +
    l.name +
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
function show(title, html) {
  clearInput();
  modal.innerHTML = '<h2 id="menuTitle">' + title + '</h2>' + html;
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

function mapMenu() {
  state = 'help';
  const rule = {
    solo: '8 人乱斗 · 躲开风暴，争夺中心补给',
    bomb: '15 局 8 胜 · 85 秒内安放，长按 3 秒完成',
    tower: '上中下三路 · 打穿任一路的两座塔，摧毁核心',
  };
  const cards = [{ name: '随机地图', detail: '每场随机抽取' }, ...arenas].map((a, i) =>
    '<button data-action="pickMap" data-map="' + (i - 1) + '" aria-pressed="' + (chosenMap === i - 1) + '">' +
    (i ? '<canvas width="212" height="212"></canvas>' : '<span aria-hidden="true">?</span>') +
    '<b>' + a.name + '</b><small>' + a.detail + '</small></button>');
  show('选择地图', button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
    '<p>' + rule[format] + '</p><div class="mapGrid">' + cards.join('') +
    '</div><p>单机和创建房间使用所选地图。加入好友或快速匹配时，地图跟随房主。</p>');
  modal.querySelectorAll('.mapGrid canvas').forEach((tile, id) => mapPreview(tile, id, format));
}
function help() {
  state = 'help';
  show(
    '操作说明',
    button('back', icon('cross'), 'close') +
      '<p><strong>个人乱斗</strong>　躲开风暴，生存到最后。</p><p><strong>爆破</strong>　最多 15 局，先赢 8 局获胜，每局换边。进攻方在 85 秒内到 A 或 B 点，站定按住 F 或触屏按钮 3 秒安放。守方须在引爆前的 30 秒内长按 3 秒拆除。移动或松手会中断。</p><p><strong>推塔</strong>　上、中、下三路均有兵线。摧毁任一路的外塔和内塔，再击破核心。靠近己方核心回血。</p>' +
      '<div class="help-grid">' +
      [
        ['WASD', '移动'],
        ['左键', '持续普攻'],
        ['Q E R', '松开施放'],
        ['F', '安放 / 拆除'],
        ['Shift', '冲刺'],
        ['空格', '闪避'],
        ['T', '满能量觉醒'],
        ['Esc', '取消 / 菜单'],
      ]
        .map(([a, b]) => '<span><kbd>' + a + '</kbd>' + b + '</span>')
        .join('') +
      '</div>' +
      '<p>按住 Q、E、R 查看范围，移动鼠标瞄准，松开施放。按 Esc 取消瞄准。手机拖动技能键瞄准，轻点自动选敌。</p>' +
      '<p>打破箱子拾取补给。体力不足时强行施法会过载 2.4 秒。乱斗可进化两次，觉醒会重置技能冷却并强化攻击 8 秒。</p>' +
      '<p><strong>' +
      LEVELS[difficulty].name +
      '模式</strong>　' +
      LEVELS[difficulty].desc +
      '</p>' +
      button('back', '知道了'),
  );
}
function start(config = null) {
  if (config) {
    clearInterval(room.countdown);
    $('#game').append($('#chat'));
    $('#chatToggle').hidden = false;
    toggleChat(false);
  }
  closeMenu();
  // 关闭对话框会把焦点还给大厅按钮，避免回车再次打开匹配。
  document.activeElement.blur();
  clearInput();
  mouse = null;
  state = 'battle';
  clock = 3;
  lastTick = performance.now();
  $('#lobby').hidden = true;
  $('#game').hidden = false;
  window.scrollTo(0, 0);
  if (!renderer) renderer = new View(canvas);
  const opts = config || { mode: format, size, map: resolveMap() };
  match = new Battle(
    config ? config.seats[0].p : selected,
    config ? config.level : difficulty,
    beep,
    config ? onlineCards() : storyMode ? players : null,
    opts,
  );
  if (config) match.me = match.fighters[room.slot];
  $('#interact').hidden = opts.mode !== 'bomb';
  renderer.draw(match, null, clock);
  beep('start');
}
function pause() {
  if (state !== 'battle') return;
  if (match.online) toggleChat(false);
  state = 'paused';
  const p = POWERS[match.me.p];
  show(
    match.online ? '联机对战仍在进行' : '对战暂停',
    '<p><strong>' +
      arenas[match.map].name + ' · ' + LEVELS[match.level].name +
      ' · ' +
      (match.online ? abilityLabel(match.me.p) : displayName(selected)) +
      '</strong>　生存 ' +
      timeText(match.time) +
      '　击败 ' +
      match.me.kills +
      '</p>' +
      p.skills
        .map(([n, d, c], i) => '<p><kbd>' + 'QER'[i] + '</kbd>　' + n + '　' + d + ' · ' + c + ' 体力</p>')
        .join('') +
      '<p>按住左键攻击。按住 Q、E、R 瞄准，松开施放。Shift 冲刺，空格闪避，T 觉醒。</p>' +
      button('resume', '继续对战') +
      button('home', match.online ? (room?.host ? '解散房间' : '离开对局') : '返回大厅', 'secondary'),
  );
}
function resume() {
  clearInput();
  state = 'battle';
  closeMenu();
  lastTick = performance.now();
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
      .sort((a, b) => (m.teamGame ? a.team - b.team || b.kills - a.kills : a.rank - b.rank));
    const rows = order
      .map(
        (v) =>
          '<div class="scoreRow"><b style="color:' +
          (v === f ? LIME : m.teamGame ? TEAM_COLORS[v.team] : WHITE) +
          '"></b><span>' +
          v.kills +
          ' / ' +
          v.deaths +
          '</span><span>' +
          Math.round(v.total) +
          '</span></div>',
      )
      .join('');
    const online = m.online;
    if (online) closeRoom(true);
    show(
      result,
      '<p><strong id="summary"></strong>　' +
        timeText(m.time) +
        '</p><div class="scoreRow"><span>选手</span><span>击败 / 阵亡</span><span>伤害</span></div>' +
        rows +
        (online ? '' : button('start', '再来一局')) +
        button('home', '返回大厅', online ? 'primary' : 'secondary'),
    );
    $('#summary').textContent = summary;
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
    '<p>' +
      LEVELS[difficulty].name +
      '难度　·　' +
      displayName(f.p) +
      '　·　最佳排名 <strong>#' +
      best +
      '</strong></p>' +
      '<section class="stats"><div><b>' +
      timeText(match.time) +
      '</b>存活时间</div><div><b>' +
      f.kills +
      '</b>击败</div><div><b>' +
      Math.round(f.total) +
      '</b>伤害</div></section>' +
      button('start', '再来一局') +
      button('home', match.online ? (room?.host ? '解散房间' : '离开对局') : '返回大厅', 'secondary'),
  );
}
function back() {
  closeRoom();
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
  if (action !== 'sound' && action !== 'start') beep('pick');
  if (power !== undefined || level !== undefined) choose(+(power ?? selected), +(level ?? difficulty));
  if (evolve !== undefined && state === 'evolve') pickUpgrade(+evolve);
  if (el.dataset.format) {
    format = el.dataset.format;
    selectFormat();
  }
  if (el.dataset.size) {
    size = +el.dataset.size;
    selectFormat();
  }
  switch (action) {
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
    case 'online':
      onlineMenu(el.dataset.invite);
      break;
    case 'create':
      connectRoom();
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
  else if (['help', 'end', 'room'].includes(state)) back();
});
function aimPoint() {
  if (fingerAim) {
    const { x, y } = fingerAim;
    if (Math.hypot(x, y) < 6) return null;
    const f = match.me;
    return offset(f, Math.atan2(y, x), Math.min(730, Math.hypot(x, y) * 5));
  }
  return mouse ? renderer.position(mouse.x, mouse.y) : null;
}
function releaseSkill(key) {
  if (previewKey !== key) return;
  if (state === 'battle' && !clock && !match.me.dead && !match.pauseRound) {
    const aim = aimPoint();
    if (aim) casts[key] = aim;
    queue.push(key);
  }
  previewKey = '';
  fingerAim = null;
}
const gameKey = (e) => (/^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : e.key.toLowerCase());
window.addEventListener('keydown', (e) => {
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
  if (state === 'battle' && room?.active) {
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
    if (previewKey) {
      previewKey = '';
      fingerAim = null;
    } else pause();
    return;
  }
  if (!['w', 'a', 's', 'd', 'q', 'e', 'r', 't', 'f', 'shift', ' '].includes(key)) return;
  e.preventDefault();
  held.add(key);
  if (!clock && !e.repeat) {
    if (['q', 'e', 'r'].includes(key)) {
      if (!match.me.dead && !match.pauseRound) previewKey = key;
    } else if (['t', ' '].includes(key)) queue.push(key);
  }
});
window.addEventListener('keyup', (e) => {
  const key = gameKey(e);
  held.delete(key);
  releaseSkill(key);
});
window.addEventListener('blur', () => (match?.online ? clearInput() : pause()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) match?.online ? clearInput() : pause();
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
    else if (['q', 'e', 'r'].includes(key)) {
      if (!clock && !match.me.dead && !match.pauseRound) {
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
function frame(now) {
  requestAnimationFrame(frame);
  if (state !== 'battle' && !(state === 'paused' && match?.online)) return;
  let dt = clamp((now - lastTick) / 1000, 0, 0.1);
  lastTick = now;
  const aim = aimPoint();
  const input = {
    mx: held.has('d') - held.has('a') + stick.x,
    my: held.has('s') - held.has('w') + stick.y,
    sprint: held.has('shift'),
    keys: queue,
    casts,
    interact: held.has('f'),
    attack: shooting,
    aim,
  };
  if (room && !room.host) {
    sendControls(input, now);
    queue = [];
    casts = {};
    smoothGuests(now);
  } else if (clock > 0) {
    const prev = Math.ceil(clock);
    clock = Math.max(0, clock - dt);
    if (Math.ceil(clock) < prev) beep(clock ? 'pick' : 'start');
  } else
    while (dt > 0) {
      const step = Math.min(1 / 60, dt);
      match.step(step, input, room ? peerInputs(now) : {});
      dt -= step;
      input.keys = queue = [];
      casts = {};
    }
  if (room?.host) sendWorld(now);
  if (match.me.dead || match.pauseRound) {
    previewKey = '';
    fingerAim = null;
  }
  if (match.mode === 'bomb') {
    const task = match.bombAction(match.me);
    $('#interact').hidden = !task;
    if (task) $('#interact').textContent = task.name + ' · 长按 ' + (task.duration - match.me.action).toFixed(1) + ' 秒';
  }
  renderer.draw(match, aim, clock, previewKey ? 'qer'.indexOf(previewKey) : -1);
  if (match.rank) finish();
  else if (match.upgrade) evolve();
}
// 所有入口就绪后再显示大厅，避免加载期间按钮只出现按压动画。
if (typeof bindChat === 'function' && typeof quickMenu === 'function' && typeof presenceMenu === 'function') {
  bindChat();
  $('#bootStatus')?.remove();
  $('#lobby').hidden = false;
  requestAnimationFrame(frame);
  if (/^#room=[A-Z0-9]{8}$/.test(location.hash)) onlineMenu(location.hash.slice(6));
}
