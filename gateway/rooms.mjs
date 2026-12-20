import WebSocket from './vendor/ws.cjs';

// 每个房主一条连接。服务器分配连接编号，席位和断线票据仍由房主校验。
export function relayRooms(server, origin) {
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
      const {code,role,token,resume}=JSON.parse(raw);
      if (typeof code!=='string' || !/^[A-Z2-9]{8}$/.test(code)) return ws.close(4000);
      const current=rooms.get(code);
      if (role==='host') {
        if (typeof token!=='string' || !/^[A-Z2-9]{32}$/.test(token)) return ws.close(4000);
        if (current && current.token!==token) return ws.close(4009);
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
        room=current;
        id=room.next++;
        room.clients.set(id,ws);
        send(ws,'ready');
        send(room.host,id+'|+'+(resume||''));
      } else return ws.close(4000);
      clearTimeout(timeout);
    }
    ws.on('message',(data,binary)=>{
      if (binary) return ws.close(4000);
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
        if (message==='-') client?.close();
        else if (message.startsWith('{')) send(client,message);
      } else {
        if (data.length>4096 || !raw.startsWith('{')) return ws.close(4000);
        if (room.clients.get(id)===ws) send(room.host,id+'|'+raw);
      }
    });
    ws.on('close',()=>{
      clearTimeout(timeout);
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
