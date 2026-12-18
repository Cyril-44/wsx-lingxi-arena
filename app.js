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
let state = 'lobby',
  match,
  renderer;
function beep(kind) {
  if (!sound || !window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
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
  grid.replaceChildren();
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
    $('#splash').replaceChildren(splash);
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
  $('#detail h3 small').textContent = power.type;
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
let queue = [],
  mouse = null,
  stick = { x: 0, y: 0, id: null },
  shooting = false,
  clock = 0,
  lastTick = 0;
function clearInput() {
  held.clear();
  queue = [];
  shooting = false;
  stick = { x: 0, y: 0, id: null };
  $('#stick i').style.transform = '';
}
const button = (action, txt, css = 'primary') =>
  '<button class="' + css + '" data-action="' + action + '">' + txt + '</button>';
function show(title, html) {
  clearInput();
  modal.innerHTML = '<h2>' + title + '</h2>' + html;
  if (!modal.open) modal.showModal();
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
    if (!modal.open || !msg.isConnected) {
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

function help() {
  state = 'help';
  show(
    '操作说明',
    button('back', icon('cross'), 'close') +
      '<p>击败或避开其他七名能力者，成为<strong>最后的幸存者</strong>。红色风暴不断逼近，跟随绿色箭头回到圈内。</p>' +
      '<div class="help-grid">' +
      [
        ['WASD', '移动'],
        ['左键', '持续普攻'],
        ['Q E R', '释放技能'],
        ['右键', '锁定近敌'],
        ['Shift', '冲刺'],
        ['空格', '闪避'],
        ['T', '满能量觉醒'],
        ['Esc', '暂停游戏'],
      ]
        .map(([a, b]) => '<span><kbd>' + a + '</kbd>' + b + '</span>')
        .join('') +
      '</div>' +
      '<p>鼠标指向目标，按住右键自动瞄准附近敌人。手机横屏使用左侧摇杆和右侧技能键，自动瞄准。</p>' +
      '<p>打破箱子拾取补给。体力不足时强行施法会过载 2.4 秒。积累伤害可进化两次，觉醒会重置技能冷却并强化攻击 8 秒。</p>' +
      '<p><strong>' +
      LEVELS[difficulty].name +
      '模式</strong>　' +
      LEVELS[difficulty].desc +
      '</p>' +
      button('back', '知道了'),
  );
}
function start() {
  modal.close();
  clearInput();
  mouse = null;
  state = 'battle';
  clock = 3;
  lastTick = performance.now();
  $('#lobby').hidden = true;
  $('#game').hidden = false;
  window.scrollTo(0, 0);
  renderer ??= new View(canvas);
  match = new Battle(selected, difficulty, beep, storyMode ? players : null);
  renderer.draw(match, null, clock);
  beep('start');
}
function pause() {
  if (state !== 'battle') return;
  state = 'paused';
  const p = POWERS[selected];
  show(
    '对战暂停',
    '<p><strong>' +
      LEVELS[difficulty].name +
      ' · ' +
      displayName(selected) +
      '</strong>　生存 ' +
      timeText(match.time) +
      '　击败 ' +
      match.me.kills +
      '</p>' +
      p.skills
        .map(([n, d, c], i) => '<p><kbd>' + 'QER'[i] + '</kbd>　' + n + '　' + d + ' · ' + c + ' 体力</p>')
        .join('') +
      '<p>按住鼠标左键攻击，右键锁敌。Shift 冲刺，空格闪避，T 觉醒。</p>' +
      button('resume', '继续对战') +
      button('home', '返回大厅', 'secondary'),
  );
}
function resume() {
  clearInput();
  state = 'battle';
  modal.close();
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
      button('home', '返回大厅', 'secondary'),
  );
}
function back() {
  modal.close();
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
  switch (action) {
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
  else if (['help', 'end'].includes(state)) back();
});
const gameKey = (e) => (/^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : e.key.toLowerCase());
window.addEventListener('keydown', (e) => {
  const key = gameKey(e);
  if (state === 'evolve' && ['1', '2', '3'].includes(key)) pickUpgrade(+key - 1);
  if (state === 'lobby' && key === 'enter' && e.target === document.body) {
    start();
    return;
  }
  if (state !== 'battle') return;
  if (key === 'escape') {
    e.preventDefault();
    pause();
    return;
  }
  if (!['w', 'a', 's', 'd', 'q', 'e', 'r', 't', 'shift', ' '].includes(key)) return;
  e.preventDefault();
  held.add(key);
  if (!clock && !e.repeat) queue.push(key);
});
window.addEventListener('keyup', (e) => held.delete(gameKey(e)));
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') return;
  mouse = { x: e.clientX, y: e.clientY };
  if (e.button === 0) shooting = true;
  if (e.button === 2) held.add('lock');
});
canvas.oncontextmenu = (e) => e.preventDefault();
window.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch') {
    if (e.button === 0) shooting = false;
    if (e.button === 2) held.delete('lock');
  }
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
    if (state !== 'battle') return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (key === 'attack') shooting = true;
    else if (!clock) queue.push(key);
  };
  el.onlostpointercapture = () => {
    if (key === 'attack') shooting = false;
  };
}
function frame(now) {
  requestAnimationFrame(frame);
  if (state !== 'battle') return;
  let dt = clamp((now - lastTick) / 1000, 0, 0.1);
  lastTick = now;
  const aim = mouse && !held.has('lock') ? renderer.position(mouse.x, mouse.y) : null;
  const input = {
    mx: held.has('d') - held.has('a') + stick.x,
    my: held.has('s') - held.has('w') + stick.y,
    sprint: held.has('shift'),
    keys: queue,
    attack: shooting,
    aim,
  };
  if (clock > 0) {
    const prev = Math.ceil(clock);
    clock = Math.max(0, clock - dt);
    if (Math.ceil(clock) < prev) beep(clock ? 'pick' : 'start');
  } else
    while (dt > 0) {
      const step = Math.min(1 / 60, dt);
      match.step(step, input);
      dt -= step;
      input.keys = queue = [];
    }
  renderer.draw(match, aim, clock);
  if (match.rank) finish();
  else if (match.upgrade) evolve();
}
requestAnimationFrame(frame);
