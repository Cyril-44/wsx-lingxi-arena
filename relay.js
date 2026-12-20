'use strict';
// 对战、匹配和在线统计共用已部署的 Render 房间协议。
const roomGateway = 'wss://lingxi-account-gateway.onrender.com/rooms/v1';
const relayLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function reservedCode(code) { return /^LX[QP]/.test(code); }
const relaySecret = () => randomCode()+randomCode()+randomCode()+randomCode();
function queueCode(mode, size, lane) {
  return 'LXQ' + ({solo:'S', tower:'T', bomb:'B', spy:'Y'})[mode] +
    relayLetters[mode === 'solo' ? 0 : size] + 'RA' + relayLetters[lane];
}
function relayBusy() {
  netFail('Render 房间繁忙，暂不接收新对局。可先和 AI 对战，稍后再试。');
}
function relayLink(ws, r, id, resume) {
  const handlers = {};
  // 快速匹配先交换选人偏好，再占席。返房凭票据直接恢复。
  let waiting = !!(id && r.quick && !resume);
  const link = {
    open:true, relay:true, metadata:{resume}, dataChannel:ws,
    on(type, callback) { handlers[type]=callback; },
    send(data) { ws.send(id ? id+'|'+data : data); },
    close() {
      if (!link.open) return;
      if (!id) ws.close();
      else if (ws.readyState===1) ws.send(id+'|-');
      link.closed();
    },
    closed() {
      if (!link.open) return;
      link.open=false;
      handlers.close();
    },
    receive(data) {
      if (!link.open) return;
      if (!waiting) return handlers.data(data);
      if (data.length > 256) return link.close();
      let m;
      try { m = JSON.parse(data); } catch { return link.close(); }
      if (m?.type !== 'queue' || !validMinimum(m.minimum, r.config) || !validPower(m.p)) return link.close();
      link.metadata = {minimum:m.minimum, p:m.p};
      waiting = false;
      handlers.open();
    },
  };
  if (!id) r.server=link;
  attach(link,r);
  if (waiting) setTimeout(() => { if (waiting) link.close(); }, 5000);
  else handlers.open();
  if (!id && r.quick && !r.ticket) transmit(link,{type:'queue',minimum:r.minimum,p:selected});
  return link;
}
function updateRoute(r) {
  if (room!==r || r.quick || r.active) return;
  const el=$('#roomRoute');
  if (el) el.textContent = r.host
    ? (r.relayOpen ? 'Render 服务器线路已就绪' : '正在恢复 Render 房间线路…')
    : '已通过 Render 加入';
}
function hostRelay(r) {
  if (room!==r || !r.host) return;
  r.relayToken ||= relaySecret();
  const clients=new Map();
  let ws;
  const retry=()=>{
    if (room!==r) return;
    r.relayOpen=false;
    updateRoute(r);
    r.relayTimer=setTimeout(()=>hostRelay(r),Math.min(10000,1500*(r.relayRetries=(r.relayRetries||0)+1)));
  };
  try { ws=r.relaySocket=new WebSocket(roomGateway); } catch { return retry(); }
  ws.onopen=()=>ws.send(JSON.stringify({role:'host',code:r.code,token:r.relayToken,match:r.quick && !r.ready}));
  ws.onmessage=({data})=>{
    if (room!==r || ws!==r.relaySocket || typeof data!=='string') return;
    if (r.quick && !r.ready && /^(host|join)\|[A-Z2-9]{8}$/.test(data)) {
      const [role,code]=data.split('|');
      if (code.slice(0,7)!==r.code.slice(0,7)) return relayBusy();
      r.code=code;
      if (role==='join') {
        r.host=false;
        r.relayToken=r.recoveryId=null;
        guestRelay(r, () => { if (room===r && !r.ready) r.retry(); }, ws);
      }
      return;
    }
    if (data==='ready') {
      r.relayOpen=true;
      r.relayRetries=0;
      if (!r.ready) {
        r.ready=true;
        clearTimeout(r.timer);
        reportSeats();
      }
      updateRoute(r);
      return;
    }
    const pos=data.indexOf('|'), id=data.slice(0,pos), msg=data.slice(pos+1);
    if (!r.relayOpen || !/^[1-9]\d*$/.test(id)) return;
    if (msg.startsWith('+')) clients.set(id,relayLink(ws,r,id,msg.slice(1)));
    else if (msg==='-') {
      clients.get(id)?.closed();
      clients.delete(id);
    } else clients.get(id)?.receive(msg);
  };
  ws.onclose=event=>{
    if (room!==r || ws!==r.relaySocket) return;
    if (!r.ready) {
      if (event.code===4013 || event.code===4014) return relayBusy();
      // 第一个占到该编号的玩家主持对局，其他人改为加入。已开战或保留中的编号跳过。
      if (r.quick && event.code===4009) {
        r.host=false;
        r.relayToken=r.recoveryId=null;
        return guestRelay(r, status => {
          if (room!==r || r.ready) return;
          if (status===4014) return relayBusy();
          if (status===4004 || status===4013) return r.retry(50,true);
          r.retry();
        });
      }
      if (event.code===4009) return r.retry(100);
    }
    for (const link of clients.values()) link.closed();
    retry();
  };
}
function guestRelay(r, failed, ws) {
  let link;
  try { ws ||= r.relaySocket=new WebSocket(roomGateway); } catch { return failed(); }
  ws.onopen=()=>ws.send(JSON.stringify({role:'join',code:r.code,resume:r.ticket}));
  ws.onmessage=({data})=>{
    if (room!==r || ws!==r.relaySocket || typeof data!=='string') return;
    if (link) link.receive(data);
    else if (data==='ready') link=relayLink(ws,r,0);
  };
  ws.onclose=event=>{
    if (room!==r || ws!==r.relaySocket) return;
    if (link) link.closed();
    if (!link || r.rejoining) failed(event.code);
  };
}
