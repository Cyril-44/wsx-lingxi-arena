'use strict';
// 预渲染静态街道。掩体、角色、技能与 HUD 每帧单独绘制。
const LIME = '#dbff46',
  INK = '#0c0f20',
  WHITE = '#f3f6ff';
const TAU = Math.PI * 2;
function rect(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function path(c, points, color, stroke, width = 1) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  if (color) {
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}
function circle(c, x, y, r, color, stroke, w = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (color) {
    c.fillStyle = color;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = w;
    c.stroke();
  }
}
function label(c, str, x, y, size, color = WHITE, align = 'center', outline = 0) {
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.font = 'bold ' + size + 'px Arial,"Microsoft YaHei",sans-serif';
  if (outline) {
    c.lineWidth = outline;
    c.strokeStyle = INK;
    c.strokeText(str, x, y);
  }
  c.fillStyle = color;
  c.fillText(str, x, y);
}
function panel(c, x, y, w, h, fill = '#0b0e20ed', edge = '#535979') {
  path(c, [x, y, x + w - 9, y, x + w, y + 9, x + w, y + h, x + 8, y + h, x, y + h - 8], fill, edge);
}
function glow(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  rect(c, x - r, y - r, r * 2, r * 2, g);
}
function city() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = WORLD;
  const c = tile.getContext('2d');
  rect(c, 0, 0, WORLD, WORLD, '#282e4a');
  for (let i = 0; i <= 5; i++)
    for (let j = 0; j < 5; j++) {
      c.save();
      c.translate(i * 432, j * 432);
      // 车道、斑马线、路面排水槽
      for (let k = 0; k < 4; k++) {
        c.rotate(Math.PI / 2);
        for (let a = 0; a < 3; a++) rect(c, 112 + a * 40, -2, 24, 4, '#8385a366');
        for (let a = 0; a < 7; a++) rect(c, 68, -49 + a * 15, 23, 8, '#9299b577');
        rect(c, 105, -59, 99, 3, '#b8bbd34d');
        rect(c, 118, -66, 36, 5, INK);
        for (let a = 0; a < 7; a++) rect(c, 120 + a * 5, -66, 2, 5, '#505678');
        path(c, [181, -25, 193, -32, 181, -39, 181, -35, 167, -35, 167, -29, 181, -29], '#868eac66');
      }
      c.restore();
    }
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      c.save();
      c.translate(i * 432 + 216, j * 432 + 216);
      panel(c, -148, -143, 296, 297, '#141a32', '#191d35');
      panel(c, -148, -148, 296, 295, '#515977', '#8f9ab4');
      for (let x = -4; x < 4; x++)
        for (let y = -4; y < 4; y++) rect(c, x * 36, y * 36, 35, 35, (x + y) % 2 ? '#424a6a' : '#404866');
      if (i === 2 && j === 2) {
        for (let r of [138, 128, 86, 70]) circle(c, 0, 0, r, null, '#858bb1', 3);
        for (let a = 0; a < 12; a++) {
          c.rotate(TAU / 12);
          rect(c, -4, 95, 8, 26, '#9983dc');
        }
        path(c, [-54, 17, 5, -63, -2, -18, 50, -18, -14, 64, -1, 17], '#7683ab');
      } else {
        for (let n = 0; n < 4; n++) {
          c.rotate(Math.PI / 2);
          rect(c, -84, -148, 168, 4, '#98a5be');
          for (let k = 0; k < 6; k++) rect(c, 80 + k * 10, -148, 6, 5, '#ffd86a');
        }
        // 花坛
        const px = (i + j) % 2 ? 44 : -118,
          py = 123;
        rect(c, px - 3, py - 13, 79, 25, '#212941');
        rect(c, px, py - 16, 73, 23, '#8891b1');
        for (let k = 0; k < 6; k++) {
          circle(c, px + 6 + k * 12, py - 8, 12, '#184455');
          circle(c, px + 6 + k * 12, py - 13, 10, k % 2 ? '#258475' : '#2d756f');
          circle(c, px + 3 + k * 12, py - 17, 5, '#50aa85');
        }
        label(c, '0' + (((i * 5 + j) % 9) + 1), -95, 102, 26, '#b8bfda55');
      }
      c.restore();
    }
  for (let i = 0; i < 20000; i++)
    rect(
      c,
      Math.random() * WORLD,
      Math.random() * WORLD,
      Math.random() * 5,
      1,
      Math.random() < 0.5 ? '#ffffff0b' : '#070b2025',
    );
  c.strokeStyle = '#9ba2bb';
  c.lineWidth = 11;
  c.strokeRect(0, 0, WORLD, WORLD);
  return tile;
}
function block(c, b) {
  const w = b.w,
    h = b.h;
  c.save();
  c.translate(b.x - w / 2, b.y - h / 2);
  if (!b.hp) {
    for (let i = 0; i < 14; i++)
      rect(
        c,
        (((i * 83) % 107) / 120) * w,
        (((i * 47) % 97) / 115) * h,
        5 + (i % 11),
        5 + (i % 6),
        i % 2 ? '#2a304a' : '#343953',
      );
    c.restore();
    return;
  }
  rect(c, 5, 7, w + 1, h + 3, '#090d245e');
  rect(c, -2, -2, w + 4, h + 4, '#10172d');
  if (b.type === 'ice') {
    rect(c, 0, -6, w, h, '#9aeafe');
    rect(c, 3, -2, w - 6, h - 9, '#4fbedf');
    path(c, [1, h - 7, w * 0.62, 0, w - 3, 0, w * 0.42, h - 7], '#ddfaff');
  } else if (b.type === 'building') {
    const tint = ['#74f6fa', '#e795fa', '#a8b2ff', '#ffd567', '#8cffe6'][b.style];
    rect(c, 0, 0, w, h, '#272f50');
    for (let i = 7; i < w - 15; i += 17) {
      rect(c, i, h - 22, 12, 18, '#131c37');
      rect(c, i + 1, h - 20, 10, 4, tint + 'aa');
      rect(c, i + 1, h - 14, 10, 6, tint + '55');
    }
    rect(c, -2, -14, w + 4, h - 11, '#222a45');
    rect(c, 0, -13, w, h - 17, '#7883a5');
    rect(c, 5, -8, w - 10, h - 27, '#3f4769');
    rect(c, 8, -5, w - 16, h - 32, '#586184');
    rect(c, 9, 1, w - 18, 2, '#6d7592');
    rect(c, 0, h - 29, w, 3, tint);
    for (let i = 0; i < 2; i++) {
      const x = 15 + i * 43;
      rect(c, x, 10, 36, 36, '#282f4a');
      rect(c, x, 7, 36, 34, '#929dbe');
      circle(c, x + 18, 24, 14, '#353d5b');
      for (let a = 0; a < 6; a++) {
        let p = polar((a * Math.PI) / 3, 9);
        circle(c, x + 18 + p.x, 24 + p.y, 4, '#687491');
      }
    }
    rect(c, w - 28, -7, 12, h - 29, '#333951');
    rect(c, w - 25, -7, 4, h - 30, tint + '88');
    if (h > 100) {
      rect(c, 18, 68, 74, 52, '#262e4a');
      rect(c, 18, 64, 74, 49, '#40496c');
      for (let i = 0; i < 5; i++) rect(c, 22, 68 + i * 9, 66, 4, '#8894b9');
    }
  } else if (b.type === 'car') {
    c.translate(w / 2, h / 2);
    if (w > h) c.rotate(Math.PI / 2);
    const color = ['#ad89ff', '#e1617c', '#65c4ec', '#fdcc53', '#77afee'][b.style];
    rect(c, -23, -50, 46, 96, color);
    rect(c, -20, -31, 40, 65, '#172342');
    path(c, [-17, -29, 18, -29, 8, -17, -17, -8], '#6d91b6');
    rect(c, -18, -13, 36, 36, color);
    rect(c, -15, -11, 30, 3, '#ffffff77');
    for (let x of [-21, 9]) {
      rect(c, x, -49, 12, 5, WHITE);
      rect(c, x, 40, 12, 5, '#ff4145');
    }
  } else {
    rect(c, 0, 0, w, h, '#804835');
    rect(c, 0, -5, w, h - 3, '#ffc464');
    rect(c, 4, 0, w - 8, h - 12, '#ac653d');
    for (let i = 1; i < 4; i++) rect(c, i * 11, 0, 2, h - 10, '#884a37');
    path(c, [3, 1, w - 4, h - 10], null, '#f19b4f', 6);
    path(c, [3, h - 10, w - 4, 1], null, '#ffd57b', 6);
    rect(c, w / 2 - 7, h / 2 - 10, 14, 14, '#4a3551');
    rect(c, w / 2 - 3, h / 2 - 6, 6, 6, '#fcba59');
  }
  if (b.type === 'car') {
    c.restore();
    c.save();
    c.translate(b.x - w / 2, b.y - h / 2);
  }
  if (b.flash) rect(c, 0, 0, w, h, '#ffffff70');
  if (b.hp < b.max) {
    rect(c, w / 2 - 18, h - 6, 36, 4, INK);
    rect(c, w / 2 - 18, h - 6, (36 * b.hp) / b.max, 3, '#ffb565');
    if (b.hp < b.max * 0.55) path(c, [w * 0.54, 0, w * 0.49, 12, w * 0.6, 21, w * 0.45, 28], null, INK, 3);
  }
  c.restore();
}
function actor(c, f, t) {
  const color = f.color,
    fr = f.id ? color : LIME;
  c.save();
  c.translate(f.x, f.y);
  c.save();
  c.scale(1, 0.45);
  circle(c, 0, 10, 29, '#070d2688');
  c.restore();
  if (!f.id || f.awake) {
    glow(c, 0, 0, 47, (f.awake ? LIME : color) + '77');
    circle(c, 0, 0, 26 + Math.cos(t * 6) * 2, null, fr, 2);
  }
  if (f.regenTime) circle(c, 0, 0, 32, null, '#6fff84', 2);
  if (f.absorb || f.block || f.ghost || f.counter) {
    const hue = f.absorb ? '#ff91fa' : f.block ? '#ffb36e' : WHITE;
    circle(c, 0, 0, f.absorb ? 99 : 31, hue + '25', hue, 2);
  }
  if (f.ghost) c.globalAlpha = 0.66;
  if (f.invis) c.globalAlpha = 0.5;
  const moving = Math.hypot(f.vx, f.vy) > 1,
    wave = Math.sin(t * 16 + f.id) * (moving ? 5 : 0);
  // 衣摆、围巾和手臂随行进方向旋转
  c.save();
  c.rotate(f.angle);
  path(c, [-10, -6, -32, -8 + wave, -44, 1 + wave, -30, 2 + wave, -37, 8 + wave, -10, 6], color, INK, 2);
  for (let j of [-1, 1]) {
    circle(c, wave * j - 5, j * 10, 7, INK);
    circle(c, wave * j - 6, j * 10, 4, '#535777');
    circle(c, 11, j * 12, 8, INK);
    circle(c, 12, j * 12, 5, color);
  }
  path(c, [4, -6, 31, -4, 31, 4, 4, 6], INK, INK, 2);
  rect(c, 18, -3, 12, 6, color);
  rect(c, 26, -2, 5, 4, WHITE);
  if (f.attack > 0.23) circle(c, 34, 0, 6, '#ffe3ab');
  c.restore();
  c.translate(0, -7 + Math.abs(wave * 0.43));
  if (f.profile) {
    circle(c, 0, 0, 22, INK, fr, 2.5);
    c.save();
    circle(c, 0, 0, 20);
    c.clip();
    paintPortrait(c, f.profile, -20, -20, 40, 40, true);
    c.restore();
    if (f.fury) circle(c, 0, 0, 30 + Math.sin(t * 10) * 3, null, color, 3);
  } else {
    circle(c, 0, 0, 18, INK);
    circle(c, 0, -1, 15, color);
    if (Math.cos(f.angle) < 0) c.scale(-1, 1);
    path(
      c,
      [
        -13, 3, -18, -6, -14, -6, -20, -14, -10, -13, -14, -20, -1, -17, 6, -23, 9, -16, 20, -17, 14, -10, 17,
        -2, 8, -5, 4, 1, 0, -3, -8, 5,
      ],
      f.id ? color : '#edeeff',
      INK,
      2,
    );
    path(c, [-10, -6, -11, -12, -3, -10, 2, -15, 2, -8], '#ffffff88');
    path(c, [-8, 3, 0, -2, 15, 0, 13, 9, 5, 13, -6, 9], INK);
    path(c, [-3, 2, 4, 4, 3, 7, -2, 6], fr);
    path(c, [9, 4, 14, 2, 12, 6, 9, 7], fr);
  }
  if (f.flash) circle(c, 0, 0, 18, '#ffffffa8');
  c.restore();
  if (
    f.root ||
    f.stun ||
    f.over ||
    f.awake ||
    f.slow ||
    f.absorb ||
    f.block ||
    f.counter ||
    f.invis ||
    f.scan
  ) {
    label(
      c,
      f.root
        ? '禁锢'
        : f.stun
          ? '麻痹'
          : f.over
            ? '过载'
            : f.awake
              ? '觉醒'
              : f.slow
                ? '减速'
                : f.absorb
                  ? '吸收'
                  : f.invis
                    ? '隐身'
                    : f.scan
                      ? '洞察'
                      : f.counter
                        ? '反射'
                        : '格挡',
      f.x,
      f.y + 33,
      12,
      f.over ? '#ff8584' : WHITE,
      'center',
      3,
    );
  }
  const y = f.y - 39;
  const tag = !f.id ? '▼ ' + f.name : f.name;
  label(c, tag, f.x, y - 12, 13, fr, 'center', 3);
  rect(c, f.x - 27, y - 2, 54, 7, INK);
  rect(c, f.x - 26, y - 1, (52 * f.hp) / f.max, 5, f.id ? '#ff6778' : LIME);
}
function area(c, z, t) {
  const color = z.color;
  c.save();
  c.translate(z.x, z.y);
  c.globalAlpha = clamp(z.life * 3, 0, 1);
  circle(c, 0, 0, z.r, color + '35', color, 2);
  if (z.type === 'web') {
    c.rotate(t * 0.24);
    for (let j = 0; j < 10; j++) {
      const a = (j * TAU) / 10;
      const v = polar(a, z.r);
      path(c, [0, 0, v.x, v.y], null, color, 1.5);
      for (let r = 1; r <= 4; r++) {
        const p = polar(a, (r * z.r) / 4),
          q = polar(a + TAU / 10, (r * z.r) / 4);
        path(c, [p.x, p.y, q.x, q.y], null, color, 1.5);
      }
    }
  } else if (z.type === 'turret') {
    circle(c, 0, 0, 16, INK, color, 4);
    circle(c, 0, 0, 6, color);
  } else if (z.type === 'wind') {
    for (let i = 0; i < 5; i++) {
      c.rotate(t * 2 + i);
      c.beginPath();
      c.arc(0, 0, 25 + i * 29, 0, 3.9);
      c.lineWidth = 6;
      c.strokeStyle = i % 2 ? color : WHITE;
      c.stroke();
    }
  } else if (z.type === 'gravity' || z.type === 'void') {
    glow(c, 0, 0, z.r, color + 'ee');
    circle(c, 0, 0, 25 + 3 * Math.sin(t * 12), INK, WHITE, 2);
    c.rotate(-t * 3);
    c.scale(1, 0.35);
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(0, 0, 60 + i * 41, i * 2, i * 2 + 3);
      c.strokeStyle = i === 0 ? WHITE : color;
      c.lineWidth = 5;
      c.stroke();
    }
  } else if (z.type === 'fire' || z.type === 'thorn') {
    for (let i = 0; i < Math.floor(z.r / 4); i++) {
      const p = polar(i * 2.4, z.r * Math.sqrt(i / (z.r / 4)) * 0.92),
        h = 15 + 9 * Math.sin(t * 9 + i);
      if (z.type === 'fire') {
        path(c, [p.x - 8, p.y, p.x + 4, p.y - h, p.x + 10, p.y - 6, p.x, p.y + 5], '#ff652ddd');
        path(c, [p.x - 5, p.y, p.x + 2, p.y - h / 2, p.x + 4, p.y + 1], '#fff073');
      } else
        path(
          c,
          [p.x - 6, p.y, p.x - 4, p.y - 13, p.x + 6, p.y - h - 8, p.x + 3, p.y - 12, p.x + 7, p.y],
          color,
          '#113f39',
          2,
        );
    }
  } else {
    for (let i = 0; i < 3; i++) circle(c, 0, 0, (z.r * ((i + t * 2) % 3)) / 3, null, color + 'aa', 2);
  }
  c.restore();
}
function effect(c, e) {
  const p = 1 - e.life / e.d;
  c.save();
  c.globalAlpha = 1 - p * p;
  if (e.type === 'ring') circle(c, e.x, e.y, e.r * Math.sqrt(p), null, e.color, 1 + 5 * (1 - p));
  if (e.type === 'text') label(c, e.msg, e.x + e.dx, e.y - 48 - p * 52, 16, e.color, 'center', 4);
  if (e.type === 'burst')
    for (let i = 0; i < 12; i++) {
      const q = offset(e, i * 2.4, e.r * (0.5 + (i % 3) * 0.2) * Math.sqrt(p));
      rect(c, q.x, q.y, 7 - 4 * p, 7 - 4 * p, i % 2 ? WHITE : e.color);
    }
  if (e.to) {
    const points = [e.x, e.y];
    if (e.type === 'lightning') {
      for (let j = 1; j < 9; j++)
        points.push(
          e.x + ((e.to.x - e.x) * j) / 9 + Math.sin(j * 15) * 13,
          e.y + ((e.to.y - e.y) * j) / 9 + Math.cos(j * 15) * 13,
        );
    }
    points.push(e.to.x, e.to.y);
    path(c, points, null, e.color, e.r * (1 - p) + 2);
    path(c, points, null, WHITE, 2);
  }
  c.restore();
}
function timeText(n) {
  return [Math.floor(n / 60), Math.floor(n % 60)].map((k) => String(k).padStart(2, '0')).join(':');
}
let ground;
class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d', { alpha: false });
    ground ??= city();
    this.touch = matchMedia('(pointer:coarse)').matches;
  }
  camera(b) {
    const w = (this.w = innerWidth),
      h = (this.h = innerHeight),
      dpr = Math.min(2, devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.dpr = dpr;
    this.s = clamp(Math.max(w / 1340, h / 940), 0.64, 2.5);
    this.x = clamp(b.me.x, w / 2 / this.s, WORLD - w / 2 / this.s);
    this.y = clamp(b.me.y, h / 2 / this.s, WORLD - h / 2 / this.s);
  }
  position(mx, my) {
    return { x: this.x + (mx - this.w / 2) / this.s, y: this.y + (my - this.h / 2) / this.s };
  }
  draw(b, aim, countdown) {
    this.camera(b);
    const { c, w, h, s, dpr, x, y } = this,
      t = b.time;
    const shake = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : b.shake;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineJoin = 'round';
    rect(c, 0, 0, w, h, INK);
    c.save();
    c.translate(w / 2 + shake * (Math.random() - 0.5), h / 2 + shake * (Math.random() - 0.5));
    c.scale(s, s);
    c.translate(-x, -y);
    c.drawImage(ground, 0, 0);
    for (const b1 of b.blocks)
      if (Math.abs(b1.x - x) < w / s / 2 + 120 && Math.abs(b1.y - y) < h / s / 2 + 140) block(c, b1);
    c.beginPath();
    c.rect(0, 0, WORLD, WORLD);
    c.arc(HALF, HALF, b.radius, 0, TAU);
    c.fillStyle = '#c6195a4d';
    c.fill('evenodd');
    circle(c, HALF, HALF, b.radius, null, '#ff7194', 5);
    for (let p of b.items) {
      const col = p.kind === 'hp' ? '#5cffad' : '#70ddff',
        py = p.y + Math.sin(t * 3 + p.x) * 3;
      glow(c, p.x, py, 33, col + '8a');
      circle(c, p.x, py, 14, INK, col, 2);
      if (p.kind === 'hp') {
        rect(c, p.x - 8, py - 3, 16, 6, col);
        rect(c, p.x - 3, py - 8, 6, 16, col);
      } else
        path(
          c,
          [
            p.x + 4,
            py - 11,
            p.x - 7,
            py + 2,
            p.x,
            py + 2,
            p.x - 3,
            py + 11,
            p.x + 7,
            py - 3,
            p.x + 1,
            py - 3,
          ],
          col,
        );
    }
    for (let z of b.fields) area(c, z, t);
    for (let f of b.fighters) if (!f.dead && (!f.id || b.visible(f, b.me))) actor(c, f, t);
    for (let q of b.shots) {
      const tail = offset(q, Math.atan2(q.vy, q.vx), -20);
      path(c, [q.x, q.y, tail.x, tail.y], null, q.color + 'bb', q.r * 1.4);
      glow(c, q.x, q.y, q.r * 3.1, q.color);
      circle(c, q.x, q.y, q.r, WHITE, q.color, 2);
    }
    for (let e of b.fx) effect(c, e);
    if (aim && !this.touch) {
      const dst = offset(b.me, angle(b.me, aim), Math.min(distance(aim, b.me), 435));
      c.setLineDash([4, 8]);
      path(c, [b.me.x, b.me.y, dst.x, dst.y], null, '#ffffff5e', 2);
      c.setLineDash([]);
      circle(c, dst.x, dst.y, 10, null, '#ffffffad', 2);
    }
    c.restore();
    if (b.me.flash || distance(b.me, CENTER) > b.radius) {
      const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
      g.addColorStop(0, '#ff1e4600');
      g.addColorStop(0.62, '#ff1e4600');
      g.addColorStop(1, '#ff315b77');
      rect(c, 0, 0, w, h, g);
    }
    this.hud(b);
    if (countdown > 0) {
      label(c, Math.ceil(countdown), w / 2, h / 2 - 99, 60, LIME, 'center', 7);
      if (w > 660)
        label(
          c,
          '生存到最后  ·  WASD 移动   鼠标左键攻击   Q E R 技能',
          w / 2,
          h / 2 + 90,
          17,
          WHITE,
          'center',
          5,
        );
    }
  }
  hud(b) {
    const { c, w, h, touch } = this,
      m = b.me,
      p = POWERS[m.p],
      small = w < 690,
      short = h < 510;
    const ratio = small ? 0.65 : short ? 0.76 : 1;
    c.save();
    c.scale(ratio, ratio);
    let width = w / ratio,
      height = h / ratio;
    panel(c, 16, 16, 232, 91);
    label(
      c,
      (m.profile?.ability || p.title) + '  Lv.' + (m.level + 1),
      30,
      36,
      m.profile?.ability.length > 5 ? 12 : 16,
      m.color,
      'left',
    );
    label(c, '击败 ' + m.kills, 232, 36, 14, WHITE, 'right');
    const bar = (y, v, col, txt) => {
      rect(c, 30, y, 202, 17, '#343952');
      rect(c, 30, y, 202 * clamp(v, 0, 1), 17, col);
      label(c, txt, 131, y + 9, 12, WHITE, 'center', 3);
    };
    bar(51, m.hp / m.max, '#58d89e', 'HP  ' + Math.ceil(m.hp) + ' / ' + m.max);
    bar(
      75,
      m.energy / 100,
      m.over ? '#f36175' : '#5da4fd',
      m.over ? '过载 ' + m.over.toFixed(1) + 's' : '体力  ' + Math.ceil(m.energy),
    );
    if (b.special && b.time - b.special.time < 1.15) {
      const { profile, title } = b.special;
      const age = b.time - b.special.time;
      c.save();
      c.globalAlpha = clamp((1.15 - age) * 4, 0, 1);
      c.translate(16, small ? 165 : 123);
      panel(c, 0, 0, 207, 58, '#10121ff5', profile.color);
      paintPortrait(c, profile, 3, 3, 52, 52, true);
      label(c, profile.alias || profile.role, 65, 16, 12, profile.color, 'left');
      label(c, title, 65, 38, title.length > 6 ? 15 : 19, WHITE, 'left');
      c.restore();
    }
    const live = b.fighters.filter((f) => !f.dead);
    const mid = small ? 332 : width / 2;
    panel(c, mid - 78, 16, 156, 55);
    label(c, '存活 ' + live.length + '/8    ' + timeText(b.time), mid, 33, 16, WHITE);
    label(
      c,
      LEVELS[b.level].name + '  ·  ' + (b.time < 20 ? Math.ceil(20 - b.time) + ' 秒后缩圈' : '安全区收缩中'),
      mid,
      55,
      12,
      LIME,
    );
    const danger = distance(m, CENTER) > b.radius;
    if (danger) {
      const d = angle(m, CENTER);
      c.save();
      c.translate(
        ((m.x - this.x) * this.s) / ratio + width / 2,
        ((m.y - this.y) * this.s) / ratio + height / 2,
      );
      c.rotate(d);
      path(c, [76, 0, 54, -12, 59, 0, 54, 12], LIME, INK, 2);
      c.restore();
    }
    if (danger || b.noticeTime > 0)
      label(
        c,
        danger ? '离开风暴！跟随箭头' : b.notice,
        width / 2,
        small ? 139 : 96,
        17,
        danger ? '#ff9fbb' : LIME,
        'center',
        5,
      );
    this.radar(b, width, small || short);
    if (!small && !short)
      b.news.forEach((n, i) => label(c, n.label, width - 20, 227 + i * 23, 14, n.color, 'right', 4));
    const row = height - (touch && !short ? 198 : 83);
    const skillWidth = small ? 106 : 118;
    const kit = [
      ...p.skills.map((s, i) => ['QER'[i], s[0], m.cd[i], s[2], p.color]),
      ['空格', '闪避', m.dash, 12, WHITE],
      ['T', m.awake ? '觉醒中' : '觉醒', m.awake, 0, LIME],
    ];
    if (touch) {
      const btns = $('#pad').children;
      for (let i = 0; i < 5; i++) {
        const j = [0, 1, 2, 4, 3][i],
          v = kit[j];
        const desc = v[2] ? v[2].toFixed(1) : j === 4 && m.charge < 100 ? Math.floor(m.charge) + '%' : v[1];
        if (btns[i].textContent !== desc) btns[i].textContent = desc;
        btns[i].style.color = v[2] ? '#c1c1cf' : v[4];
      }
    } else {
      kit.forEach(([key, name, cd, cost, col], i) => {
        const x = width / 2 + skillWidth * (i - 2.5);
        const locked = cd > 0 || (i === 4 && m.charge < 100) || (i !== 4 && (m.over || m.energy < cost));
        panel(c, x, row, skillWidth - 8, 62, '#0b0e20ee', locked ? '#606681' : col);
        label(c, key, x + 18, row + 20, i === 3 ? 12 : 16, col);
        label(c, name, x + skillWidth * 0.59, row + 20, 14, locked ? '#a1a7bb' : WHITE);
        let line =
          cd > 0
            ? cd.toFixed(1) + ' 秒'
            : i === 4
              ? m.charge >= 100
                ? '就绪'
                : Math.floor(m.charge) + '%'
              : cost + ' 体力';
        label(c, line, x + skillWidth / 2 - 4, row + 43, 13, locked ? '#bdc1d8' : col);
        rect(
          c,
          x + 7,
          row + 57,
          (skillWidth - 21) *
            (i === 4 ? m.charge / 100 : 1 - clamp(cd / (i === 3 ? 2.1 : p.skills[i][3]), 0, 1)),
          3,
          col,
        );
      });
      if (!small && !short)
        label(c, 'Shift 冲刺    Esc 暂停', width - 20, height - 31, 13, '#e1e6f9', 'right', 3);
    }
    if (m.stock) label(c, '储能 ×' + m.stock, 105, 128, 14, '#ff96df', 'center', 4);
    if (m.p === 7) {
      const v = closest(
        m.aim,
        b.targets(m).filter((f) => distance(m, f) <= 600),
      );
      if (v)
        label(
          c,
          '复制目标 · ' + (v.profile?.ability || POWERS[v.p].name),
          115,
          147,
          15,
          v.color,
          'center',
          4,
        );
    }
    c.restore();
  }
  radar(b, w, tiny) {
    const c = this.c,
      n = tiny ? 102 : 135,
      x = w - n - 18,
      y = tiny ? 85 : 69;
    c.save();
    c.translate(x, y);
    panel(c, 0, 0, n, n, '#0b0e20df', '#9197bb');
    c.clip();
    for (let o of b.blocks)
      if (o.hp)
        rect(
          c,
          ((o.x - o.w / 2) * n) / WORLD,
          ((o.y - o.h / 2) * n) / WORLD,
          (o.w * n) / WORLD,
          (o.h * n) / WORLD,
          '#525a7b',
        );
    circle(c, n / 2, n / 2, (b.radius * n) / WORLD, null, '#ff859e', 2);
    for (let f of b.fighters)
      if (!f.dead && (!f.id || b.visible(f, b.me)))
        circle(c, (f.x * n) / WORLD, (f.y * n) / WORLD, f.id ? 3 : 5, f.id ? '#ff777d' : LIME, INK, 1);
    c.restore();
  }
}
