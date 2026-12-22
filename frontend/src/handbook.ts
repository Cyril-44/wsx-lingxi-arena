import { baseHealth } from '../../shared/battle';
import { basicDamage, basicRange, baseMoveSpeed } from '../../shared/powers';
import { players, fillCanvas } from './portraits';
import './handbook.css';

type Hero = (typeof players)[number];
const attributes: [string, (p: number) => number][] = [
  ['普攻伤害', basicDamage],
  ['攻击距离', basicRange],
  ['移动速度', baseMoveSpeed],
  ['乱斗 · 卧底 · 单挑', p => baseHealth(p, 'solo')],
  ['爆破', p => baseHealth(p, 'bomb')],
  ['推塔 · 快递', p => baseHealth(p, 'tower')],
];

function meter(p: number, [label, get]: typeof attributes[number]) {
  const max = Math.max(...players.map(hero => get(hero.p)));
  const value = get(p);
  return `<div class="heroStat"><span>${label}</span>
    <div role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}">
      <i style="width:${100 * value / max}%"></i>
    </div></div>`;
}

function artwork(hero: Hero, parent: HTMLElement) {
  parent.style.setProperty('--hero', hero.color);
  parent.querySelector('b')!.textContent = 'NO. ' + String(hero.index + 1).padStart(2, '0');
  parent.querySelector('.heroName')!.textContent = hero.alias;
  parent.querySelector('.heroAbility')!.textContent = hero.ability;
  fillCanvas(parent.querySelector('canvas')!, hero);
}

export function bindHandbook(panel: HTMLElement, moves: (p: number) => string) {
  const gallery = document.createElement('div');
  gallery.className = 'heroGallery';
  for (const hero of players) {
    const button = document.createElement('button');
    button.dataset.hero = String(hero.p);
    button.innerHTML = `<canvas width="300" height="360" aria-hidden="true"></canvas><b></b>
      <span class="heroName"></span><span class="heroAbility"></span>`;
    artwork(hero, button);
    button.onclick = () => {
      const scroll = panel.scrollTop;
      const sheet = document.createElement('div');
      sheet.className = 'heroSheet';
      sheet.innerHTML = `<button id="galleryBack">‹　返回图鉴</button>
        <div class="heroBanner">
          <canvas width="360" height="420" aria-hidden="true"></canvas>
          <div><b></b><h3 class="heroName"></h3><span class="heroAbility"></span> · ${hero.role}
            <div class="heroStats">
              <div><h4>基础属性</h4>${attributes.slice(0, 3).map(a => meter(hero.p, a)).join('')}</div>
              <div><h4>基础生命</h4>${attributes.slice(3).map(a => meter(hero.p, a)).join('')}</div>
            </div>
          </div>
        </div>${moves(hero.p)}`;
      artwork(hero, sheet);
      const back = sheet.querySelector('button')!;
      back.onclick = () => {
        panel.replaceChildren(gallery);
        panel.scrollTop = scroll;
        button.focus({ preventScroll: true });
      };
      panel.replaceChildren(sheet);
      panel.scrollTop = 0;
      back.focus({ preventScroll: true });
    };
    gallery.append(button);
  }
  panel.replaceChildren(gallery);
}
