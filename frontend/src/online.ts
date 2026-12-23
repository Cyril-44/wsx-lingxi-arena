import { bindMinimum, minimumPicker } from './match-minimum';
import { readPack } from '../../shared/beasts.ts';
import { readDoubles } from '../../shared/doubles.ts';
import { POWERS, LEVELS } from '../../shared/powers.ts';
import { players, fillCanvas, cardLabel as abilityLabel } from './portraits.ts';
import {
  format,
  setState,
  show,
  button,
  icon,
  size,
  selected,
  $,
  match,
  state,
  showShop,
  clearInput,
  clearMatch,
  difficulty,
  resolveMap,
  start,
  back,
  keyLabel,
  modal,
  setClock,
  beep,
  clock,
  aimPoint,
} from './app.ts';
import { factions, freightSide, validFreight } from '../../shared/freight.ts';
import { modeTitle, preferences, navigation } from './lobby.ts';
import { WHITE, TEAM_COLORS } from './draw.ts';
import { undercover } from '../../shared/undercover.ts';
import { updateChannel } from './case-ui.ts';
import { arenas } from '../../shared/maps.ts';
import { baseHealth, distance, clamp, angle } from '../../shared/battle.ts';
import { worldFields, fighterFields } from '../../shared/snapshot.ts';
import { equipment, gearLimit } from '../../shared/tactics.ts';
import { gameProfiles } from './accounts.ts';
import { readIceSettings } from './rtc/ice-settings';
import { directHelp, settings, exchange } from './rtc/menu';
import { Negotiation } from './rtc/handoff';
import { DirectSession } from './rtc/session';
import { disablePresence } from './presence-ui';
import { Session, readReturn, type Events } from './network.ts';
import { capacity as seatCount, chatText as cleanChat } from '../../shared/protocol.ts';
import type { Config, Input, Options, Mode, Frame } from '../../shared/protocol.ts';
import { isWorldFrame } from '../../shared/snapshot.ts';
import { predictWalk, type Motion } from './prediction.ts';
type ClientRoom = Motion & {
  direct?: DirectSession;
  negotiation?: Negotiation;
  quick: boolean;
  active: boolean;
  ready: boolean;
  waitSince: number;
  slot: number;
  server: Session | DirectSession;
  config?: Config;
  code?: string;
  deadline?: number;
  countdown?: number;
  motionMs: number;
  rejoining?: boolean;
  secretChat?: boolean;
  muted?: boolean;
  local?: false;
  lastSent?: number;
};
type LocalChat = { local: true; slot: number; config: { mode: Mode }; muted?: boolean; lastSent?: number };
let room: ClientRoom | null = null;
const validPower = (p: number | null) => p != null && Number.isInteger(p) && p >= 0 && p < POWERS.length;
function requireLogin() {
  if (gameProfiles.loggedIn()) return true;
  setState('help');
  show(
    '联机对战需要登录',
    button('back', icon('cross'), 'close') +
      '<p>请先注册并登录游戏账号，再进入服务器房间或快速匹配。游客可单机练习或使用好友直连。</p>' +
      button('register', '注册账号') +
      button('signIn', '已有账号，登录', 'secondary') +
      button('back', '返回', 'secondary'),
  );
  return false;
}
function quickMenu() {
  if (!requireLogin()) return;
  const capacity = seatCount({ mode: format, size });
  setState('room');
  show(
    navigation.casual ? '休闲匹配 · 不计战绩' : '竞技匹配',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<p><strong>' +
      modeTitle(format, size) +
      '</strong>　·　优先选择' +
      abilityLabel(selected) +
      '</p>' +
      (format === 'duel'
        ? '<input id="minimum" type="hidden" value="2"><p>公开匹配一名真人对手。两人到齐后倒计时 15 秒开战，期间可以改选。</p>'
        : minimumPicker +
      '<p>匹配房间公开可见。匹配相同玩法和队伍规模的玩家。人数达到全房设置的最高值后，倒计时 15 秒自动开战。空位由 AI 补齐，地图和难度跟随房主。</p>') +
      '<p>掉线后 AI 暂时接管，3 分钟内可返回对局。</p>' +
      button('match', '开始匹配') +
      button('back', '返回', 'secondary'),
  );
  if (format !== 'duel') bindMinimum($('#minimum'), capacity, queueKey(format, size));
}
// 匹配偏好按玩法与规模保存，服务器房间采用 8 位码。
function queueKey(mode: Mode, size: number) {
  return 'queue-' + mode + (mode === 'solo' ? '' : '-' + size);
}
function updateQueue(r: ClientRoom) {
  if (r !== room || r.active || !r.ready || !r.config) return;
  const now = performance.now();
  const status = $('#queueStatus');
  if (r.rejoining || r.config.seats.some((s) => s?.away)) {
    status.textContent = '等待断线玩家重连 · 最多 3 分钟';
    return;
  }
  if (!r.deadline) {
    const needed = r.config.minimum - r.config.seats.filter((s) => s !== null).length;
    status.textContent = '还差 ' + needed + ' 人 · ' + Math.floor((now - r.waitSince) / 1000) + ' 秒';
    return;
  }
  const left = Math.ceil((r.deadline - now) / 1000);
  status.textContent = left > 0 ? left + ' 秒后自动开战' : '准备开战…';
}

