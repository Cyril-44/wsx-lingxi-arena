import type { Entity, Fighter } from '../../../shared/battle';
import { punchHalfAngle } from '../../../shared/ballistics';
import { pack } from '../../../shared/beasts';
import { windupSeconds } from '../../../shared/tactics';
import { basic, circle, glow, INK, label, path, rect, WHITE } from './brush';
import { POWERS } from '../../../shared/powers';

type Brush = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const unit = (t: number) => Math.max(0, Math.min(1, t));
const out = (t: number) => 1 - (1 - unit(t)) ** 3;
const gold = '#ffdc82';

// 每个图层都在局部坐标系中绘制。施法使用同一帧的时间，粒子只用固定相位。
function radial(c: Brush, n: number, phase: number, paint: (i: number) => void) {
  c.save();
  c.rotate(phase);
  for (let i = 0; i < n; i++) {
    c.save();
    paint(i);
    c.restore();
    c.rotate(tau / n);
  }
  c.restore();
}
function blade(c: Brush, r: number, size: number, angle: number, sweep: number, color: string) {
  c.save();
  c.rotate(angle);
  c.beginPath();
  c.arc(0, 0, r, 0, sweep);
  c.quadraticCurveTo(Math.cos(sweep / 2) * (r - size) * 1.12, Math.sin(sweep / 2) * (r - size) * 1.12, r - size, 0);
  c.fillStyle = color;
  c.fill();
  c.restore();
}
function crystal(c: Brush, x: number, y: number, h: number, w: number, color: string) {
  path(c, [x-w,y,x-w*0.63,y-h*0.58,x,y-h,x+w,y-h*0.42,x+w*0.8,y,x,y+w*0.4], color, WHITE, 1);
  path(c, [x-w,y,x,y-h,x+1,y+w*0.4], '#ffffff85');
  path(c, [x+1,y,x+w,y-h*0.42,x+w*0.8,y], '#111c4659');
}
function bolt(c: Brush, ax: number, ay: number, bx: number, by: number, phase: number, hue: string, thick = 1) {
  const pts = [ax, ay], x = bx - ax, y = by - ay;
  for (let k = 1; k < 9; k++) {
    const d = Math.sin(k * 12.3 + phase) * Math.cos(k * 2.7) * 0.115;
    pts.push(ax + x*k/9 - y*d, ay + y*k/9 + x*d);
  }
  pts.push(bx, by);
  path(c, pts, null, hue + '5a', 12 * thick);
  path(c, pts, null, hue, 5 * thick);
  path(c, pts, null, WHITE, 1.9 * thick);
}
function orbit(c: Brush, r: number, t: number, hue: string, reverse = false) {
  const phase = t * (reverse ? -4 : 4);
  radial(c, 3, phase, i => {
    blade(c, r, 8, 0, 1.37, i ? hue : WHITE);
    circle(c, r-3, 0, 3, WHITE);
  });
}
function fissures(c: Brush, r: number, p: number, hue: string, count = 10) {
  const extent = out(p * 2.8);
  radial(c, count, 0.19, i => {
    const d = r * extent * (0.68 + i % 4 * 0.1);
    const s = i % 2 ? -1 : 1;
    const pts = [7,0,0.32*d,s*6,0.48*d,-s*9,d*0.62,s*4,d,0];
    path(c, pts, null, INK, 8 * (1-p));
    path(c, pts, null, hue, 3 * (1-p));
    const y = Math.sin(p * Math.PI) * (i % 3 + 1) * 8;
    c.translate(d * 0.74, -y);
    c.rotate(i + p * 6);
    path(c, [-7,0,-3,-8,6,-4,9,3,-4,5], '#474458', hue, 1);
  });
  circle(c, 0, 0, r * extent, null, hue, 1 + 6*(1-p)**3);
}
function plates(c: Brush, r: number, p: number, hue: string, count: number) {
  radial(c, count, p * 0.58, i => {
    const d = r * (0.3 + 0.7 * out(p*3));
    const w = d * Math.sin(Math.PI / count) * 0.9;
    path(c, [d-13,-w,d-3,-w,d+4,0,d-3,w,d-13,w,d-6,0], hue+'70', hue, 2);
    path(c, [d-3,-w,d+4,0,d-3,w], null, i % 2 ? WHITE : hue, 2);
  });
}
function bloom(c: Brush, r: number, p: number, hue: string, n: number) {
  radial(c, n, -0.4*p, i => {
    const t = out(p * 2.2), d = r * t * (i % 2 ? 0.75 : 0.98);
    c.beginPath();
    c.moveTo(10,0);
    c.bezierCurveTo(d*0.36,-d*0.4,d*0.8,-d*0.1,d,0);
    c.quadraticCurveTo(d*0.54,d*0.27,10,0);
    c.fillStyle = hue+'66';
    c.fill();
    c.strokeStyle = i%2 ? hue : '#eaffc9';
    c.lineWidth = 1.8;
    c.stroke();
  });
}
function vortex(c: Brush, r: number, p: number, hue: string, dark: boolean) {
  const squeeze = 1 - out(p*3.7);
  radial(c, dark ? 8 : 5, -p*3.6, i => {
    const d = r * (0.42 + squeeze*0.52 + (i%3)*0.06);
    c.beginPath();
    c.moveTo(d,0);
    c.bezierCurveTo(d*0.55,-d*0.95,-d*0.36,-d*0.39,-9,0);
    c.quadraticCurveTo(d*0.2,-d*0.68,d,0);
    c.fillStyle = dark ? '#1c0e33dc' : hue+'a6';
    c.fill();
    c.strokeStyle = i%2 ? hue : '#ffebff';
    c.lineWidth = 1.4;
    c.stroke();
  });
  const core = r * (0.1 + 0.14 * Math.sin(Math.PI * p));
  glow(c,0,0,core*2,hue);
  circle(c,0,0,core,INK,hue,4);
  c.save();
  c.rotate(-0.32);
  c.scale(1,0.28);
  orbit(c,r*(0.38+out((p-0.2)*2)*0.54),p*2,hue,true);
  c.restore();
}
function skyfall(c: Brush, r: number, p: number, lightning: boolean) {
  const color = lightning ? '#ffcf47' : '#ff7437';
  for (let i = 0; i < (lightning ? 7 : 5); i++) {
    const k = unit((p - i * 0.085) * 2.9);
    if (!k || k >= 1) continue;
    const x = Math.sin(i*2.4)*r*0.69, y = Math.cos(i*2.4)*r*(i ? 0.54 : 0);
    c.save();
    c.translate(x,y);
    c.globalAlpha *= Math.min(1,(1-k)*2.3);
    const age = Math.min(1,k*3.1);
    if (lightning) {
      const h = r*1.62;
      bolt(c,34,-h,0,-h*(1-age),i*18+k*5,color, i ? 0.95 : 1.5);
      if (age === 1) bolt(c,14,-h*0.62,57,-h*0.26,i,color,0.5);
    } else {
      c.translate(58*(1-age),-205*(1-age));
      const length = 136*(1-k);
      path(c, [-20,3,length*0.32,-length,18,3], '#ff681fbb');
      path(c, [-10,0,length*0.13,-length*0.74,13,0], '#ffee71');
      circle(c,0,0,18*(1-k),'#fff1b2',color,4);
    }
    glow(c,0,0,62,color+'be');
    c.scale(1,0.53);
    circle(c,0,0,49*k,'#fff08b39',WHITE,3*(1-k)+0.5);
    c.restore();
  }
}
function clockFace(c: Brush, r: number, p: number, hue: string, frozen: boolean) {
  const a = frozen ? 0.6 * out(7*p) : -tau*out(p);
  const size = r * (0.7 + 0.3*out(p*3));
  circle(c,0,0,size,'#0d15374d',hue,2.5);
  radial(c, 24, a/4, i => path(c,[size,0,size-(i%2 ? 6 : 15),0],null,i%2 ? hue : WHITE,2.6));
  path(c,[Math.cos(a)*size*0.77,Math.sin(a)*size*0.77,0,0,Math.sin(a*0.3)*size*0.58,-Math.cos(a*0.3)*size*0.58],null,WHITE,3.8);
  circle(c,0,0,6,INK,hue,2);
}
function ribbon(c: Brush, end: number, p: number, color: string, n: number) {
  for (let i = 0; i < n; i++) {
    const d = Math.sin(p*8 + i*tau/n) * (1-p) * Math.min(48,end*0.24);
    c.beginPath();
    c.moveTo(0,0);
    c.bezierCurveTo(end*0.25,d,end*0.7,-d,end,0);
    c.quadraticCurveTo(end*0.62,d*0.26,0,0);
    c.fillStyle = color+'4b';
    c.fill();
    c.strokeStyle = i ? color : WHITE;
    c.lineWidth = 1.4;
    c.stroke();
  }
  circle(c, end*out(p*2), 0, 5, WHITE, color, 2);
}

