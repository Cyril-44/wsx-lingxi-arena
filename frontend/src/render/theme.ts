import { pref, save } from '../preferences';
import { display } from './display';
import { paintInterface } from './interface';
import './theme.css';

const root = document.documentElement;
const desktop = !matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints === 0;
const keys = [
  ['Backquote', '反引号'],
  ['Backslash', '反斜杠'],
  ['F2', 'F2'],
  ['F4', 'F4'],
];
let key = desktop
  ? Math.max(
      0,
      keys.findIndex(([code]) => code === pref('lensKey', 'Backquote')),
    )
  : 0;
let radius = desktop ? Math.min(200, Math.max(60, Number(pref('lensSize', 110)) || 110)) : 110;
let toggleLens = desktop && pref('lensToggle', '0') === '1';
let x = innerWidth / 2,
  y = innerHeight / 2;
let overlay: HTMLCanvasElement | undefined;
let refreshFrame = 0;
let repaintField: () => void;
let blackout: (hidden: boolean) => void;
let events: AbortController | undefined;

// Every UI root is masked in local coordinates, including native top-layer dialogs.
function positionLens() {
  if (!display.observing) return;
  root.style.setProperty('--lens-x', x + 'px');
  root.style.setProperty('--lens-y', y + 'px');
  root.style.setProperty('--lens-size', radius + 'px');
  const nodes = document.querySelectorAll<HTMLElement>(
    '#lobby,dialog[open],#screenNotice,#game > :not(#field,#detailField)',
  );
  const rects = Array.from(nodes, (node) => node.getBoundingClientRect());
  nodes.forEach((node, i) => {
    const r = rects[i];
    if (
      !r.width ||
      !r.height ||
      x + radius < r.left ||
      x - radius > r.right ||
      y + radius < r.top ||
      y - radius > r.bottom
    ) {
      node.removeAttribute('data-aperture');
      return;
    }
    const mask =
      'radial-gradient(circle ' +
      radius +
      'px at ' +
      (x - r.left) +
      'px ' +
      (y - r.top) +
      'px,#000 99%,transparent 100%)';
    node.style.setProperty('--aperture', mask);
    node.toggleAttribute('data-aperture', true);
  });
}
// A binding changed while previewing applies to the next press.
let heldCode: string | undefined;
function observe(on: boolean) {
  heldCode = on ? keys[key][0] : undefined;
  if (display.observing === on) return;
  display.observing = on;
  if (on) {
    repaintField();
    positionLens();
  }
  root.toggleAttribute('data-observe', on);
  if (!on)
    for (const node of document.querySelectorAll<HTMLElement>('[data-aperture]')) {
      node.removeAttribute('data-aperture');
      node.style.removeProperty('--aperture');
    }
}
function paint() {
  if (!overlay || display.black) return;
  paintInterface(overlay);
  positionLens();
}
function invalidate() {
  if (refreshFrame || display.black || !overlay) return;
  refreshFrame = requestAnimationFrame(() => {
    refreshFrame = 0;
    paint();
  });
}
function hideTitles(container: Element) {
  const hide = (node: Element) => {
    const title = node.getAttribute('title');
    if (!title) return;
    node.setAttribute('data-wire-title', title);
    if (
      node.hasAttribute('data-wire-label') ||
      (!node.hasAttribute('aria-label') && !node.hasAttribute('aria-labelledby') && !node.textContent?.trim())
    ) {
      node.setAttribute('aria-label', title);
      node.setAttribute('data-wire-label', '');
    }
    node.removeAttribute('title');
  };
  hide(container);
  container.querySelectorAll('[title]').forEach(hide);
}
const changes = new MutationObserver((records) => {
  for (const record of records) {
    if (record.type === 'childList')
      for (const node of record.addedNodes) if (node instanceof Element) hideTitles(node);
    if (record.attributeName === 'title' && record.target instanceof Element) {
      hideTitles(record.target);
      continue;
    }
    // Pixel coordinates of moving units and per-frame status counters belong to the field.
    if (record.target instanceof Element && record.target.closest('#xpTrack, #fps, #ping')) continue;
    if (
      record.attributeName &&
      record.oldValue === (record.target as Element).getAttribute(record.attributeName)
    )
      continue;
    invalidate();
  }
});

function block(e: Event) {
  e.preventDefault();
  e.stopImmediatePropagation();
}
function keyboard(e: KeyboardEvent) {
  const down = e.type === 'keydown';
  if (e.code === 'F8') {
    block(e);
    if (!down || e.repeat) return;
    observe(false);
    display.black = !display.black;
    root.toggleAttribute('data-black', display.black);
    blackout(display.black);
    if (!display.black) {
      repaintField();
      paint();
    }
  } else if (display.black) block(e);
  else if (e.code === (heldCode ?? keys[key][0]) && (!down || (!e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing))) {
    block(e);
    if (!e.repeat && (down || !toggleLens)) observe(toggleLens ? !display.observing : down);
  } else if (e.target instanceof HTMLSelectElement && (e.altKey || [' ', 'Enter', 'F4'].includes(e.key)))
    block(e);
}
function guard(e: Event) {
  if (display.black) {
    block(e);
    return;
  }
  // Native option windows cannot be covered by the page. Cycle through short lists in place.
  if (e.target instanceof HTMLSelectElement && (e.type === 'pointerdown' || e.type === 'click')) {
    block(e);
    if (e.type === 'pointerdown' && !e.target.disabled && e.target.options.length) {
      e.target.focus();
      e.target.selectedIndex = (e.target.selectedIndex + 1) % e.target.options.length;
      e.target.dispatchEvent(new Event('change', { bubbles: true }));
      invalidate();
    }
  }
}

