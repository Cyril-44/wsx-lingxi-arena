import type { Battle } from '../../shared/battle';
import { equipment, gearPrice, gearLimit, canBuy } from '../../shared/tactics';
import './shop.css';

const sections = [
  { title:'攻击', color:'#ff9275', items:[0,9,17,19,21] },
  { title:'防御', color:'#71cfff', items:[1,10,12,18,20] },
  { title:'机动与恢复', color:'#73e4bb', items:[2,3,11,7] },
  { title:'战术装备', color:'#e6afff', items:[4,5,6,13,14,8,15,16] },
];

export function buildShop(b: Battle, touch: boolean, icon: (id:string)=>string, keyLabel: (key:string)=>string, buy:(i:number)=>void) {
  const goods = document.getElementById('goods')!;
  const preview = document.getElementById('itemPreview')!;
  const confirm = document.getElementById('confirmBuy') as HTMLButtonElement;
  const buttons = new Map<number,HTMLButtonElement>();
  const art = (i:number) => icon(i===13 ? 'p14' : equipment[i].icon);
  let current = -1;
  let last = '';
  let twoStep = touch;
  function permitted(i:number) {
    return i>=0 && !b.pauseRound && canBuy(b.mode,b.me,i);
  }
  function refresh() {
    const f = b.me;
    const key = [current,twoStep,f.gold,f.dead,!!b.pauseRound,...f.gear].join('/');
    if (key === last) return;
    last = key;
    for (const [i,btn] of buttons) {
      const full = f.gear[i]>=gearLimit(i);
      btn.setAttribute('aria-pressed',String(i===current));
      btn.classList.toggle('owned',full);
      btn.classList.toggle('unavailable',!permitted(i));
      btn.querySelector('em')!.textContent = full ? '已满' : String(gearPrice(f,i));
      btn.querySelector('small')!.textContent = f.gear[i] ? '×'+f.gear[i] : '';
    }
    const item = equipment[current];
    confirm.hidden = !twoStep;
    confirm.disabled = !permitted(current);
    if (!item) {
      preview.textContent = twoStep ? '点选装备查看效果，再确认购买' : '悬停查看效果，点击购买';
      return;
    }
    const price = gearPrice(f,current);
    const limit = gearLimit(current);
    const status = f.gear[current]>=limit ? '已满' : f.gold<price ? '还差 '+(price-f.gold) : '价格 '+price;
    preview.innerHTML = art(current)+'<h3>'+item.name+'</h3><p>'+item.desc+'</p><b>'+status+'</b><p>已持有 '+f.gear[current]+' / '+limit+'</p>';
    confirm.textContent = permitted(current) ? '购买 · '+price : status;
  }
  function select(i:number) {
    current = i;
    refresh();
  }
  goods.replaceChildren();
  for (const section of sections) {
    const group = document.createElement('section');
    group.style.setProperty('--category',section.color);
    const title = document.createElement('h3');
    title.textContent = section.title;
    group.append(title);
    for (const i of section.items) {
      const item = equipment[i];
      if (item.mode && item.mode!==b.mode) continue;
      const btn = document.createElement('button');
      btn.dataset.buy = String(i);
      btn.innerHTML = art(i)+'<b>'+item.name+(item.r ? ' · '+keyLabel(String(i-3)) : '')+'</b><em></em><small></small>';
      btn.onpointerenter = e => { if (e.pointerType==='mouse') select(i); };
      btn.onfocus = () => select(i);
      btn.onpointerdown = e => { twoStep = touch || e.pointerType!=='mouse'; };
      btn.onclick = () => {
        select(i);
        if (!twoStep && permitted(i)) buy(i);
      };
      buttons.set(i,btn);
      group.append(btn);
    }
    goods.append(group);
  }
  confirm.onclick = () => {
    if (!twoStep || !permitted(current)) return;
    buy(current);
    select(-1);
  };
  return {refresh, reset:()=>select(-1)};
}