function jet(c: Brush, hue: string, p: number, count: number, reach = 94) {
  for (let i = 0; i < count; i++) {
    const s = i - (count-1) / 2;
    c.save();
    c.rotate(s * 0.16);
    const x = 15 + out(p*2) * (reach - Math.abs(s)*11);
    path(c,[18,0,x*0.72,-5*(1-p),x,0,x*0.72,5*(1-p)], hue, WHITE, 1);
    c.restore();
  }
}
function portal(c: Brush, r: number, p: number, hue: string, mirrors: number) {
  c.save();
  c.scale(1,0.74);
  orbit(c,r,p,hue);
  radial(c, mirrors, -p*1.5, () => {
    const d = r*(0.45 + 0.55*out(3*p));
    path(c,[d-12,0,d+5,-20,d+14,0,d-2,20],hue+'9a',WHITE,1.5);
    path(c,[d-12,0,d+5,-20,d-2,20], '#d1faff85');
  });
  c.restore();
}
function crosshair(c: Brush, r: number, p: number, hue: string) {
  const d = r*(0.48+0.52*(1-out(p*2.8)));
  radial(c,4,p*0.8,() => {
    path(c,[d-14,0,d+11,0],null,WHITE,2);
    path(c,[d*0.56,d*0.78,d*0.78,d*0.78,d*0.78,d*0.56],null,hue,3.4);
  });
  circle(c,0,0,d,null,hue,1.5);
}
function cut(c: Brush, r: number, angle: number, p: number, hue: string) {
  c.save();
  c.rotate(angle);
  const size = Math.sin(unit(p)*Math.PI);
  c.scale(1,size*0.76+0.05);
  path(c,[-r,0,-6,-13,r,0,6,13],hue+'ad');
  path(c,[-r,0,0,-4,r,0,0,4],WHITE);
  c.restore();
}
function petals(c: Brush, r: number, p: number, hue: string) {
  radial(c,8,p, i => {
    c.translate(r*(0.38+0.57*out(p*1.5)),0);
    c.rotate(-p-i*tau/8);
    const s = 0.8+0.28*Math.sin(p*4+i);
    c.scale(s,s);
    rect(c,-3,-10,6,20,hue);
    rect(c,-10,-3,20,6,hue);
    circle(c,0,0,3,WHITE);
  });
}
function crown(c: Brush, r: number, p: number, hue: string, shadow: boolean) {
  radial(c, shadow ? 9 : 12, shadow ? p*0.2 : 0, i => {
    const t = out((p-i%3*0.06)*3);
    c.translate(r*(0.25+0.7*t),0);
    c.rotate(-Math.PI/2 + Math.sin(i*3.2)*0.35);
    const h = (i%2 ? 0.5 : 0.73)*r*t;
    c.beginPath();
    c.moveTo(-7,0);
    c.quadraticCurveTo(-19,h*0.56,8,h);
    c.quadraticCurveTo(-2,h*0.78,9,0);
    c.fillStyle = shadow ? '#241436e3' : '#175a43cc';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = hue;
    c.stroke();
    if (shadow) path(c,[-9,4,0,-18,9,4,0,19],hue,WHITE);
    else path(c,[-6,h*0.25,-22,h*0.34,-3,h*0.48],hue);
  });
}
function fissureFan(c: Brush, r: number, p: number, hue: string) {
  const d = r*out(4*p);
  c.save();
  c.beginPath();
  c.moveTo(0,0);
  c.arc(0,0,r,-punchHalfAngle,punchHalfAngle);
  c.clip();
  fissures(c,r,p,gold,19);
  for (let i=0;i<3;i++) {
    const x = Math.max(2,d-i*22);
    c.beginPath();
    c.arc(0,0,x,-punchHalfAngle,punchHalfAngle);
    c.strokeStyle = i===0 ? WHITE : hue;
    c.lineWidth = (1-p)*(i===0 ? 6 : 11);
    c.stroke();
  }
  jet(c,hue,p,9,r*0.92);
  c.restore();
}

