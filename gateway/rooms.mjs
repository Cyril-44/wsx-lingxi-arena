import WebSocket from './vendor/ws.cjs';

// 每个房主一条连接。服务器分配连接编号，席位和断线票据仍由房主校验。
export function relayRooms(server, origin, {maxPlayers=320, maxQueued=1024*1024}={}) {
  const presence = new Set();
  let pending;
  function broadcast() {
    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      const data = JSON.stringify({count:presence.size});
      for (const ws of presence) send(ws,data);
    }, 150);
  }
  // 给断线返房留出余量。只限制新加入，不踢出已有对局。
  function busy() {
    let queued = 0, players = 0;
    for (const room of rooms.values()) {
      if (!room.host) continue;
      players += 1 + room.clients.size;
      queued += room.host.bufferedAmount;
      for (const guest of room.clients.values()) queued += guest.bufferedAmount;
    }
    return players >= maxPlayers || queued >= maxQueued || hub.clients.size >= 360;
  }
  const rooms = new Map();
  const hub = new WebSocket.Server({ noServer:true, perMessageDeflate:false, maxPayload:192000 });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/rooms/v1' || req.headers.origin !== origin || hub.clients.size >= 400)
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, ws => hub.emit('connection', ws));
  });
  const pulse = setInterval(() => {
    for (const ws of hub.clients) {
      if (!ws.alive) ws.terminate();
      else { ws.alive=false; ws.ping(); }
    }
  }, 20000);
  pulse.unref();
  server.once('close', () => clearInterval(pulse));
  const send = (ws, data) => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 512000) return ws.terminate();
    ws.send(data);
  };
  hub.on('connection', ws => {
    let room, id, start=Date.now(), count=0, bytes=0;
    ws.alive=true;
    ws.on('pong', () => { ws.alive=true; });
    ws.on('error', () => ws.terminate());
    const timeout=setTimeout(()=>ws.terminate(),6000);
    function join(raw) {
      if (raw.length>256) return ws.close(4000);
      let {code,role,token,resume,match}=JSON.parse(raw);
      if (typeof code!=='string' || !/^[A-Z2-9]{8}$/.test(code)) return ws.close(4000);
      if (role==='presence') {
        if (hub.clients.size >= 360) return ws.close(4014);
        clearTimeout(timeout);
        presence.add(ws);
        return broadcast();
      }
      // 一次握手找到正在等人的房间，跳过已开局及等待房主重连的房间。
      if (match === true && role === 'host' && /^LXQ[STBY][A-Z]RA[A-Z]$/.test(code) && !resume) {
        if (busy()) return ws.close(4014);
        const letters='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const capacity=code[3]==='S' ? 8 : letters.indexOf(code[4])*(code[3]==='Y' ? 1 : 2);
        if (capacity<2 || capacity>10) return ws.close(4000);
        const codes=Array.from(letters, c=>code.slice(0,7)+c);
        const waiting=codes.find(key=>{
          const r=rooms.get(key);
          return r?.host?.readyState===WebSocket.OPEN && !r.started && r.clients.size+1<capacity;
        });
        code=waiting || codes.find(key=>!rooms.has(key));
        if (!code) return ws.close(4014);
        if (waiting) role='join';
        send(ws,role+'|'+code);
      }
      const current=rooms.get(code);
      if (role==='host') {
        if (typeof token!=='string' || !/^[A-Z2-9]{32}$/.test(token)) return ws.close(4000);
        if (current && current.token!==token) return ws.close(4009);
        if (!current && busy()) return ws.close(4014);
        if (!current && rooms.size>=200) return ws.close(4013);
        room=current || {code,token,clients:new Map(),next:1};
        clearTimeout(room.timer);
        const old=room.host;
        room.host=ws;
        rooms.set(code,room);
        if (old) {
          old.terminate();
          for (const client of room.clients.values()) client.terminate();
          room.clients.clear();
        }
        id=0;
        send(ws,'ready');
      } else if (role==='join') {
        if (!current?.host || current.host.readyState!==WebSocket.OPEN) return ws.close(4004);
        if (current.clients.size>=12) return ws.close(4013);
        if (resume!=null && (typeof resume!=='string'||!/^[A-Z2-9]{32}$/.test(resume))) return ws.close(4000);
        if (!resume && busy()) return ws.close(4014);
        room=current;
        id=room.next++;
        room.clients.set(id,ws);
        send(ws,'ready');
        send(room.host,id+'|+'+(resume||''));
      } else return ws.close(4000);
      clearTimeout(timeout);
    }
    ws.on('message',(data,binary)=>{
      if (binary || presence.has(ws)) return ws.close(4000);
      const now=Date.now();
      if (now-start>=1000) {start=now;count=bytes=0;}
      if (++count>(id===0?520:120) || (bytes+=data.length)>(id===0?3000000:65536))
        return ws.close(4013);
      const raw=data.toString();
      if (!room) {
        try { join(raw); } catch { ws.close(4000); }
        return;
      }
      if (id===0) {
        if (room.host!==ws) return;
        const split=raw.indexOf('|');
        if (split<1 || split>10) return ws.close(4000);
        const client=room.clients.get(Number(raw.slice(0,split)));
        const message=raw.slice(split+1);
        if (message.startsWith('{"type":"begin"') || message.startsWith('{"type":"resume"')) room.started=true;
        if (message==='-') client?.close();
        else if (message.startsWith('{')) send(client,message);
      } else {
        if (data.length>4096 || !raw.startsWith('{')) return ws.close(4000);
        if (room.clients.get(id)===ws) send(room.host,id+'|'+raw);
      }
    });
    ws.on('close',()=>{
      clearTimeout(timeout);
      if (presence.delete(ws)) return broadcast();
      if (!room) return;
      if (room.host===ws) {
        room.host=null;
        for (const client of room.clients.values()) client.close(4010);
        room.clients.clear();
        room.timer=setTimeout(()=>rooms.delete(room.code),180000);
        room.timer.unref();
      } else if (room.clients.get(id)===ws) {
        room.clients.delete(id);
        send(room.host,id+'|-');
      }
    });
  });
}
