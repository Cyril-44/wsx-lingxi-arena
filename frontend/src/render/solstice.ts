import type {Entity} from '../../../shared/battle';
import {phase} from '../../../shared/festival';
import {marks} from './honors';
import {basic,mono,glow,circle,path,rect,label} from './brush';
import {burst} from './winter';

type C=CanvasRenderingContext2D;
const tau=Math.PI*2,white='#fffdf0',gold='#ffdf86',ice='#8feaff';
export const winterStyles=[
  ['银河坍缩','#947bff','#7afaff'],['焰火礼炮','#ff6141','#ffd24f'],['霜电星芒','#61beff','#e2fcff'],
  ['冬青花冠','#46eda1','#ff5c80'],['极光穿梭','#60fff0','#ac67ff'],['碎晶重拳','#ff9857','#a0edff'],
  ['群星奉还','#f7a144','#ffede4'],['极夜冰镜','#83eaff','#d78aff'],['飞雪风铃','#5eeac9','#e7ffff'],
  ['六芒霜华','#8feaff','#b0baff'],['圣夜壁垒','#a3afff','#ffdd90'],['北极星瞳','#bb8eff','#76ffe5'],
  ['雪绒绽放','#51ebb2','#e7ff8a'],['流星刃舞','#ff739d','#ffeeae'],['双生星门','#6ed9ff','#ff7cf0'],
  ['雾凇幻影','#aaa8ff','#dcedff'],['逆转钟摆','#ffce55','#95fbff'],['碎月长夜','#906cff','#ecf1ff'],
  ['星轨浮石','#ff80d6','#aaa4ff'],['缎带织梦','#ff7c95','#ffeee2'],['晨曦圣环','#f9c558','#fafff1'],
  ['冰龙腾金','#f4b439','#88e8ff'],['贯日彗星','#ff904b','#fff1a4'],['冰蝶雪雾','#7deaff','#efb7ff'],
  ['极光狼群','#5bffde','#898aff'],
] as const;
const shapes=new Map<number,Path2D>();
function glyph(c:C,p:number,size:number,hue:string) {
  let shape=shapes.get(p);
  if(!shape){shape=new Path2D(marks[p]);shapes.set(p,shape)}
  c.save();c.scale(size/24,size/24);c.translate(-12,-12);c.strokeStyle=hue;c.lineWidth=1.7;
  c.lineJoin='round';c.lineCap='round';c.stroke(shape);c.restore();
}
function rays(c:C,n:number,a:number,draw:(k:number)=>void) {
  c.save();c.rotate(a);
  for(let j=0;j<n;j++){c.save();draw(j);c.restore();c.rotate(tau/n)}
  c.restore();
}
function star(c:C,x:number,y:number,r:number,tone:string) {
  path(c,[x-r,y,x-r*.23,y-r*.25,x,y-1.35*r,x+r*.23,y-r*.25,x+r,y,x+r*.2,y+r*.2,x,y+1.35*r,x-r*.2,y+r*.2],tone);
}
function flake(c:C,r:number,hue:string) {
  rays(c,6,0,()=>{
    path(c,[0,0,0,-r],null,hue,2);
    for(const s of [-1,1])path(c,[0,-r*.56,s*r*.21,-r*.78],null,hue,2);
  });
}
function ellipse(c:C,w:number,h:number,tilt:number,hue:string,start=0,end=tau) {
  c.beginPath();c.ellipse(0,0,w,h,tilt,start,end);c.strokeStyle=hue;c.lineWidth=2;c.stroke();
}
function feather(c:C,x:number,y:number,w:number,h:number,hue:string) {
  path(c,[x,y,x+w*.44,y-h*.73,x+w,y-h,x+w*.7,y-h*.2],hue+'8c',hue,1.4);
  path(c,[x,y,x+w,y-h],null,white,1);
}
function motif(c:C,p:number,r:number,t:number,slot:number,a:string,b:string) {
  const spin=t*tau, n=slot+3;
  switch(p) {
    case 0:
      circle(c,0,0,r*.43,'#090624ac',b,2);
      rays(c,n,spin,()=>{ellipse(c,r,r*.34,.5,a,.1,2.9);star(c,r*.9,r*.48,6,b)});break;
    case 1:
      burst(c,0,0,t,a,r*1.3);
      rays(c,n,spin*.12,()=>{burst(c,0,-r*.76,t,b,r*.38);circle(c,0,-r,3+t*9,'#fcf4e74a')});break;
    case 2:case 9:
      c.rotate(spin*.2);flake(c,r,b);
      rays(c,6,0,()=>p===2?path(c,[0,-r*.26,11,-r*.58,-5,-r*.48,4,-r],null,a,3):feather(c,0,-r*.5,15,r*.49,a));break;
    case 3:case 12:
      rays(c,n*2,spin*.22,()=>{feather(c,0,-r*.38,r*.2,r*.55,a);
        if(p===3)circle(c,6,-r*.5,4,b,white);else star(c,6,-r*.78,7,b)});break;
    case 4:case 22:
      for(let i=-slot-1;i<=slot+1;i++) {
        c.save();c.rotate(-.42+i*.12);const x=r*(t*2-.4)-Math.abs(i)*9,y=i*13;
        path(c,[x-r*1.6,y,x,y-5,x+9,y,x,y+5],(i%2?a:b)+'70');star(c,x,y,p===22?12:6,white);
        if(p===22&&i===0)burst(c,x,y,t,b,48);c.restore();
      }break;
    case 5:case 13:
      rays(c,n+1,spin*.07,()=>{feather(c,0,-r*.42,p===5?28:9,r*.66,a);feather(c,0,-r*.53,-12,r*.46,b)});break;
    case 6:
      rays(c,n,spin,()=>{for(let i=0;i<10;i++){c.rotate(-.134);circle(c,r*(1-i*.05),0,5-i*.4,i%2?a:b)}star(c,r,0,9,white)});break;
    case 7:case 18:
      rays(c,n+2,spin*.18,i=>{c.translate(0,-r*.82);c.rotate((i%2?1:-1)*spin*.22);
        path(c,[0,-23,13,1,0,19,-11,-4],a+'4c',b,1.5);path(c,[-11,-4,3,2,0,-23],white+'87');
        if(p===7)path(c,[0,19,1,5,-6,1,6,-14],null,white,1)});break;
    case 8:case 15:
      rays(c,n,spin*.8,k=>{ellipse(c,r,r*.62,.25,k%2?a:b,.18,2.5);
        if(p===8)star(c,r,0,6,b);else circle(c,r*.85,0,10+15*t,b+'34')});break;
    case 10:case 20:
      rays(c,p===10?6:12,spin*.16,()=>{path(c,[-r*.42,-r*.74,0,-r,r*.42,-r*.74,0,-r*.85],a+'61',b,1.6);star(c,0,-r,4,white)});
      if(p===20)ellipse(c,r*1.15,r*.42,-.3,b);break;
    case 11:
      ellipse(c,r,r*.44,0,b);circle(c,0,0,r*.36,a+'33',a,3);star(c,0,0,r*.25,white);
      rays(c,n*2,spin,()=>star(c,0,-r,4,a));break;
    case 14:
      for(const s of [-1,1]){c.save();c.translate(s*r*.7,0);ellipse(c,r*.36,r*.68,s*.33,s>0?a:b);
        rays(c,n,spin*s,()=>star(c,0,-r*.43,5,white));c.restore()}break;
    case 16:
      circle(c,0,0,r,null,a,2);rays(c,12,0,()=>rect(c,-1.7,-r,3.4,10,b));
      c.rotate(-spin);path(c,[0,-r*.83,0,0,r*.59,0],null,white,2.5);break;
    case 17:
      c.rotate(-spin*.14);circle(c,0,0,r*.74,b+'7a');circle(c,r*.24,-r*.19,r*.71,'#211942bf');
      rays(c,n*2,spin,()=>feather(c,0,-r*.72,15,28,a));break;
    case 19:
      rays(c,n,spin*.33,k=>{ellipse(c,r,r*.31,0,k%2?a:b);star(c,r,0,8,b)});break;
    case 21:
      for(let i=0;i<28;i++){
        const angle=spin*1.13-i*.136,u=r*(.78+.13*Math.cos(i*.5)),x=u*Math.cos(angle),y=u*Math.sin(angle);
        circle(c,x,y,12-i*.38,i%3?a:b,white,1);
        if(!i){c.save();c.translate(x,y);c.rotate(angle);feather(c,0,0,18,34,b);feather(c,0,0,-12,34,a);star(c,0,8,8,white);c.restore()}
      }break;
    case 23:
      rays(c,n,spin*.17,()=>{
        c.translate(0,-r*.85);c.scale(.6+.44*Math.cos(t*19),1);
        for(const s of [-1,1]){feather(c,0,0,s*23,17,a);feather(c,0,0,s*17,-12,b)}
        circle(c,0,0,16+t*8,'#cde9ff23');
      });break;
    case 24:
      for(let k=0;k<n;k++) {
        const x=(k-n/2)*29,y=(k%2?1:-1)*25-r*t*.6;
        circle(c,x,y,7,a+'af');
        for(let j=-1;j<=1;j++)circle(c,x+j*6,y-10+Math.abs(j)*2,3,b);
      }
      c.translate(0,-r*.65);path(c,[-23,-24,-9,-15,9,-15,23,-24,18,4,0,24,-18,4],b+'9a',a,2);
      for(const s of [-1,1])path(c,[s*4,6,s*16,-4,s*6,-1],white);break;
  }
}
// Q 的短促迸发、E 的逆向星轨和 R 的双层星盘均以角色实际释放位置为中心。
export function festiveCast(c:C,code:number,t:number) {
  const p=Math.floor(code/3),slot=code%3;
  if(!Number.isInteger(code)||!winterStyles[p]||t<0||t>=1)return;
  const [,a,b]=winterStyles[p],r=[61,79,116][slot]*(.38+.62*(1-(1-t)**4));
  c.save();c.globalCompositeOperation='lighter';c.globalAlpha*=Math.min(1,(1-t)*2.35);
  glow(c,0,0,r*1.2,a+'38');
  if(slot===0)rays(c,5,t,()=>star(c,0,-r,5,b));
  if(slot===1)rays(c,3,-t*4,()=>ellipse(c,r,r,-.3,a,0,1.35));
  if(slot===2) {
    circle(c,0,0,r*1.12,null,b+'bb',1.3);
    rays(c,24,t, k=>{star(c,0,-r*1.12,k%3?3:7,k%3?white:gold);circle(c,0,-r*(1+t*.6),1.7,ice)});
    rays(c,3,-t,()=>{c.translate(0,-r*1.12);glyph(c,p,23,white)});
  }
  motif(c,p,r,t,slot,a,b);
  c.restore();
}
export function solstice(c:C,e:Entity,t:number,crystals=0) {
  if(t>=1||basic(c)||mono(c))return;
  const active=phase(Date.now());
  if(!active && e.type!=='elimination')return;
  c.save();c.translate(e.x,e.y);
  if(e.type==='sigil'){
    festiveCast(c,e.msg,t);
    if(e.msg%3===2) {
      c.globalAlpha*=1-t;
      rays(c,32,0,k=>{circle(c,0,32+Math.sqrt(t)*(77+k%5*19),1+k%3,white)});
    }
    if(Math.floor(e.msg/3)===1) for(let j=0;j<6;j++)circle(c,Math.sin(j*31)*48,-28-t*65-j*4,7+t*16,'#e9fcff29');
    if(Math.floor(e.msg/3)===2)glow(c,0,0,156,'#81ddff39');
  }
  else if(e.type==='elimination'){
    if(active){burst(c,0,0,t,ice);c.globalAlpha*=1-t;flake(c,72*t,white)}
    if(crystals>=140) {
      c.globalAlpha=1-t; c.translate(0,-t*55);rect(c,-17,-14,34,31,'#f43b63');rect(c,-20,-18,40,7,gold);
      rect(c,-3,-17,6,34,gold);for(const s of [-1,1])circle(c,s*6,-23,6,null,gold,3);
      burst(c,0,0,t,gold,93);
    }
  }else if(e.type==='perfect') {
    c.globalAlpha*=1-t;
    for(let j=0;j<4;j++){c.save();c.translate(((e.to?.x??e.x)-e.x)*j/4,((e.to?.y??e.y)-e.y)*j/4);flake(c,14+j*2,ice);c.restore()}
  }else if(e.type==='reversal'){
    c.globalAlpha*=1-t;const r=90*Math.sin(t*Math.PI);
    for(const s of [-1,1])for(let i=0;i<6;i++)feather(c,0,8,s*r*(1-i*.09),r*(1.3-i*.22),i%2?gold:'#ff7739');
    star(c,0,-r*.36,19,white);
  }
  c.restore();
}
export function fireworks(c:C,tier:number,shutdown:boolean,age:number) {
  if(!phase(Date.now())||age>=1.7||basic(c)||mono(c))return;
  const t=age/1.7;
  for(const s of [-1,1]) {
    c.save();c.translate(s*181,0);
    if(shutdown)rays(c,7,t,()=>feather(c,0,-t*42,7,17,ice));
    else if(tier===3){c.rotate(t);flake(c,23+12*t,ice)}
    else if(tier===4)rays(c,5,t,()=>ellipse(c,39,8,0,'#76f7e5aa'));
    else if(tier>=2)burst(c,0,0,t,tier===5?gold:'#ff7796',58);
    c.restore();
  }
  if(tier===5)label(c,'圣夜降临 · 五杀！星河为你闪耀。',0,-52,15,gold,'center',4);
}
