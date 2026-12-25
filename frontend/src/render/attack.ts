import type { Battle, Entity } from '../../../shared/battle';
import { basicReach, melee, muzzle, punchHalfAngle, trace } from '../../../shared/ballistics';
import type { Sight } from '../attack';
import { basic, circle, path, WHITE } from './brush';

type Brush = CanvasRenderingContext2D;

export function drawSight(c: Brush, b: Battle, sight: Sight, scale: number) {
  const f = b.me;
  if (f.dead || b.pauseRound || sight.opacity <= 0) return;
  const reach = basicReach(f.p);
  const px = 1 / scale;
  c.save();
  c.translate(f.x, f.y);
  c.globalAlpha = sight.opacity;
  if (sight.ring) {
    c.save();
    c.globalAlpha *= .36;
    circle(c, 0, 0, reach, null, WHITE, 1.4 * px);
    c.restore();
  }
  const a = sight.angle;
  if (a != null) {
    c.beginPath();
    if (melee(f.p)) {
      c.moveTo(0, 0);
      for (let i = 0; i <= 40; i++) {
        const t = a + punchHalfAngle * (i / 20 - 1);
        const x = Math.cos(t), y = Math.sin(t);
        const d = trace(b.blocks, f, x, y, reach, 0).distance;
        c.lineTo(x * d, y * d);
      }
      c.closePath();
      if (!basic(c)) {
        c.fillStyle = '#ffffff17';
        c.fill();
      }
    } else {
      const end = trace(b.blocks, f, Math.cos(a), Math.sin(a), reach).distance;
      c.rotate(a);
      c.moveTo(Math.min(muzzle, end), 0);
      c.lineTo(end, 0);
      c.moveTo(end, -7 * px);
      c.lineTo(end, 7 * px);
    }
    // Retain both tones even on a monochrome floor or inside the detail lens.
    c.lineCap = 'butt';
    const width = (sight.manual ? 3.6 : 2.7) * px;
    c.lineWidth = width + 2.6 * px;
    c.strokeStyle = 'rgba(0,0,0,.74)';
    c.stroke();
    c.lineWidth = width;
    c.globalAlpha *= (sight.manual ? .94 : .88) + sight.flash * .12;
    c.strokeStyle = '#fff';
    c.stroke();
  }
  c.restore();
}

// Only explicit simulation effects can end a shot. Missing snapshots convey no impact.
export function drawTerminal(c: Brush, e: Entity, progress: number) {
  const p = Math.min(1, Math.max(0, progress));
  const hit = e.type === 'impact', wall = e.type === 'wall';
  if (!hit && !wall) {
    circle(c, e.x, e.y, e.r * (1-p), WHITE, e.color, 1);
    if (basic(c)) return;
  }
  const count = hit ? 4 : 3;
  for (let i = 0; i < count; i++) {
    const a = wall ? e.dx + (i-1)*.67 : hit ? Math.PI * (.25 + i/2) : i*2.1;
    const x = Math.cos(a), y = Math.sin(a);
    const r = hit ? 6 + p*10 : 3 + Math.sqrt(p)*(i === 1 ? 16 : 10);
    if (!hit && !wall) circle(c, e.x + x*r, e.y + y*r, 1.6*(1-p), WHITE);
    else {
      const outer = r + (hit ? 10 : 8)*(1-p);
      path(c, [e.x+x*r, e.y+y*r, e.x+x*outer, e.y+y*outer], null, hit ? WHITE : '#ffd37c', hit ? 3 : 2);
    }
  }
}
