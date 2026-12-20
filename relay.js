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
  const sendRelay = data => { if (ws.readyState === 1) ws.send(id ? id+'|'+data : data); };
  const battle = data => /^\{"type":"(frame|delta|input|ping|pong)"/.test(data);
  // 快速匹配先交换选人偏好，再占席。返房凭票据直接恢复。
  let waiting = !!(id && r.quick && !resume);
  const link = {
    open:true, relay:true, metadata:{resume}, dataChannel:ws,
    on(type, callback) { handlers[type]=callback; },
    send(data) {
      if (link.battleSend && battle(data) && !data.includes('"result":[')) link.battleSend(data);
      else sendRelay(data);
    },
    close() {
      if (!link.open) return;
      if (!id) ws.close();
      else if (ws.readyState===1) ws.send(id+'|-');
      link.closed();
    },
    closed() {
      if (!link.open) return;
      link.open=false;
      link.stopDirect?.(false);
      handlers.close();
    },
    receive(data) {
      if (!link.open) return;
      if (!waiting) {
        if (data.startsWith('{"type":"rtc"')) return link.signal?.(data);
        if (link.needFull && data.startsWith('{"type":"delta"')) return;
        if (data.startsWith('{"type":"frame"')) link.needFull=false;
        if (link.direct && battle(data) && !data.includes('"result":[')) return;
        return handlers.data(data);
      }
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
  if (typeof window !== "undefined") prepareDirect(link,r,sendRelay, data => handlers.data(data));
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
    : '已通过 Render 加入 · 对战优先直连';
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
  guardHandshake(ws,r);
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
// 网络切换时握手可能一直挂起，提前关闭触发原有的重试流程。
function guardHandshake(ws,r) {
  if (ws.readyState !== 0) return;
  const timer=setTimeout(() => {
    if (room===r && ws===r.relaySocket && ws.readyState===0) ws.close();
  }, 7500);
  const done=()=>clearTimeout(timer);
  ws.addEventListener('open',done,{once:true});
  ws.addEventListener('close',done,{once:true});
}
function guestRelay(r, failed, ws) {
  let link;
  try { ws ||= r.relaySocket=new WebSocket(roomGateway); } catch { return failed(); }
  guardHandshake(ws,r);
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
// 名单、开战、返房和信令始终走原 WebSocket。只有双方已进入对局后才切换战斗数据。
function prepareDirect(link, r, sendRelay, deliver) {
  if (!window.RTCPeerConnection || !link.open) return;
  let pc, channel, timer, stopped = false, offered = false;
  const candidates = [];
  const socket = link.dataChannel;
  const signal = data => {
    if (link.open && socket.readyState === 1) sendRelay(JSON.stringify({type:'rtc', ...data}));
  };
  const stop = (notify = true) => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    if (link.direct && !r.host) link.needFull = true;
    link.direct = false;
    link.dataChannel = socket;
    link.baseline = null;
    link.pendingPing = link.pingAt = link.rtt = link.averagePing = link.jitter = null;
    link.probes = [];
    if (notify) signal({back:true});
    pc?.close();
  };
  link.stopDirect = stop;
  link.startDirect = () => {
    if (stopped || !r.active || channel?.readyState !== 'open') return;
    if (!r.host) { try { channel.send('play'); } catch { stop(); } }
  };
  function activate() {
    if (link.direct || stopped) return;
    clearTimeout(timer);
    link.direct = true;
    link.dataChannel = channel;
    link.baseline = null;
    link.pendingPing = link.pingAt = link.rtt = link.averagePing = link.jitter = null;
    link.probes = [];
    link.directAt = performance.now();
  }
  function bind(dc) {
    if (channel || dc.label !== 'battle') return dc.close();
    channel = dc;
    dc.onclose = dc.onerror = () => stop();
    dc.onopen = () => {
      clearTimeout(timer);
      link.startDirect();
    };
    dc.onmessage = ({data}) => {
      if (stopped || room !== r || !r.active || typeof data !== 'string') return;
      if (r.host && data === 'play') {
        activate();
        return;
      }
      if (!r.host && !link.direct && data.startsWith('{"type":"frame"')) activate();
      if (!link.direct) return;
      link.directAt = performance.now();
      deliver(data);
    };
  }
  function init() {
    pc = new RTCPeerConnection({iceServers:[
      {urls:'stun:stun.cloudflare.com:3478'}, {urls:'stun:stun.l.google.com:19302'}
    ]});
    timer = setTimeout(() => stop(), 12000);
    pc.onicecandidate = ({candidate}) => { if (!stopped && candidate) signal({candidate}); };
    pc.onconnectionstatechange = () => {
      if (['failed','disconnected'].includes(pc.connectionState)) stop();
    };
  }
  async function receive(m) {
    if (stopped || (r.host && !r.links.has(link))) return;
    if (m.back) return stop(false);
    if (m.ready && r.host && !pc) {
      init();
      bind(pc.createDataChannel('battle',{ordered:true}));
      await pc.setLocalDescription(await pc.createOffer());
      signal({description:pc.localDescription});
    } else if (m.description && !offered) {
      if (m.description.type !== (r.host ? 'answer' : 'offer')) return;
      offered = true;
      if (!r.host) {
        init();
        pc.ondatachannel = e => bind(e.channel);
      }
      await pc.setRemoteDescription(m.description);
      for (const candidate of candidates) await pc.addIceCandidate(candidate);
      if (!r.host) {
        await pc.setLocalDescription(await pc.createAnswer());
        signal({description:pc.localDescription});
      }
    } else if (m.candidate) {
      if (pc?.remoteDescription) await pc.addIceCandidate(m.candidate);
      else if (candidates.length < 40) candidates.push(m.candidate);
    }
  }
  link.signal = raw => {
    if (raw.length > 4096) return;
    try { receive(JSON.parse(raw)).catch(() => stop()); } catch { stop(); }
  };
  link.beginRoute = () => {
    if (!r.host && !link.requested) {
      link.requested = true;
      signal({ready:true});
    }
    link.startDirect();
  };
  link.battleSend = data => {
    if (!link.direct) return sendRelay(data);
    try {
      if (channel.readyState === 'open' && data.length < 60000) return channel.send(data);
    } catch {}
    stop();
    // 切回后首帧必须完整，不能把缺失前序帧的差量应用到旧基准。
    if (!data.startsWith('{"type":"delta"')) sendRelay(data);
  };
}