// Q、E、R 的释放层。位置和尺寸来自实际生成的区域、弹道、召唤物或位移。
export function spell(c: Brush, e: Entity, p: number) {
  if (basic(c)) return;
  const code = e.msg as number, hue = e.color as string, r = e.r || 58;
  const t = out(p*2.4), x = e.to ? e.to.x - e.x : 0, y = e.to ? e.to.y - e.y : 0;
  const len = Math.hypot(x,y), a = len ? Math.atan2(y,x) : (e.dx ?? 0);
  c.save();
  c.translate(e.x,e.y);
  c.globalAlpha *= Math.min(1,(1-p)*2.7);
  if (len) {
    c.save();
    c.rotate(a);
    if (code === 6 || code === 7) bolt(c,0,0,len,0,p*7,hue);
    else if (code === 4) {
      for (let i=0;i<7;i++) {
        const pos = len*i/7, h = (1-p)*(21+12*Math.cos(i+p*7));
        path(c,[pos-12,5,pos+3,-h*1.7,pos+6,-6,pos+14,6], '#ff5722b0',gold,1.3);
      }
    } else ribbon(c,len,p,hue,code === 57 || code === 58 ? 5 : 2);
    if (code === 42 || code === 43 || code === 48 || code === 50) {
      c.translate(len,0);
      portal(c,49*(1-p*0.6),1-p,hue,4);
    }
    c.restore();
  }
  switch (code) {
    case 0: // 重压
      radial(c,8,0,() => {
        const d = r*(0.68 + 0.23*(1-t));
        path(c,[d,-11,d-19,0,d,11,d-6,0],hue,WHITE);
      });
      circle(c,0,0,r*(1-0.57*t),null,hue,4);
      break;
    case 1:
      orbit(c,r*t,p,hue);
      radial(c,11,0.17,() => crystal(c,r*t*0.73,0,24,5,hue));
      break;
    case 2: vortex(c,r,p,hue,false); break;
    case 3: c.rotate(a); jet(c,'#ff8829',p,3); glow(c,41,0,46,'#ff7625'); break;
    case 4: blade(c,52*t,13,a-1.1,2.1,'#ffca60'); break;
    case 5: skyfall(c,r,p,false); break;
    case 6: if (!len) { c.rotate(a); bolt(c,0,0,85,0,p*5,hue); } break;
    case 7: radial(c,5,p,() => bolt(c,18,0,r*t,0,p*3,hue,0.55)); break;
    case 8: skyfall(c,r,p,true); break;
    case 9: c.rotate(a); bloom(c,50,p,hue,5); jet(c,hue,p,1); break;
    case 10: bloom(c,r,p,hue,7); petals(c,r*0.75,p,hue); break;
    case 11: crown(c,r,p,hue,false); break;
    case 12: cut(c,92,a+0.7,p,hue); break;
    case 13: radial(c,3,p*3,() => blade(c,r*t,12,0,1.36,WHITE)); break;
    case 14:
      for (let i=0;i<5;i++) {
        const k = unit((p-i*0.15)*3);
        if (k>0 && k<1) cut(c,116,0.65+i*2.16,k,hue);
      }
      break;
    case 15: fissures(c,r,p,hue,6); break;
    case 16: plates(c,r*t,p,hue,6); break;
    case 17: fissures(c,r,p,hue,15); orbit(c,r*t*0.82,p,gold); break;
    case 18: vortex(c,r,p,hue,true); break;
    case 19: c.rotate(a); jet(c,hue,p,5); break;
    case 20: vortex(c,r,p,hue,true); crown(c,r,p,hue,true); break;
    case 21: case 22: case 23: portal(c,r,p,hue,4+(code-21)*3); break;
    case 24: c.rotate(a); blade(c,38+66*t,16,-1,2,hue); break;
    case 25: orbit(c,r*t,p,hue); orbit(c,r*t*0.72,p,hue); break;
    case 26:
      for (let j=0;j<7;j++) {
        c.save();
        c.translate(Math.sin(j+p*8)*j*3,34-j*22*t);
        c.scale(1,0.32);
        orbit(c,(0.27+j*0.1)*r*t,p*2.4+j*0.4,hue);
        c.restore();
      }
      break;
    case 27: c.rotate(a+Math.PI/2); crystal(c,0,-10,78*t,11,hue); break;
    case 28:
      if (e.dx == null) plates(c,r*t,p,hue,7);
      else {
        c.rotate(a);
        for(let i=-3;i<=3;i++) crystal(c,i*r/3,10,48*out((p-Math.abs(i)*0.04)*5),12,hue);
      }
      break;
    case 29:
      radial(c,12,0, i => {
        c.rotate(Math.PI/2);
        crystal(c,0,-r*0.17,(i%2 ? 0.45 : 0.78)*r*t,13,hue);
      });
      break;
    case 30: plates(c,51,p,hue,5); break;
    case 31: portal(c,r,p,hue,6); break;
    case 32: plates(c,r,p,hue,12); plates(c,r*0.58,1-p,WHITE,6); break;
    case 33: crosshair(c,75,p,hue); c.rotate(a); jet(c,hue,p,1); break;
    case 34: crosshair(c,r*t,p,hue); blade(c,r*t,3,p*5,0.83,hue+'91'); break;
    case 35: crosshair(c,r,p,hue); orbit(c,87,p,hue,true); break;
    case 36: c.rotate(a); jet(c,hue,p,3,62); petals(c,42,p,hue); break;
    case 37: petals(c,r,p,hue); break;
    case 38: bloom(c,r,p,hue,12); petals(c,r,p,hue); orbit(c,r*t,p,WHITE); break;
    case 39: c.rotate(a); jet(c,hue,p,5,83); break;
    case 40: crosshair(c,59,p,hue); plates(c,r,p,hue,4); break;
    case 41:
      radial(c,24,a, i=> {
        const d = r*t*(i%2 ? 0.8 : 1);
        path(c,[d*0.44,0,d-9,5,d+12,0,d-9,-5],i%2 ? hue : WHITE);
      });
      plates(c,r*0.58,p,hue,8);
      break;
    case 42: case 43: portal(c,r,p,hue,code===42 ? 6 : 4); break;
    case 44: portal(c,r,p,hue,9); vortex(c,r*0.75,p,hue,false); break;
    case 45: cut(c,71,a-0.68,p,hue); break;
    case 46: orbit(c,r*(1-p),p,hue,true); break;
    case 47:
      radial(c,11,p*0.46,i=>{
        const d = r*t*(0.36+i%4*0.11);
        glow(c,d,0,r*0.55,'#231d49d9');
        blade(c,d,6,0,0.5,'#b5c7ff98');
      });
      break;
    case 48: clockFace(c,r,p,hue,false); break;
    case 49: clockFace(c,r,p,hue,true); break;
    case 50: clockFace(c,r,p,hue,false); orbit(c,r*t,p,hue,true); break;
    case 51: c.translate(x,y); crystal(c,0,29,72*t,12,hue); break;
    case 52: cut(c,67,0.7,p,hue); cut(c,67,-0.7,p,WHITE); break;
    case 53: crown(c,r,p,hue,true); orbit(c,r*t,p,hue); break;
    case 54: radial(c,4,p*2,()=>blade(c,r*t,11,0,1.13,hue)); break;
    case 55: orbit(c,74*(1-t)+32,p,hue,true); break;
    case 56:
      for (let j=0;j<3;j++) {
        c.save(); c.rotate(j*tau/3); c.scale(1,0.36); orbit(c,r*t,p+j*0.2,hue); c.restore();
      }
      break;
    case 57: c.translate(x,y); crosshair(c,53,p,hue); break;
    case 58: orbit(c,49*t,p,hue,true); break;
    case 59:
      radial(c,10,p*0.21,i=>{
        const d = r*t;
        path(c,[0,0,d,0,-d*0.81,d*0.58],null,i%2 ? hue : WHITE,1.25);
        circle(c,d,0,5,WHITE,hue,2);
      });
      break;
    case 60: fissures(c,r,p,hue,8); break;
    case 61: plates(c,r,p,hue,4); orbit(c,r*t,p,hue); break;
    case 62:
      fissures(c,r,p,hue,12);
      radial(c,7,-p,()=>blade(c,r*(1-p*0.6),19,0,0.89,'#ff704b'));
      break;
    case 63: cut(c,64,a,p,gold); c.rotate(a+Math.PI); jet(c,hue,p,3,53); break;
    case 64: radial(c,3,p*5.2,()=>blade(c,r*t,24,0,1.65,hue)); break;
    case 65: c.rotate(a); fissureFan(c,r,p,hue); break;
    case 66: c.rotate(a); jet(c,gold,p,1,114); break;
    case 67: c.rotate(a); blade(c,54,10,-1+2*p,1.6,hue); break;
    case 68:
      c.rotate(a);
      jet(c,gold,p,5,155);
      for (let i=0;i<3;i++) {
        c.save(); c.translate((30+i*26)*t,0); c.scale(0.28,1);
        circle(c,0,0,(52-i*11)*t,null,i ? hue : WHITE,4*(1-p)); c.restore();
      }
      break;
    case 69: portal(c,r,p,hue,3); break;
    case 70: orbit(c,r,p,hue,true); break;
    case 71: portal(c,r*1.26,p,hue,5); orbit(c,r,p,hue,true); break;
    case 72: radial(c,6,p*2,()=>blade(c,r*t,6,0,0.75,gold)); break;
    case 73: for(let j=-1;j<=1;j++) cut(c,53,1+j*0.29,p,gold); break;
    case 74: {
      c.rotate(a);
      const front = r * unit(p*e.d/0.42);
      for (const side of [-1,1]) {
        const edge = side*pack.width/2;
        path(c,[Math.max(0,front-180),edge,front,edge*0.93,front-38,edge*0.8],gold+'a8');
        glow(c,front,edge*0.79,46,'#ffc76488');
      }
      break;
    }
  }
  c.restore();
}


