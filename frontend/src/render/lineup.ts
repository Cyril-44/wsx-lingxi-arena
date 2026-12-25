import type { Battle } from '../../../shared/battle';
import type { Config } from '../../../shared/protocol';
import { players, fillCanvas } from '../portraits';
import { modeTitle } from '../lobby';
import './lineup.css';
import {frameArt,tint as applyInk} from './regalia';
import {titles,type Look} from '../../../shared/festival';
import { stage, trim,outfit } from './mastery';
import { crest, series } from './honors';
import { tier, feats, titleOf } from '../../../shared/career';

const colors = ['#6dbfff','#ff7c87','#c69aff'];
export function portrait(p: number | null, name: string, color?: string,look?:Look) {
  const card = players.find(c => c.p === p);
  const face = document.createElement('div');
  face.className = 'playerFace';
  face.style.setProperty('--side',color || card?.color || '#a6acbf');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  if (card) fillCanvas(canvas,card,true);
  const label = document.createElement('span');
  label.textContent = name;
  face.title = [name,card?.alias].filter(Boolean).join(' · ');
  face.append(canvas,label);
  applyInk(label,look);
  if(look?.frame) {
    const ring=document.createElement('i');
    ring.className='ringArt';
    ring.innerHTML=frameArt(look.frame);
    face.classList.add('decorated');
    face.prepend(ring);
  }
  return face;
}

// Wait for the first authoritative frame before displaying AI picks.
let shown: Battle | undefined;
let introTimer: number | undefined;
let faces: HTMLElement[] = [];
export function resetLineup() {
  clearTimeout(introTimer);
  shown = undefined;
  faces = [];
  document.getElementById('matchIntro')!.hidden = true;
  document.getElementById('battleLine')!.replaceChildren();
}

function build(b: Battle, config?: Config) {
  const bar = document.getElementById('battleLine')!;
  const intro = document.getElementById('matchIntro')!;
  const versus = b.teamGame || b.mode === 'duel';
  const groups = Array.from({length:b.freight ? 3 : versus ? 2 : 1},()=>document.createElement('div'));
  const strip = document.createElement('div');
  for (const [index,group] of groups.entries()) {
    if (index) {
      const vs = document.createElement('i');
      vs.textContent = 'VS';
      strip.append(vs);
    }
    strip.append(group);
  }
  const ordered = b.fighters.slice().sort((a,z)=>a.team-z.team);
  for (const f of ordered) {
    const card = players.find(c=>c.p===f.p);
    const name = config?.seats[f.id]?.name || (f.human && config ? 'P'+(f.id+1) : card?.alias || 'AI');
    const tint = versus ? colors[f.team] : card?.color;
    const costume=outfit(b,f.id);
    const face = portrait(f.p,name,tint,costume?.look);
    const level = stage(b,f);
    trim(face,level,f.p,card?.color || f.color);
    face.classList.toggle('mine', f === b.me);
    if (versus && bar.lastElementChild && bar.lastElementChild.getAttribute('data-team')!==String(f.team))
      face.classList.add('newSide');
    face.dataset.team = String(f.team);
    faces[f.id] = face;
    bar.append(face);
    const banner = portrait(f.p,costume?.name||name,tint,costume?.look);
    if((costume?.crystals??0)>=420)banner.classList.add('starArrival');
    trim(banner,level,f.p,card?.color || f.color);
    const caption = document.createElement('small');
    caption.textContent = (level >= 10 ? '传说 · ' : f === b.me ? '你 · ' : f.human ? '' : 'AI · ') + (card?.ability || '');
    if(costume?.look?.title) {
      caption.textContent=titles[costume.look.title]||caption.textContent;
      caption.classList.add('gilt');
    }
    banner.append(caption);
    const seat = config?.seats[f.id];
    if (seat?.points != null && Number.isSafeInteger(seat.points) && seat.points >= 0) {
      const honors = document.createElement('small');
      honors.className = 'lineHonor';
      honors.innerHTML = crest(seat.points);
      honors.append(tier(seat.points) + ' · ' + (seat.feat ? feats[f.p][0] : titleOf(level)));
      banner.append(honors);
    }
    groups[versus ? f.team : 0].append(banner);
  }
  if (b.mode === 'duel' && config?.duelScore) {
    const scoreboard = series(config,b.me.id);
    if (b.me.id) bar.prepend(faces[b.me.id]);
    bar.insertBefore(scoreboard,bar.lastElementChild);
  }
  if (b.time > 1 || b.round > 1) return;
  const heading = document.createElement('h2');
  heading.textContent = modeTitle(b.mode,b.size);
  intro.replaceChildren(heading,strip);
  if (b.mode === 'duel' && config?.duelScore) intro.append(series(config,b.me.id));
  intro.hidden = false;
  introTimer = window.setTimeout(()=>{ intro.hidden = true; },1800);
}
export function updateLineup(b: Battle, config?: Config) {
  if (shown !== b) {
    shown = b;
    build(b,config);
  }
  for (const f of b.fighters) {
    const face = faces[f.id];
    face.classList.toggle('out', !!f.dead);
    face.classList.toggle('down', !!b.caseFile?.down[f.id]);
  }
}
