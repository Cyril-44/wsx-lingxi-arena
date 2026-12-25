import { icon, emblem } from './icons';
import { monoCaption } from './brush';
import { display } from './display';

type Brush = CanvasRenderingContext2D;
const controls =
  'button, input:not([type=hidden]), select, textarea, summary, a[href], [role=slider], .filePick';
const panels =
  '.roomBrowser, #gearPreview, #messageFeed > div, .emptyRooms, .settingRow, .serverCheck, .seat, #battleLine .playerFace, #matchIntro .playerFace, #casePanel, #freightPanel, #storyHud, #gearHud, #chat, #store, #liveBoard, #debate, #tutorialCoach, #netDebug';
const lines =
  'p, .help-grid span, .moveNote, #chatLog > *, tr, .invite strong, #menuTitle, #chatLog:empty, [role=status]';
const targets = [controls, panels, lines, 'progress', '#modeName'].join(',');
const paper = '#fff';
const ink = '#000';
const tau = Math.PI * 2;

function border(c: Brush, box: DOMRect, radius: number, fill: string, stroke: string) {
  c.beginPath();
  c.roundRect(box.left + 1, box.top + 1, box.width - 2, box.height - 2, radius);
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = stroke;
  c.stroke();
}
function dot(c: Brush, x: number, y: number, r: number, filled = true) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  if (filled) c.fill();
  else c.stroke();
}
function keyOf(el: HTMLElement) {
  if (el.matches('.close, [aria-label="关闭商店"], #rtcCancel')) return 'close';
  if (el.matches('.ruleSlider button')) return el.matches(':first-child') ? 'previous' : 'next';
  if (el.matches('.roomStatus')) return 'refresh';
  if (el.matches('input,textarea,select')) return 'input';
  if (el.matches('[type=submit]')) return 'check';
  if (el.matches('[data-action=sound][aria-pressed=false]')) return 'mute';
  return el.dataset.mode || el.dataset.format || el.dataset.policy || el.dataset.action || el.id;
}

// Read only the direct caption of known menu controls. Never copy account names,
// form values, chat, room titles or the explanatory text nested in a button.
const actions = new Set([
  'single', 'multi', 'previous', 'start', 'quick', 'create', 'prepareDirect', 'browseQuick',
  'host', 'manual', 'online', 'direct', 'lockRole', 'watch', 'ready', 'match', 'back', 'home', 'resume',
  'settings', 'full', 'courseTree', 'returnGame', 'rematch', 'returnMode', 'maps',
  'tutorialPracticeStart', 'localHistory', 'notice', 'changelog', 'accounts',
]);
function caption(el: HTMLElement) {
  if (el.matches('.statusLink')) return '服务状态 ↗';
  if (el.id === 'accountBtn') return '账号';
  if (el.matches('.ruleSlider [role=slider]')) return el.getAttribute('aria-valuetext');
  if (!actions.has(el.dataset.action ?? '') &&
      !el.matches('[data-format],[data-level],[data-policy],#competitive,#casual,#settingsPanel nav button,#themeToggle,#themeKey,[data-visibility]'))
    return;
  return Array.from(el.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())?.textContent?.trim();
}