export function casting(c: Brush, f: Fighter, reduced: boolean) {
  if (!f.windup || basic(c)) return;
  const k = unit(1-f.windup.left/windupSeconds);
  const hue = f.color, r = 50 + 51 * (1-k)**2;
  c.save();
  if (!reduced) {
    c.scale(1,0.7);
    radial(c,12,k*k*2.6,i => {
      const d = r + (i%2 ? 15 : 0);
      path(c,[d-8,0,d+2,-4,d+17,0,d+2,4], i%3 ? hue : WHITE);
      path(c,[d+21,0,d+37*(1-k),0],null,hue+'aa',1.6);
    });
    orbit(c,r,k,hue,true);
  }
  c.restore();
  if (k>0.64) glow(c,0,0,52,'#ffeebf83');
}

// 大招释放后的局部色调和向心线，仅作用于本人。保留中央和视野边界。
export function ultimateFrame(c: Brush, f: Fighter, age: number, w: number, h: number, reduced: boolean) {
  if (basic(c) || age<0 || age>0.86 || f.dead) return;
  const color = f.color, t = age/0.86;
  c.save();
  if (!reduced && age<0.46) {
    const k = age/0.46;
    c.save();
    c.translate(w/2,h/2);
    c.scale(w/2,h/2);
    c.globalAlpha = (1-k)**2;
    const g = c.createRadialGradient(0,0,0.6,0,0,1.29);
    g.addColorStop(0,color+'00');
    g.addColorStop(0.57,color+'26');
    g.addColorStop(1,color+'91');
    rect(c,-1,-1,2,2,g);
    radial(c,40,0.27,i=>{
      const d = 0.69 + (i%5)*0.066 + k*0.55;
      path(c,[d,0,1.54,-0.009,1.54,0.009], i%3 ? color+'88' : '#ffffff9a');
    });
    c.restore();
  }
  c.globalAlpha = Math.min(1,(1-t)*4);
  c.translate(w/2, h-(h<500 ? 90 : 114));
  const extent = reduced ? 106 : 65 + 65*out(t*3);
  path(c,[-extent-12,-17,extent+12,-17,extent-5,18,-extent+5,18], '#101527ee',color,1.3);
  for(const dir of [-1,1]) {
    c.save(); c.scale(dir,1);
    path(c,[extent-14,-13,extent+21,-23,extent+3,0,extent-20,9],color);
    path(c,[extent-11,-9,extent+10,-16,extent-2,-6],WHITE);
    c.restore();
  }
  label(c,POWERS[f.p].skills[2][0],0,0,21,WHITE,'center',3);
  c.restore();
}

