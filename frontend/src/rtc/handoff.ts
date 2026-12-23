import type { Command, Notice } from '../../../shared/protocol';
import { describe, parseSignal } from './signaling';
import { iceConfig } from './ice';
import { pref } from '../preferences';

export type Link = { peer:RTCPeerConnection; channel?:RTCDataChannel; early:MessageEvent[] };
type Prepare = Extract<Notice,{type:'prepare'}>;
export class Negotiation {
  private links = new Map<number,Link>();
  private stopped = false;
  constructor(readonly plan:Prepare, private send:(c:Command)=>void) {}
  private fail = () => {
    if (this.stopped) return;
    this.send({type:'rtc',step:'fail',id:this.plan.id});
    this.cancel();
  };
  cancel() {
    this.stopped=true;
    for (const {peer} of this.links.values()) peer.close();
  }
  private bind(link:Link,ch:RTCDataChannel) {
    if (this.stopped || link.channel || ch.label!=='arena') return ch.close();
    link.channel=ch;
    ch.binaryType='arraybuffer';
    ch.onclose=this.fail;
    ch.onmessage=e=>{
      if (link.early.length>=32 || (typeof e.data==='string' ? e.data.length>4096 : e.data.byteLength>262144))
        return this.fail();
      link.early.push(e);
    };
    ch.onopen=()=>{
      if (!this.stopped && [...this.links.values()].every(l=>l.channel?.readyState==='open'))
        this.send({type:'rtc',step:'ready',id:this.plan.id});
    };
  }
  private async signal(to:number, link:Link) {
    const data=(await describe(link.peer,this.plan.id)).split('#rtc=').at(-1)!;
    if (this.stopped) return;
    if (data.length>3600) return this.fail();
    this.send({type:'rtc',step:'signal',id:this.plan.id,to,data});
  }
  start() {
    try {
      const ice=iceConfig(pref('stun','1')==='1' ? (pref('stunGroup','cn')==='global'?'global':'cn') : '');
      this.plan.config.seats.forEach((seat,i)=>{
        if (!seat || (i===0)===(this.plan.slot===0)) return;
        const peer=new RTCPeerConnection(ice);
        const link:Link={peer,early:[]};
        this.links.set(i,link);
        peer.onconnectionstatechange=()=>{ if (peer.connectionState==='failed') this.fail(); };
        if (this.plan.slot) peer.ondatachannel=e=>this.bind(link,e.channel);
        else {
          this.bind(link,peer.createDataChannel('arena'));
          void this.signal(i,link).catch(this.fail);
        }
      });
    } catch { this.fail(); }
  }
  async receive(from:number, raw:string) {
    if (this.stopped) return;
    try {
      const link=this.links.get(from)!;
      const {type,sdp,id}=parseSignal(raw,this.plan.slot?'offer':'answer');
      if (id!==this.plan.id) return this.fail();
      await link.peer.setRemoteDescription({type,sdp});
      if (this.plan.slot) await this.signal(from,link);
    } catch { this.fail(); }
  }
  take() {
    if (this.stopped || [...this.links.values()].some(l=>l.channel?.readyState!=='open')) throw Error();
    this.stopped=true;
    return this.links;
  }
}