function drawControl(c: Brush, el: HTMLElement, box: DOMRect, index: number) {
  const { width: w, height: h, left, top } = box;
  const x = left + w / 2,
    y = top + h / 2;
  const active = el.matches('[aria-pressed=true], :checked, .mine, .selected, .current, .owned, :active');
  const disabled = el.matches(':disabled,[aria-disabled=true]');
  const hover = !disabled && el.matches(':hover,:focus-visible');
  const fg = active ? ink : paper;
  c.globalAlpha = disabled ? 0.38 : 1;
  c.lineWidth = hover ? 2.5 : 1;
  if (disabled) c.setLineDash([3, 4]);
  border(c, box, Math.min(7, h * 0.17), active ? paper : ink, hover || active ? paper : '#aaa');
  c.setLineDash([]);
  c.strokeStyle = c.fillStyle = fg;
  c.lineWidth = 1.45;
  const seed = el.dataset.hero ?? el.dataset.power ?? el.dataset.pick ?? el.dataset.map ?? el.dataset.buy ?? el.dataset.bind;
  const slider = el.getAttribute('role') === 'slider';
  const key = keyOf(el);
  const title = caption(el);
  if (key === 'help') monoCaption(c, '?', x, y, 22, w, active);
  else if (title && w >= 48) {
    const size = Math.min(21, Math.max(12, Math.round(h * 0.34)));
    const gap = w >= 200 && h >= 42 && !slider ? size * 1.6 : 0;
    if (gap) icon(c, key, left + gap, y, size * 1.2);
    monoCaption(c, title, x, y, size, w - 12 - 2 * gap, active);
  } else if (slider || el.matches('input[type=range]')) {
    const input = el as HTMLInputElement;
    const min = Number(slider ? el.getAttribute('aria-valuemin') : input.min);
    const max = Number(slider ? el.getAttribute('aria-valuemax') : input.max);
    const value = Number(slider ? el.getAttribute('aria-valuenow') : input.value);
    const p = (value - min) / Math.max(1, max - min);
    c.fillRect(left + 10, y, w - 20, 1);
    dot(c, left + 10 + (w - 20) * p, y, 5);
  } else if (el.dataset.level !== undefined) {
    const count = Array.from(el.parentElement!.children).indexOf(el) + 1;
    for (let j = 0; j < count; j++)
      c.fillRect(x + (j - count / 2) * 6, y + 7 - (j + 1) * 3.2, 3, (j + 1) * 3.2);
  } else if (el.dataset.players) {
    const n = Number(el.dataset.capacity);
    icon(c, key, x, top + h * 0.38, Math.min(h * 0.39, 44));
    for (let i = 0; i < n; i++)
      dot(c, x + (i - (n - 1) * 0.5) * 15, top + h * 0.77, 4, i < Number(el.dataset.players));
    if (el.dataset.kind) icon(c, el.dataset.kind === 'competitive' ? 'duel' : el.dataset.kind === 'casual' ? 'multi' : 'host', box.right-21,top+19,17);
    if (el.dataset.rtc === 'true') icon(c,'direct',left+21,top+19,17);
  } else if (el.matches('input[type=checkbox],input[type=radio]')) {
    if (active) icon(c, 'check', x, y, Math.min(w, h));
  } else if (seed !== undefined) {
    emblem(c, Math.abs(Number(seed)), x, y, Math.min(w, h) * 0.3);
  } else if (key === 'input') {
    icon(c, 'input', left + 17, y, 16);
    if ((el as HTMLInputElement).value) c.fillRect(left + 32, y - 1, Math.min(w * 0.3, 60), 2);
  } else {
    const size = Math.min(40, h * 0.58, w * 0.58);
    if (!icon(c, key, x, y, size)) emblem(c, index, x, y, size * 0.46);
    if (w > 190 && h > 38) icon(c, 'next', box.right - 24, y, 16);
    if (el.classList.contains('roomStatus') && el.classList.contains('available')) dot(c, left + 9, y, 3);
  }
}