function enable(on: boolean) {
  if (!desktop || display.wire === on) return;
  display.wire = on;
  root.toggleAttribute('data-wire', on);
  if (!on) {
    observe(false);
    changes.disconnect();
    events?.abort();
    cancelAnimationFrame(refreshFrame);
    refreshFrame = 0;
    overlay?.remove();
    overlay = undefined;
    for (const node of document.querySelectorAll<HTMLElement>('[data-wire-title]')) {
      node.title = node.dataset.wireTitle!;
      node.removeAttribute('data-wire-title');
      if (node.hasAttribute('data-wire-label')) {
        node.removeAttribute('data-wire-label');
        node.removeAttribute('aria-label');
      }
    }
    repaintField();
    return;
  }
  overlay = document.createElement('canvas');
  overlay.id = 'wireUI';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);
  hideTitles(document.body);
  changes.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: [
      'title',
      'open',
      'hidden',
      'disabled',
      'aria-pressed',
      'aria-valuenow',
      'class',
      'data-players',
      'data-capacity',
      'data-lesson',
      'value',
      'max',
    ],
  });
  events = new AbortController();
  const options = { capture: true, signal: events.signal };
  window.addEventListener('keydown', keyboard, options);
  window.addEventListener('keyup', keyboard, options);
  for (const name of [
    'beforeinput',
    'pointerdown',
    'pointerup',
    'pointermove',
    'mousedown',
    'mouseup',
    'click',
    'dblclick',
    'contextmenu',
    'wheel',
    'submit',
    'paste',
    'cancel',
    'drop',
    'dragstart',
    'copy',
    'cut',
  ]) {
    window.addEventListener(name, guard, { ...options, passive: false });
  }
  for (const name of [
    'focusin',
    'focusout',
    'scroll',
    'resize',
    'transitionend',
    'pointerover',
    'pointerout',
    'input',
    'change',
    'toggle',
  ]) {
    window.addEventListener(name, invalidate, options);
  }
  window.addEventListener(
    'pointermove',
    (e) => {
      x = e.clientX;
      y = e.clientY;
      if (display.observing) positionLens();
    },
    options,
  );
  // Neither event bubbles. Capturing them would also dismiss the lens when
  // focus changes or the pointer leaves any descendant (including a replaced dialog).
  const boundary = { signal: events.signal };
  window.addEventListener('blur', () => observe(false), boundary);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) observe(false);
    },
    options,
  );
  document.addEventListener('pointerleave', () => observe(false), boundary);
  repaintField();
  paint();
}

export function installTheme(redraw: () => void, onBlack: (hidden: boolean) => void) {
  repaintField = redraw;
  blackout = onBlack;
  if (desktop) enable(pref('theme', 'standard') === 'wire');
}

export function themeSettings() {
  if (!desktop) return '';
  return `<div id="themeControls">
    <div class="settingRow">画面主题<button type="button" id="themeToggle"></button></div>
    <div class="settingRow">观察方式<button type="button" id="themeMode"></button></div>
    <label class="settingRow" for="themeRadius"><span>观察半径 <output>${radius}</output> px</span>
    <input type="range" min="60" max="200" step="5" value="${radius}" id="themeRadius"></label>
  </div>`;
}
export function bindTheme() {
  const controls = document.getElementById('themeControls');
  if (!controls) return;
  const toggle = controls.querySelector<HTMLButtonElement>('#themeToggle')!;
  const mode = controls.querySelector<HTMLButtonElement>('#themeMode')!;
  const slider = controls.querySelector<HTMLInputElement>('#themeRadius')!;
  const update = () => {
    toggle.textContent = display.wire ? '黑白线稿' : '普通';
    toggle.setAttribute('aria-pressed', String(display.wire));
    mode.textContent = toggleLens ? '持续观察' : '按住观察';
    mode.setAttribute('aria-pressed', String(toggleLens));
  };
  mode.onclick = () => {
    observe(false);
    toggleLens = !toggleLens;
    save('lensToggle', toggleLens ? '1' : '0');
    update();
  };
  toggle.onclick = (e) => {
    if (e.detail) {
      x = e.clientX;
      y = e.clientY;
    }
    enable(!display.wire);
    save('theme', display.wire ? 'wire' : 'standard');
    update();
  };
  slider.oninput = () => {
    radius = slider.valueAsNumber;
    controls.querySelector('output')!.textContent = String(radius);
    save('lensSize', radius);
    positionLens();
  };
  update();
}

export const themeBinding = desktop ? `<div class="settingRow">线稿 · 观察键<button type="button" id="themeKey"></button></div>` : '';
export function bindThemeKey() {
  const change = document.querySelector<HTMLButtonElement>('#themeKey');
  if (!change) return;
  change.textContent = keys[key][1];
  change.onclick = () => {
    key = (key + 1) % keys.length;
    save('lensKey', keys[key][0]);
    change.textContent = keys[key][1];
  };
}
