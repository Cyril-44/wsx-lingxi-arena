'use strict';
// 数据通道适配器。PeerJS 与服务器线路共用选人、席位、输入和快照逻辑。
const roomGateway = 'wss://lingxi-account-gateway.onrender.com/rooms/v1';
function relayLink(ws, r, id, resume) {
  const handlers = {};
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
    receive(data) { if (link.open) handlers.data(data); },
  };
  if (!id) r.server=link;
  attach(link,r);
  handlers.open();
  return link;
}
function updateRoute(r) {
  if (room!==r || r.quick || r.active) return;
  const el=$('#roomRoute');
  if (el) el.textContent = r.host
    ? (r.relayOpen ? '服务器线路已就绪' : r.peer?.open ? '直连已就绪 · 等待服务器线路' : '正在恢复房间线路…')
    : (r.server?.relay ? '已通过服务器加入' : '已通过 WebRTC 加入');
}
function hostRelay(r) {
  if (room!==r || r.quick || !r.host || !window.WebSocket) return;
  r.relayToken ||= randomCode()+randomCode()+randomCode()+randomCode();
  const clients=new Map();
  let ws;
  const retry=()=>{
    if (room!==r) return;
    r.relayOpen=false;
    updateRoute(r);
    r.relayTimer=setTimeout(()=>hostRelay(r),Math.min(20000,2000*(r.relayRetries=(r.relayRetries||0)+1)));
  };
  try { ws=r.relaySocket=new WebSocket(roomGateway); } catch { return retry(); }
  ws.onopen=()=>ws.send(JSON.stringify({role:'host',code:r.code,token:r.relayToken}));
  ws.onmessage=({data})=>{
    if (room!==r || ws!==r.relaySocket || typeof data!=='string') return;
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
  ws.onclose=()=>{
    if (room!==r || ws!==r.relaySocket) return;
    for (const link of clients.values()) link.closed();
    retry();
  };
}
function guestRelay(r, failed) {
  let ws, link;
  try { ws=r.relaySocket=new WebSocket(roomGateway); } catch { return failed(); }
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