// A geometric index of the existing controls, without duplicate hit targets.
function layer(c: Brush, root: HTMLElement) {
  const modal = root instanceof HTMLDialogElement;
  if (modal) {
    c.fillStyle = '#000d';
    c.fillRect(0, 0, innerWidth, innerHeight);
    border(c, root.getBoundingClientRect(), 13, ink, paper);
  }
  const regions = new Map<HTMLElement, DOMRect | null>();
  const clipping = (node: HTMLElement) => {
    if (!regions.has(node)) {
      const style = getComputedStyle(node);
      regions.set(node, /auto|scroll|hidden|clip/.test(style.overflow) ? node.getBoundingClientRect() : null);
    }
    return regions.get(node);
  };
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(targets));
  // Popups and the score sheet sit above the field controls even if mounted earlier.
  const priority = (el: HTMLElement) =>
    el.closest('#liveBoard,#debate') ? 3 : el.closest('#chat,#tutorialCoach') ? 2 : el.closest('#store') ? 1 : 0;
  if (root.id === 'game') nodes.sort((a, b) => priority(a) - priority(b));
  nodes.forEach((el, index) => {
    if (el.matches('#store *')) return;
    const box = el.getBoundingClientRect();
    if (el.id === 'store') {
      // The real grayscale shop supplies icons and labels. Keep chat and Tab above it.
      c.clearRect(box.left, box.top, box.width, box.height);
      return;
    }
    if (
      box.width < 3 ||
      box.height < 3 ||
      box.bottom < 0 ||
      box.top >= innerHeight ||
      getComputedStyle(el).visibility === 'hidden'
    )
      return;
    c.save();
    for (let p = el.parentElement; p; p = p.parentElement) {
      const clip = clipping(p);
      if (clip) {
        c.beginPath();
        c.rect(clip.left, clip.top, clip.width, clip.height);
        c.clip();
      }
      if (p === root) break;
    }
    if (el.matches(controls)) drawControl(c, el, box, index);
    else if (el.id === 'modeName')
      monoCaption(c, el.textContent ?? '', box.left + box.width / 2, box.top + box.height / 2, 16, box.width);
    else if (el instanceof HTMLProgressElement && !el.closest('button')) {
      border(c, box, 2, ink, '#999');
      c.fillStyle = paper;
      c.fillRect(box.x + 1, box.y + 1, (box.width - 2) * el.position, box.height - 2);
    } else if (el.matches(panels)) {
      border(c, box, 9, ink, el.matches('.current') ? paper : '#777');
      if (el.matches('.playerFace')) {
        c.strokeStyle = c.fillStyle = paper;
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        if (el.matches('.out')) icon(c, 'close', x, y, 16);
        else if (el.dataset.slot === 'empty') dot(c, x, y, 4, false);
        else if (el.dataset.slot === 'away') icon(c, 'pause', x, y, 18);
        else {
          icon(c, 'single', x, y, 22);
          if (el.dataset.slot === 'ready') icon(c, 'check', x + 21, y, 14);
        }
      }
      if (el.matches('.emptyRooms')) icon(c, 'multi', box.x + box.width / 2, box.y + box.height / 2, 42);
    } else if (!el.closest('button') && el.textContent?.trim()) {
      // Give text-only information an anchor for the lens without echoing its contents.
      const y = box.y + Math.min(14, box.height / 2);
      c.fillStyle = '#999';
      c.fillRect(box.x + 4, y - 2, 4, 4);
      c.fillRect(box.x + 15, y, Math.max(0, Math.min(box.width - 24, 96)), 1);
    }
    c.restore();
  });
}

function diagram(c: Brush, x: number, y: number, r: number, seed: number) {
  c.save();
  c.translate(x, y);
  c.lineWidth = 1;
  c.strokeStyle = '#444';
  c.setLineDash([3, 7]);
  dot(c, 0, 0, r, false);
  c.setLineDash([]);
  for (let i = 0; i < 4; i++) {
    c.rotate(tau / 8);
    c.beginPath();
    c.ellipse(0, 0, r * 0.87, r * 0.36, 0, 0, tau);
    c.stroke();
    c.fillStyle = paper;
    dot(c, r * 0.87, 0, 3);
  }
  c.strokeStyle = paper;
  c.lineWidth = 2;
  emblem(c, seed, 0, 0, r * 0.25);
  c.restore();
}

export function paintInterface(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!;
  const ratio = Math.min(devicePixelRatio, 2);
  const w = Math.round(innerWidth * ratio),
    h = Math.round(innerHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, innerWidth, innerHeight);
  c.lineCap = c.lineJoin = 'round';
  if (display.black || document.querySelector('dialog[open]:is(.records,:has(#settingsPanel,#pauseMenu,#career,#festival))')) return;
  const lobby = document.querySelector<HTMLElement>('#lobby')!;
  if (!lobby.hidden) {
    const setup = lobby.querySelector('.setup:not([hidden])');
    if (!lobby.querySelector('.roomBrowser') && innerWidth > 800) {
      const id = Number(
        lobby.querySelector<HTMLElement>('[data-power][aria-pressed=true]')?.dataset.power ?? 3,
      );
      diagram(
        c,
        innerWidth * (setup ? 0.24 : 0.71),
        innerHeight * 0.5,
        Math.min(innerWidth * 0.18, innerHeight * 0.31),
        setup ? id : 3,
      );
    }
    layer(c, lobby);
  } else {
    layer(c, document.getElementById('game')!);
    const halo = document.getElementById('trainingHalo');
    if (halo && !halo.hidden) {
      const b = halo.getBoundingClientRect();
      c.strokeStyle = paper;
      c.lineWidth = 2;
      c.beginPath();
      c.roundRect(b.left, b.top, b.width, b.height, 15);
      c.stroke();
    }
  }
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) layer(c, dialog);
}