export function projectile(c: Brush, q: Entity) {
  if (basic(c)) return;
  const hue = q.color;
  switch (q.type) {
    case 'pierce':
    case 'homing':
    case 'aim': {
      const length = q.type === 'pierce' ? 126 : 55;
      path(c,[-length,-2,0,-5,17,0,0,5,-length,2],hue+'bd');
      path(c,[-length,0,15,0],null,WHITE,2);
      for (const side of [-1,1]) {
        path(c,[16,0,-10,-side*11,-4,0],WHITE,hue,1.2);
        path(c,[-length*0.88,0,-length,side*9,-length*0.73,side*5,-length*0.6,0],hue);
      }
      if (q.type === 'pierce') {
        glow(c,0,0,50,'#ffda80cd');
        for(const side of [-1,1]) path(c,[-84,side*16,5,side*4,-22,side*12],gold);
      } else if (q.type === 'homing') crosshair(c,27,0.1,hue);
      break;
    }
    case 'nova':
      path(c,[-79,0,-32,-6,-46,-19,4,-9,10,3,-44,16,-34,7],'#ff6429',gold);
      circle(c,0,0,11,'#fff3b0','#ffbc43',3); break;
    case 'frost': c.rotate(Math.PI/2); crystal(c,0,27,49,8,hue); break;
    case 'gust': blade(c,19,9,-1.3,2.6,hue); break;
    case 'seed': bloom(c,22,0.6,hue,4); break;
    case 'spark': bolt(c,-44,0,8,0,q.x*0.02,hue,0.58); break;
    case 'leech': ribbon(c,-39,0.4,hue,3); break;
    case 'return': circle(c,0,0,8,INK,hue,3); break;
    case 'pellet': path(c,[-25,0,0,-6,10,0,0,6],hue,WHITE); break;
  }
}

