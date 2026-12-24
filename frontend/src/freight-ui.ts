import { monoCaption, basic } from './render/brush';
import { meter } from './render/basic';
import { $, queue, held, keyLabel, clock, state } from './app.ts';
import { type HudPanel, circle, label, panel, rect, path, TEAM_COLORS, INK, WHITE, LIME, timeText } from './draw.ts';
import { distance, angle, type Battle, type Point } from '../../shared/battle.ts';
import {
  factions,
  routeNames,
  rules,
  services,
  cargo,
  job,
  vendor,
  beacon,
  threatened,
} from '../../shared/freight.ts';

type Brush = CanvasRenderingContext2D;
const gold = '#ffd878';
const goal = (i: number) => (i === 2 ? rules.samples : rules.goal);
export function freightSummary(b: Battle) {
  return factions.map((n, i) => n + ' ' + b.score[i] + '/' + goal(i)).join('　');
}
export function freightStats(b: Battle) {
  const a = b.freight!.people[b.me.id];
  return [
    '送达 ' + a.runs + ' 件',
    '偷盗 ' + a.thefts + ' 次 · 销赃 ' + a.runs + ' 件',
    '交易 ' + a.sales + ' 次 · 掉件采样 ' + a.scans + ' 次',
  ][b.me.team];
}
export function setupFreight(b: Battle) {
  const box = $('#freightPanel');
  box.hidden = !b.freight;
  $('#game').classList.toggle('freight', !!b.freight);
  if (!b.freight) return;
  $('#storyHud').hidden = true;
  const team = b.me.team;
  box.style.setProperty('--side', TEAM_COLORS[team]);
  box.innerHTML =
    '<details open><summary id="frRole"></summary><div id="frBody">' +
    '<div id="frCompact"></div><p id="frGoal"></p><div id="frLanes"></div>' +
    '<button id="frAct"></button><div id="frKeys"><button data-order="1"></button><button data-order="2"></button><button data-order="g"></button></div>' +
    '<div id="frShop" hidden>选一项，超市将获得 1 份货样<div><button data-order="3"></button><button data-order="deal1"></button><button data-order="deal2"></button></div></div>' +
    '<details><summary>阵营技巧</summary><div id="frTips"></div></details></div></details>';
  $('#frRole').textContent = '亡命快递  /  ' + factions[team];
  $('#frTips').textContent =
    [
      '取件后短时间内不会被偷，快被偷时交给附近空手队友。保险让掉件保留 5 秒，极速配送加速 12 秒，安全路线提供侦察。',
      '贴住持件人，停止普攻并长按互动。从背后偷盗读条缩短 25%。清除追踪能隐去信号，地下通道可抄近路，黑市武装增强伤害。',
      '跟随未采样的包裹，靠近即可为持件人提供交易。开摊扩大交易范围。长按互动采样掉件，受到伤害会打断。',
    ][team] +
    ' 运输车出现后，超市守车 ' +
    rules.escape +
    ' 秒获胜。其他阵营可击毁它或抢先得分。';
  const act = $('#frAct');
  act.onpointerdown = (e) => {
    if (state !== 'battle' || clock) return;
    act.setPointerCapture(e.pointerId);
    held.add('f');
  };
  act.onlostpointercapture =
    act.onpointercancel =
    act.onpointerup =
      () => {
        held.delete('f');
      };
  for (const btn of box.querySelectorAll<HTMLButtonElement>('[data-order]')) {
    btn.onclick = () => {
      if (state === 'battle' && !clock) queue.push(btn.dataset.order!);
    };
  }
  $('#frKeys [data-order=g]').hidden = team === 1;
  if (team !== 2)
    box.querySelectorAll('#frShop button').forEach((el, i) => {
      el.textContent = (i ? '' : keyLabel('3') + ' ') + services[team][i];
    });
  refreshFreight(b);
}
function put(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
export function refreshFreight(b: Battle) {
  const s = b.freight!,
    f = b.me,
    a = s.people[f.id],
    q = cargo(b, f),
    t = b.time;
  const action = job(b, f),
    danger = threatened(b, f);
  const msg = f.dead
    ? '复活倒计时 ' + Math.ceil(f.respawn) + ' 秒'
    : danger
      ? '正在被偷！拉开距离或交接'
      : q
        ? (q.stolen ? '去红色黑市销赃' : '送往' + routeNames[q.lane] + '蓝色签收站') +
          (q.insured ? ' · 已投保' : '')
        : s.truck
          ? f.team === 2
            ? '保护紫色运输车'
            : '拦截运输车或抢先得分'
          : [
              '到金色取件点，护送或追回包裹',
              '贴近持件人，背后下手更快',
              a.stall > t ? '开摊中 · 靠近持件人交易' : '靠近持件人交易，或采样掉件',
            ][f.team];
  put($('#frGoal'), msg);
  const shortScore = b.score.map((score, i) => ['送', '盗', '样'][i] + score + '/' + goal(i)).join('  ');
  const compact = s.truck
    ? '撤离 ' + Math.ceil(s.truck.until - t) + 's'
    : s.extra
      ? '加时'
      : timeText(Math.ceil(b.timer));
  put($('#frCompact'), compact + '  ' + shortScore);
  put(
    $('#frLanes'),
    s.parcels
      .map(
        (p) =>
          routeNames[p.lane] +
          ' ' +
          (p.ready > t
            ? Math.ceil(p.ready - t) + '秒'
            : p.owner == null
              ? p.dropped
                ? '掉落'
                : '可取'
              : p.stolen
                ? '被盗'
                : '在途') +
          (f.team === 2 && p.sampled ? '✓' : ''),
      )
      .join('　'),
  );
  const btn = $('#frAct') as HTMLButtonElement;
  btn.disabled = !!clock || f.dead;
  put(
    btn,
    '长按 ' +
      keyLabel('f') +
      ' · ' +
      (action ? action.kind + ' ' + Math.max(0, action.duration - f.action).toFixed(1) + 's' : '互动'),
  );
  btn.style.setProperty('--done', (action ? Math.min(100, (100 * f.action) / action.duration) : 0) + '%');
  const power = (key: string, name: string, until: number, locked = false) => {
    const el = $('#frKeys [data-order="' + key + '"]') as HTMLButtonElement;
    el.disabled = !!clock || f.dead || locked || until > t;
    put(el, keyLabel(key) + ' ' + (until > t ? Math.ceil(until - t) + 's' : name));
  };
  power('1', f.team === 1 ? '潜行' : '疾跑', a.burst);
  power('2', '侦察', a.radar);
  if (f.team !== 1) power('g', f.team === 2 ? '开摊' : '交接', a.pass, !f.team && !q);
  $('#frShop').hidden = !vendor(b, f);
}

function parcel(c: Brush, p: Point, color: string) {
  const { x, y } = p;
  path(c, [x - 17, y - 8, x, y - 17, x + 17, y - 8, x + 17, y + 11, x, y + 20, x - 17, y + 11], color, INK, 3);
  path(c, [x - 17, y - 8, x, y + 1, x + 17, y - 8], null, INK, 2);
  rect(c, x - 1, y, 2, 19, INK);
  path(c, [x - 8, y - 12, x + 8, y - 4, x + 8, y + 4], null, WHITE, 4);
}
export function paintFreight(c: Brush, b: Battle, unit = 0) {
  const s = b.freight!,
    f = b.me,
    q = cargo(b, f);
  const stops: { p: Point; name: string; color: string }[] = [];
  const pin = (p: Point, name: string, color: string, r: number) => {
    if (basic(c)) {
      const x = p.x * (unit || 1), y = p.y * (unit || 1), d = unit ? 4 : 15;
      if (!unit) circle(c, x, y, r, null, WHITE, 2);
      if (p === s.market) path(c, [x-d,y,x,y-d,x+d,y,x,y+d], INK, WHITE, 2);
      else if (p === s.garage) rect(c, x-d, y-d, d*2, d*2, WHITE);
      else {
        const dy = color === gold ? d : -d;
        path(c, [x-d, y+dy, x, y-dy, x+d, y+dy], INK, WHITE, 2);
      }
      return;
    }
    if (unit) {
      circle(c, p.x * unit, p.y * unit, 4, color, INK, 1.4);
      return;
    }
    circle(c, p.x, p.y, r, color + '12', color + '99', 3);
    circle(c, p.x, p.y, r - 8, null, color + '44', 2);
    for (let k = 0; k < 4; k++) {
      c.save();
      c.translate(p.x, p.y);
      c.rotate((k * Math.PI) / 2);
      path(c, [-12, r, 0, r - 9, 12, r], null, color, 4);
      c.restore();
    }
    label(c, name, p.x, p.y - r - 18, 17, color, 'center', 5);
  };
  pin(s.market, '黑市', TEAM_COLORS[1], 130);
  pin(s.garage, s.truck ? '运输车' : '撤离点', TEAM_COLORS[2], 96);
  for (const p of s.parcels) {
    const lane = routeNames[p.lane];
    pin(p.from, lane + '取件' + (p.ready > b.time ? ' · ' + Math.ceil(p.ready - b.time) + 's' : ''), gold, 116);
    pin(p.to, lane + '签收', TEAM_COLORS[0], 130);
    if (p.ready > b.time) continue;
    const signal = beacon(b, f, p);
    if (signal) {
      const tint = p.stolen ? TEAM_COLORS[1] : gold;
      if (p.owner != null && signal === p) for (const d of b.doubles) {
        if (d.owner !== p.owner || !b.visible(d, f)) continue;
        if (unit) rect(c, d.x * unit - 4, d.y * unit - 4, 8, 8, tint);
        else parcel(c, { x: d.x, y: d.y - 73 }, tint);
      }
      if (unit) rect(c, signal.x * unit - 4, signal.y * unit - 4, 8, 8, tint);
      else if (p.owner == null) parcel(c, p, tint);
      else if (signal !== p) {
        if (basic(c)) circle(c, signal.x, signal.y, 12, null, WHITE);
        else label(c, '上次信号', signal.x, signal.y, 16, tint, 'center', 4);
      }
      else if (b.visible(b.fighters[p.owner], f)) parcel(c, { x: p.x, y: p.y - 73 }, tint);
    }
    if (q || (f.team === 2 && p.sampled)) continue;
    const name = !signal
      ? '黑市'
      : p.stolen
        ? '截货'
        : p.owner == null
          ? f.team === 1
            ? '埋伏'
            : f.team === 2
              ? p.dropped
                ? '采样'
                : '候客'
              : lane + '取件'
          : f.team === 2
            ? '交易'
            : f.team
              ? '偷盗'
              : '护送';
    stops.push({ p: signal ?? s.market, name, color: p.stolen ? TEAM_COLORS[1] : gold });
  }
  if (unit) return;
  if (s.truck) {
    const { x, y, hp, max } = s.truck;
    c.save();
    c.translate(x, y);
    for (const i of [-1, 1]) for (const j of [-1, 1]) rect(c, i * 34 - 12, j * 31 - 7, 24, 14, INK);
    panel(c, -62, -30, 124, 60, '#613e95', '#e9caff');
    rect(c, -54, -25, 68, 50, '#bc9aef');
    rect(c, 31, -23, 15, 46, '#91f7ff');
    for (const dy of [-22, 16]) rect(c, 53, dy, 7, 6, gold);
    path(c, [-32, -12, -11, 0, -32, 12], null, '#442766', 7);
    rect(c, -65, -57, 130, 10, INK);
    rect(c, -63, -55, (126 * hp) / max, 6, TEAM_COLORS[2]);
    c.restore();
  }
  if (f.dead) return;
  let dest = stops.sort((a, d) => distance(a.p, f) - distance(d.p, f))[0];
  if (q)
    dest = {
      p: q.stolen ? s.market : q.to,
      name: q.stolen ? '黑市' : routeNames[q.lane] + '签收',
      color: TEAM_COLORS[f.team],
    };
  else if (s.truck) dest = { p: s.truck, name: f.team === 2 ? '守车' : '拦车', color: TEAM_COLORS[2] };
  if (!dest || distance(f, dest.p) < 120) return;
  const dir = angle(f, dest.p);
  c.save();
  c.translate(f.x, f.y);
  c.rotate(dir);
  path(c, [99, 0, 76, -12, 81, 0, 76, 12], dest.color, INK, 3);
  c.translate(140, 0);
  c.rotate(-dir);
  label(c, dest.name, 0, 0, 16, dest.color, 'center', 5);
  c.restore();
}
export function freightHud(c: Brush, b: Battle, width: number, glass: HudPanel) {
  const s = b.freight!,
    mid = width / 2,
    y = 16;
  if (basic(c)) {
    glass(mid - 150, y, 300, 54);
    for (const i of [0, 1, 2])
      monoCaption(c, b.score[i] + '/' + goal(i), mid - 110 + i * 70, y + 18, 15, 64);
    monoCaption(c, s.extra ? '加时' : timeText(Math.ceil(b.timer)), mid + 102, y + 18, 15, 74);
    const action = job(b, b.me);
    if (action) meter(c, mid - 64, y + 34, 128, 10, b.me.action / action.duration);
    if (threatened(b, b.me)) path(c, [mid-9, y+78, mid, y+62, mid+9, y+78], INK, WHITE, 2);
    return;
  }
  if (width < 890) {
    const message = s.truck
      ? '运输车剩余 ' + Math.ceil((s.truck.hp * 100) / s.truck.max) + '%'
      : s.until > b.time
        ? s.notice
        : '';
    if (message) label(c, message, mid, 187, 14, LIME, 'center', 4);
    return;
  }
  glass(mid - 180, y, 360, 54);
  for (const [i, name] of factions.entries()) {
    const x = mid + (i - 1) * 113;
    label(c, name + '  ' + b.score[i] + '/' + goal(i), x, y + 17, 16, TEAM_COLORS[i]);
    const n = goal(i);
    for (let j = 0; j < n; j++)
      rect(c, x - 45 + (92 * j) / n, y + 32, 92 / n - 3, 5, j < b.score[i] ? TEAM_COLORS[i] : '#48506a');
  }
  const clockText = s.extra ? '加时' : timeText(Math.ceil(b.timer));
  const note = s.truck
    ? '撤离 ' +
      Math.ceil(s.truck.until - b.time) +
      's  ·  车况 ' +
      Math.ceil((100 * s.truck.hp) / s.truck.max) +
      '%'
    : s.until > b.time
      ? s.notice
      : '';
  label(c, clockText + (note ? '    ' + note : ''), mid, y + 70, 16, note ? LIME : WHITE, 'center', 5);
  if (threatened(b, b.me)) label(c, '有人正在偷你的包裹！', mid, y + 96, 19, gold, 'center', 5);
}