const chatInterval = 800;
// 单机记录独立于网络房间，不会进入匹配、存档或联机传输。
let localChat: LocalChat | null = null;
function resetChat() {
  localChat = null;
  $('#game').append($('#chat'));
  $('#chat').hidden = $('#chatToggle').hidden = true;
  $('#chatToggle').classList.remove('unread');
  $('#chatToggle').setAttribute('aria-expanded', 'false');
  $('#chatInput').value = '';
  $('#chatLog').textContent = '';
  $('#muteChat').setAttribute('aria-pressed', String(false));
  $('#muteChat').textContent = '屏蔽消息';
}
function startBattleChat(online: boolean) {
  if (!match) return;
  if (!online) {
    resetChat();
    localChat = { slot: 0, local: true, config: { mode: match.mode } };
  }
  $('#game').append($('#chat'));
  $('#chatToggle').hidden = false;
  toggleChat(false);
}
function localTip(mode: Mode) {
  return {
    duel: '只有一条命。利用掩体躲避攻击，注意缩圈，留好体力再反击。',
    solo: '利用草丛避开交火，留好闪避，注意安全区。',
    bomb: '安放和拆除时站定并长按互动键，移动会中断。',
    tower: '跟着兵线拆塔，打穿一路后再进攻水晶。',
    freight: '按住互动键取件、贴身偷盗或采样。拿到货后看方向箭头。超市集齐三份样本时注意运输车。',
    spy: '在中央站验货或开会。遇到倒地队友，先确认周围是否安全。',
  }[mode];
}
function displayChat(r: ClientRoom | LocalChat, slot: number, text: string, secret = false) {
  if (!r.config) return;
  if (r.muted && slot !== r.slot) return;
  const log = $('#chatLog');
  const row = document.createElement('div');
  const sender = document.createElement('b');
  sender.textContent = (secret ? '[密聊] ' : '') + (slot === r.slot ? '你 · ' : '') + 'P' + (slot + 1);
  if (r.local) sender.textContent = slot === 0 ? '你' : '对战提示';
  const team =
    r.config.mode === 'freight'
      ? freightSide(slot, r.local ? preferences.firstSide : r.config.firstSide)
      : slot % 2;
  sender.style.color = ['solo', 'spy', 'duel'].includes(r.config.mode) ? WHITE : TEAM_COLORS[team];
  row.append(sender, document.createTextNode(text));
  log.append(row);
  if (log.childElementCount > 40) log.firstChild?.remove();
  log.scrollTop = log.scrollHeight;
  if ($('#chat').hidden) $('#chatToggle').classList.add('unread');
}
function toggleChat(open: boolean) {
  if (open && state === 'battle' && !$('#store').hidden) showShop(false);
  clearInput();
  $('#chat').hidden = !open;
  $('#chatToggle').setAttribute('aria-expanded', String(open));
  if (open) {
    $('#chatToggle').classList.remove('unread');
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    $('#chatInput').focus();
  } else if ($('#game').contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
}
function bindChat() {
  $('#spyChannel').onclick = () => {
    if (room?.active && match?.caseFile && !match.me.dead && undercover.brief(match, room.slot)?.agent) {
      room.secretChat = !room.secretChat;
      updateChannel();
    }
  };
  $('#muteChat').onclick = () => {
    if (!room) return;
    room.muted = !room.muted;
    $('#muteChat').setAttribute('aria-pressed', String(room.muted));
    $('#muteChat').textContent = room.muted ? '恢复消息' : '屏蔽消息';
    if (room.muted) $('#chatLog').textContent = '';
  };
  $('#chatForm').onsubmit = (event) => {
    event.preventDefault();
    const input = $('#chatInput');
    const text = cleanChat(input.value);
    const r = room || localChat;
    if (!r || input.disabled || !text) return;
    if (!r.local && (!r.ready || r.rejoining || !r.server?.open)) {
      input.setCustomValidity('等待重连，消息尚未发送');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    if (!r.local && performance.now() - (r.lastSent ?? -Infinity) < chatInterval) {
      input.setCustomValidity('发送太快，请稍后再试');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    r.lastSent = performance.now();
    if (r.local) {
      displayChat(r, 0, text);
      if (/^(提示|帮助|怎么打|[?？])$/.test(text)) displayChat(r, 1, localTip(r.config.mode));
    } else r.server.send({ type: 'chat', text, secret: !!r.secretChat });
    input.value = '';
    input.focus();
  };
}

function onlineMenu(invite = '') {
  if (!requireLogin()) return;
  setState('room');
  const code = invite || (/^#room=[A-Z0-9]{8}$/.test(location.hash) ? location.hash.slice(6) : '');
  show(
    '邀请码连接',
    button('back', icon('cross'), 'close') +
      '<div class="joinRow"><input id="roomCode" maxlength="8" placeholder="输入 8 位房间码" aria-label="房间码" autocomplete="off"><button data-action="join">加入</button></div>' +
      '<p>仅与信任的朋友分享房间码。</p><p id="netStatus" role="status"></p>',
  );
  $('#roomCode').value = code;
  $('#roomCode').onpaste = (e) => {
    const pasted = e.clipboardData
      ?.getData('text')
      .trim()
      .match(/(?:^|#room=)([a-z0-9]{8})$/i);
    if (!pasted) return;
    e.preventDefault();
    $('#roomCode').value = pasted[1].toUpperCase();
  };
  $('#roomCode').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) joinRoom();
  };
}
function joinRoom() {
  const code = $('#roomCode').value.toUpperCase().trim();
  if (!/^[A-Z2-9]{8}$/.test(code)) {
    $('#netStatus').textContent = '请输入 8 位房间码';
    return;
  }
  connectRoom(code);
}
function closeRoom() {
  if (room) {
    clearInterval(room.countdown);
    room.negotiation?.cancel();
    room.server.close();
    room = null;
    navigation.connected = false;
  }
  resetChat();
  updateChannel();
}
function netFail(msg: string) {
  const direct = !!room?.direct;
  const quick = room?.quick;
  closeRoom();
  clearInput();
  setState('room');
  clearMatch();
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  show(
    '联机提示',
    '<p id="netProblem" role="alert"></p>' +
      button('start', '先和 AI 对战') +
      (direct ? '' : quick ? button('quick', '重新匹配') : button('online', '重新连接')) +
      button('manualRoutes', '手动连接', 'secondary') +
      button('back', '返回', 'secondary'),
  );
  $('#netProblem').textContent = msg;
}
function canLaunch(config: Config) {
  const people = config.seats.filter((s) => s !== null);
  return people.length >= (config.minimum ?? 2) && people.every((s) => !s.away && validPower(s.p));
}

function directMenu(offer = '', hosting = false) {
  closeRoom();
  setState('room');
  if (!window.RTCPeerConnection)
    return show('好友直连', '<p>此浏览器不支持好友直连，请更换浏览器。</p>' + button('back', '返回'));
  show(
    '好友直连',
    button('back', icon('cross'), 'close') +
      directHelp(hosting) +
      (hosting ? button('rtcHost', '创建直连房间') : button('rtcJoin','接受邀请')),
  );
  settings(offer);
}
function inviteFriend() {
  if (room?.direct?.host) exchange(room.direct);
}
function connectRoom(
  code = '',
  minimum: number | null = null,
  saved: ReturnType<typeof readReturn> = null,
  direct?: 'host' | 'guest',
) {
  if (!direct && !requireLogin()) return;
  const ice = direct ? readIceSettings() : null;
  if (direct && !ice) return;
  const offer = direct === 'guest' ? document.querySelector<HTMLTextAreaElement>('#rtcOffer')!.value : '';
  if (direct) disablePresence();
  closeRoom();
  const quick = saved?.quick ?? minimum !== null;
  const options: Options = { mode: format, size, level: difficulty, map: resolveMap() };
  if (minimum !== null) options.casual = navigation.casual;
  if (format === 'freight') options.firstSide = preferences.firstSide;
  if (location.hash.startsWith('#room=')) history.replaceState(null, '', location.pathname + location.search);
  setState('room');
  show(
    direct ? '好友直连' : quick ? '快速匹配' : '服务器房间',
    '<p id="netProgress">正在连接…</p>' + button('back', '取消', 'secondary'),
  );
  const events: Events = {
    admission: gameProfiles.admission,
    error: (msg) => {
      if (r === room) netFail(msg);
    },
    status(retrying) {
      r.rejoining = retrying;
      if (retrying) {
        r.negotiation?.cancel();
        r.negotiation=undefined;
        r.prediction = null;
        r.motionAt = null;
        clearInput();
        if ($('#netStatus')) $('#netStatus').textContent = '连接中断，正在重连…';
      }
    },
    world(frame) {
      if (r === room && r.active) readWorld(frame);
    },
    notice(m) {
      if (r !== room) return;
      switch (m.type) {
        case 'prepare':
          if (!(r.server instanceof Session) || r.active || m.slot!==r.slot) return;
          if (!r.server.autoRTC) return r.server.send({type:'rtc',step:'fail',id:m.id});
          r.negotiation?.cancel();
          r.negotiation=new Negotiation(m,c=>r.server.send(c));
          $('#netStatus').textContent='服务器繁忙，正在建立直连…';
          r.negotiation.start();
          return;
        case 'signal':
          if (r.negotiation?.plan.id===m.id) void r.negotiation.receive(m.from,m.data);
          return;
        case 'cancelRTC':
          if (r.negotiation?.plan.id===m.id) {
            r.negotiation.cancel();
            r.negotiation=undefined;
          }
          return;
        case 'commitRTC': {
          const pending=r.negotiation;
          if (!pending || pending.plan.id!==m.id) return;
          r.server.close();
          r.negotiation=undefined;
          disablePresence();
          const next=new DirectSession(events,{});
          r.direct=r.server=next;
          try { next.adopt(pending); }
          catch { pending.cancel(); netFail('直连已中断，请重新进入房间。'); }
          return;
        }
        case 'roster': {
          const changedLeader = r.slot !== m.slot && (m.slot === 0 || r.slot === 0);
          Object.assign(r, {
            ready: true,
            quick: m.quick,
            config: m.config,
            code: m.code,
            slot: m.slot,
            deadline: m.remaining < 0 ? 0 : performance.now() + m.remaining,
          });
          if (changedLeader && $('#castPicks')) {
            $('#game').append($('#chat'));
            clearInterval(r.countdown);
            buildPicker(r);
          }
          showSeats();
          break;
        }
        case 'begin':
          Object.assign(r, { ready: true, config: m.config, slot: m.slot });
          if (!r.active) {
            r.active = true;
            start({ ...m.config, openingCarrier: m.openingCarrier });
          }
          break;
        case 'taken':
          $('#netStatus').textContent = m.message;
          break;
        case 'chat':
          displayChat(r, m.slot, m.text, m.secret);
          break;
      }
    },
  };
  const server = ice ? new DirectSession(events, ice) : new Session(events);
  const r: ClientRoom = {
    direct: server instanceof DirectSession ? server : undefined,
    quick,
    active: false,
    ready: false,
    waitSince: performance.now(),
    slot: -1,
    server,
    motionAt: null,
    motionMs: 67,
  };
  room = r;
  navigation.connected = true;
  if (server instanceof DirectSession) {
    if (direct === 'host') server.create(options);
    else exchange(server, offer);
    return;
  }
  server.connect(
    saved
      ? { type: 'resume', code: saved.code, ticket: saved.ticket }
      : minimum !== null
        ? { type: 'queue', options, minimum, p: selected }
        : code
          ? { type: 'join', code }
          : { type: 'create', options, listed: navigation.hosting === 'public' },
  );
}
function resumeGame() {
  const t = readReturn();
  if (t) connectRoom(t.code, null, t);
  else back();
}
function offerReturn() {
  const t = readReturn();
  $('#returnGame').hidden = !t;
  if (!t || location.hash.startsWith('#room=')) return false;
  resumeGame();
  return true;
}
function pickInRoom(p: number) {
  if (room?.ready && !room.active) room.server.send({ type: 'pick', p });
}
function launchRoom() {
  if (room?.slot === 0 && !room.active) room.server.send({ type: 'launch' });
}
function buildPicker(r: ClientRoom) {
  if (!r.config) return;
  const conf = r.config;
  show(
    r.direct ? '好友直连' : r.quick ? (conf.casual ? '休闲匹配 · 不计战绩' : '竞技匹配') : '服务器房间',
    button('back', icon('cross') + '<span class="sr">离开房间</span>', 'close') +
      '<div class="roomPanel">' +
      (r.quick
        ? '<strong id="queueStatus"></strong>'
        : r.direct
          ? '<div class="invite">' +
            (r.slot === 0 ? button('rtcInvite', '邀请好友') : '好友直连') +
            '</div><small id="roomRoute" role="status"></small>'
          : '<div class="invite"><strong>' +
            r.code +
            '</strong><button data-action="copy">复制邀请</button></div><small id="roomRoute" role="status"></small>') +
      '<div class="draft"><section><h3>选择出战角色</h3><div id="castPicks"></div>' +
      '</section>' +
      '<section class="teamList"><h3>' +
      modeTitle(conf.mode, conf.size) +
      ' · ' +
      LEVELS[conf.level].name +
      ' · ' +
      arenas[conf.map].name +
      '</h3><div class="seats"></div><p id="roomCount"></p></section></div>' +
      '<div class="roomFooter"><div><strong id="myPick"></strong><div id="netStatus" role="status"></div></div>' +
      (r.quick
        ? button('back', '取消匹配', 'secondary')
        : r.slot === 0
          ? button('launch', '全员开战')
          : ['solo', 'spy', 'duel'].includes(conf.mode)
            ? ''
            : button('switchTeam', '切换阵营', 'secondary')) +
      '</div></div>',
  );
  $('.teamList').append($('#chat'));
  updateChannel();
  $('#chat').hidden = false;
  if (r.quick) r.countdown = window.setInterval(() => updateQueue(r), 250);
  for (const card of players) {
    const p = card.p;
    const btn = document.createElement('button');
    btn.dataset.pick = String(p);
    btn.style.setProperty('--tint', card.color);
    btn.title = POWERS[p].skills.map(([n, d], i) => keyLabel('qer'[i]) + ' ' + n + ' · ' + d).join('\n');
    const img = document.createElement('canvas');
    img.width = 256;
    img.height = 190;
    fillCanvas(img, card, true);
    const name = document.createElement('span');
    name.textContent = card.alias;
    const ability = document.createElement('span');
    ability.textContent = card.ability;
    btn.append(img, name, ability);
    btn.append(document.createElement('small'));
    btn.onclick = () => pickInRoom(p);
    $('#castPicks').append(btn);
  }
}
function showSeats() {
  const r = room;
  if (!r?.config) return;
  const conf = r.config,
    solo = ['solo', 'spy', 'duel'].includes(conf.mode);
  if (!$('#castPicks')) buildPicker(r);
  if (!r.quick)
    $('#roomRoute').textContent = r.direct ? '请保持页面在前台，房主离开将结束对局。' : '常驻服掉线保留席位 3 分钟，繁忙时可自动转直连';
  const count = conf.seats.filter((s) => s && !s.away).length;
  const waiting = conf.seats.filter((s) => s?.p === null).length;
  const mine = conf.seats[r.slot]!.p;
  const team = (i: number) => (conf.mode === 'freight' ? freightSide(i, conf.firstSide) : i % 2);
  const seatName = (i: number) =>
    (solo ? '' : conf.mode === 'freight' ? factions[team(i)] + ' · ' : i % 2 ? '红 · ' : '蓝 · ') +
    'P' +
    (i + 1);
  $('.seats').innerHTML = conf.seats
    .map(
      (s, i) =>
        '<div data-slot="' + (!s ? 'empty' : s.away ? 'away' : s.p === null ? 'picking' : 'ready') + '" class="seat ' +
        (i === r.slot ? 'current' : '') +
        '"><span style="color:' +
        (solo ? WHITE : TEAM_COLORS[team(i)]) +
        '">' +
        seatName(i) +
        '</span><b>' +
        (s ? (s.p === null ? '选人中' : abilityLabel(s.p)) : '空位') +
        '</b><small>' +
        (i === r.slot ? '你' : i === 0 ? '房主' : s?.away ? '重连中' : s ? '' : conf.mode === 'duel' ? '等待对手' : 'AI 补位') +
        '</small></div>',
    )
    .join('');
  for (const btn of modal.querySelectorAll<HTMLButtonElement>('[data-pick]')) {
    const owner = conf.seats.findIndex((s) => s?.p === Number(btn.dataset.pick));
    btn.disabled = owner >= 0 && owner !== r.slot;
    btn.setAttribute('aria-pressed', String(owner === r.slot));
    btn.querySelector('small')!.textContent = owner < 0 ? '' : owner === r.slot ? '你' : 'P' + (owner + 1);
  }
  $('#roomCount').textContent =
    count + ' / ' + conf.seats.length + ' 真人　·　' + (waiting ? waiting + ' 人选人中' : '已选好');
  $('#myPick').textContent =
    seatName(r.slot) +
    '　' +
    (mine === null ? '请选择角色' : abilityLabel(mine) + ' · ' + baseHealth(mine, conf.mode) + ' HP');
  if (r.quick) {
    $('#netStatus').textContent = !r.deadline
      ? '匹配中 · 至少 ' + conf.minimum + ' 名真人开战'
      : mine === null
        ? '首选已被占用，请改选。超时将随机分配。'
        : conf.mode === 'duel' ? '对手已到齐，开战前可改选。' : '可改选，空位由 AI 补齐。';
    updateQueue(r);
    return;
  }
  $('#netStatus').textContent =
    mine === null
      ? '点击可用的选项，开战前可改选。'
      : count < 2
        ? r.direct
          ? '点击邀请好友，等待加入。'
          : '复制邀请，等好友加入。'
        : waiting
          ? '等待其他玩家选好。'
          : r.slot === 0
            ? '全员就位，可以开战。'
            : '全员就位，等待房主开始。';
  const launch = $('[data-action=launch]');
  if (launch) launch.disabled = !canLaunch(conf);
  const swap = $('[data-action=switchTeam]');
  if (swap) swap.disabled = !conf.seats.some((s, i) => !s && team(i) !== team(r.slot));
}
function switchTeam() {
  if (room && room.slot !== 0 && !room.active) room.server.send({ type: 'swap' });
}
async function copyRoom() {
  if (!room?.code) return;
  const invite = new URL(location.href);

  invite.hash = 'room=' + room.code;
  const text = location.protocol.startsWith('http') ? invite.href : room.code;
  const status = $('#netStatus');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = '已复制，发给好友即可。';
  } catch {
    status.textContent = text;
  }
}
function readWorld(m: Frame) {
  if (!isWorldFrame(m) || !match || !room) throw Error();
  const currentRoom = room;
  const b = match;
  if (
    !Array.isArray(m.people) ||
    m.people.length !== b.fighters.length ||
    !Number.isFinite(m.state?.time) ||
    !Array.isArray(m.state.score)
  )
    throw Error();
  if (b.mode === 'freight' && (!validFreight(m.state.freight) || m.state.score.length !== 3)) throw Error();
  if (
    b.mode === 'bomb' &&
    m.state.bomb?.owner != null &&
    m.state.bomb.owner !== -1 &&
    !b.fighters[m.state.bomb.owner]
  )
    throw Error();
  const now = performance.now(),
    gap = now - (room.motionAt ?? now);
  const step = (m.state.time - b.time) * 1000;
  const moving =
    room.motionAt != null &&
    gap < 350 &&
    step > 0 &&
    step < 300 &&
    b.round === m.state.round &&
    !m.state.pauseRound &&
    !m.clock &&
    !m.result;
  room.motionMs = moving ? Math.max(45, Math.min(135, room.motionMs * 0.75 + step * 0.25)) : 67;
  room.motionAt = now;
  for (const k of worldFields) Reflect.set(b, k, m.state[k]);
  if (b.teamGame && Array.isArray(m.state.readySeats)) {
    b.readySeats = m.state.readySeats.filter((i) => Number.isInteger(i) && i >= 0 && i < b.fighters.length);
  }
  b.storyEnabled = Array.isArray(m.stories) && m.stories.length === b.fighters.length;
  if (b.storyEnabled) {
    if (
      !m.stories.every(
        (q) =>
          q &&
          [0, 1].includes(q.visited) &&
          Number.isFinite(q.safe) &&
          q.safe >= 0 &&
          q.safe <= 35 &&
          Number.isSafeInteger(q.actions) &&
          q.actions >= 0 &&
          Number.isInteger(q.done) &&
          q.done >= 0 &&
          q.done <= 7,
      )
    )
      throw Error();
    b.fighters.forEach((f, i) => {
      f.story = m.stories[i];
    });
  }
  if (b.freight || b.mode === 'duel') b.storyEnabled = false;
  if (b.mode === 'spy') {
    if (!m.caseFile?.pack || !Array.isArray(m.personal?.partners) || !Array.isArray(m.personal.cds))
      throw Error();
    b.caseFile = m.caseFile;
    b.personal = m.personal;
    b.storyEnabled = false;
  }
  setClock(m.clock);
  const oldUlt = b.me.ultTime,
    oldHP = b.me.hp,
    oldAttack = b.me.attack;
  b.screened = !room.direct && !m.result;
  m.people.forEach((values, id) => {
    const f = b.fighters[id],
      n = fighterFields.length;
    if (values[0] === null) {
      if (!b.screened || f.team === b.me.team || values.length !== 8) throw Error();
      const [, p, human, dead, kills, deaths, assists, total] = values;
      if (!validPower(Number(p))) throw Error();
      Object.assign(f, {
        hidden: true,
        p,
        human,
        dead,
        kills,
        deaths,
        assists,
        total,
        x: -10000,
        y: -10000,
        vx: 0,
        vy: 0,
        hp: 0,
        energy: 0,
        cd: [],
        history: [],
        windup: null,
        aim: null,
        from: null,
        to: null,
        drift: null,
        name: (human || b.caseFile ? 'P' + (id + 1) : 'AI') + '·' + abilityLabel(Number(p)),
        profile: players.find((v) => v.p === p),
      });
      return;
    }
    f.hidden = false;
    const prev = { x: f.x, y: f.y },
      last = f.to,
      alive = !f.dead;
    fighterFields.forEach((k, i) => (f[k] = values[i]));
    if (
      !validPower(f.p) ||
      (f.windup?.heading != null && !Number.isFinite(f.windup.heading)) ||
      !Number.isFinite(f.gold) ||
      !Number.isFinite(f.xp) ||
      !Array.isArray(f.gear) ||
      f.gear.length !== equipment.length ||
      !f.gear.every((n, i) => Number.isInteger(n) && n >= 0 && n <= gearLimit(i)) ||
      !Number.isSafeInteger(f.kills) ||
      !Number.isSafeInteger(f.deaths) ||
      !Number.isFinite(f.total)
    )
      throw Error();
    f.cd = values.slice(n, n + 3).map(Number);
    f.history = values[n + 3] == null ? [] : [{ x: values[n + 3], y: values[n + 4] }];
    f.profile = players.find((c) => c.p === f.p);
    f.color = f.profile?.color || POWERS[f.p].color;
    f.name = (f.human || b.caseFile ? 'P' + (id + 1) : 'AI') + '·' + abilityLabel(f.p);
    f.aim = { x: f.x, y: f.y };
    if (f === b.me && (!moving || !alive || f.dead || !last || distance(last, f) >= 100))
      currentRoom.prediction = null;
    f.from = moving && alive && !f.dead && last && distance(prev, f) < 100 ? prev : null;
    // 只按实际位移短暂推算，撞墙、停步或瞬移不继续向前滑。
    f.drift =
      f.from && distance(last, f) <= step * 0.48
        ? { x: (f.x - last.x) / step, y: (f.y - last.y) / step }
        : null;
    f.to = { x: f.x, y: f.y };
  });
  readDoubles(b, m.doubles, moving);
  readPack(b, m.beasts, m.hunts, moving);
  b.shots = m.shots.map(([x, y, vx, vy, r, color]) => ({ x, y, vx, vy, r, color }));
  b.blocks = m.blocks.map(([x, y, w, h, type, hp, max, style, flash]) => ({
    x,
    y,
    w,
    h,
    type,
    hp,
    max,
    style,
    flash,
  }));
  for (const k of ['fx', 'fields', 'items', 'news', 'towers', 'minions'] as const) Reflect.set(b, k, m[k]);
  if (b.me.ultTime != null && oldUlt !== b.me.ultTime && b.me.profile)
    b.special = { profile: b.me.profile, title: b.me.profile.ability, time: b.time };
  if (b.me.hp < oldHP) beep('hit');
  else if (b.me.attack > oldAttack) beep('shot');
  if (m.result) {
    if (
      !Array.isArray(m.result) ||
      m.result.length !== b.fighters.length ||
      m.result.some((n) => !Number.isInteger(n) || n < 1 || n > b.fighters.length)
    )
      throw Error();
    b.mvpId = m.mvp;
    b.silverId = m.silver;
    const takes = m.towerTakes;
    if (Array.isArray(takes))
      b.fighters.forEach((f, i) => {
        if (Number.isInteger(takes[i]) && takes[i] >= 0 && takes[i] <= 6) f.towerTakes = takes[i];
      });
    b.rank = m.result[room.slot];
    for (const f of b.fighters) f.rank = m.result[f.id];
  }
}
function smoothGuests(now: number, input: Input) {
  if (!room || !match) return;
  const elapsed = now - (room.motionAt ?? now);
  const t = clamp(elapsed / room.motionMs, 0, 1);
  const extra = clamp(elapsed - room.motionMs, 0, 50);
  for (const f of match.combatants())
    if (f.from)
      for (const k of ['x', 'y']) f[k] = f.from[k] + (f.to[k] - f.from[k]) * t + (f.drift?.[k] || 0) * extra;
  predictWalk(room, match, clock, now, input);
  match.me.aim = aimPoint() || match.autoAim(match.me);
  match.me.angle = angle(match.me, match.me.aim);
}

export {
  directMenu,
  inviteFriend,
  toggleChat,
  room,
  startBattleChat,
  abilityLabel,
  closeRoom,
  quickMenu,
  connectRoom,
  resumeGame,
  onlineMenu,
  joinRoom,
  launchRoom,
  copyRoom,
  switchTeam,
  smoothGuests,
  bindChat,
  offerReturn,
  localChat,
};
