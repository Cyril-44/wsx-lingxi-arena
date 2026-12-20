'use strict';
// 恢复仅使用本机对局和原有席位票据，不保存账号、私聊、头像或输入。
const returnPrefix = 'lx.return.' + protocolPrefix;
const returnMarker = returnPrefix + 'latest';
const validTicket = value => typeof value === 'string' && /^[A-Z2-9]{32}$/.test(value);
function packBattle(b) {
  const {me, fighters, shots, fields, play, castList, ai, grid, fx, special, structureHits, ...world} = b;
  // 只存对象编号，反序列化后重新绑定到唯一的英雄、营地或建筑。
  const projectile = ({f,...p}) => ({...p,ownerId:f.id});
  world.shots = shots.map(projectile);
  world.fields = fields.map(projectile);
  world.fighters = fighters.map(({profile, aim, farm, healPopup, ...f}) => ({
    ...f, aim:{x:aim.x,y:aim.y}, camp:b.camps.indexOf(farm),
  }));
  if (structureHits) world.structures = Array.from(structureHits, ([tower,{kind,hits}]) =>
    [b.towers.indexOf(tower),kind,[...hits]]);
  return world;
}
function unpackBattle(b, world) {
  const {fighters, shots, fields, structures, ...snapshot} = world;
  if (fighters.length !== b.fighters.length || b.mode !== snapshot.mode || !snapshot.online ||
      fighters.some((f,i) => f.id !== i || !validPower(f.p) || f.gear.length !== equipment.length))
    throw Error('无法载入这场战斗');
  Object.assign(b,snapshot,{fx:[],grid:null,special:null});
  const cards = onlineCards();
  b.fighters = fighters.map(({camp,...f}) => ({
    ...f, story:f.story || { visited:0, safe:0, actions:0, done:0 },
    farm:b.camps[camp] || null, profile:cards.find(c => c.p === f.p),
    shooting:false, sprint:false, interact:false, mx:0, my:0,
  }));
  b.me = b.fighters[0];
  const projectile = ({ownerId,...p}) => ({...p,f:b.fighters[ownerId]});
  b.shots = shots.map(projectile);
  b.fields = fields.map(projectile);
  if (structures) b.structureHits = new Map(structures.map(([i,kind,hits]) =>
    [b.towers[i],{kind,hits:new Map(hits)}]));
}
function deleteReturn(key) {
  if (!key?.startsWith(returnPrefix)) return;
  try {
    localStorage.removeItem(key);
    for (const store of [sessionStorage,localStorage])
      if (store.getItem(returnMarker) === key) store.removeItem(returnMarker);
  } catch {}
}
function saveReturn(r,force=false) {
  if (!r?.ready || !r.recoveryId || r.rejoining || (r.quick && !r.active) ||
      (!r.host && !validTicket(r.ticket)) || (r.active && (!match || match.rank))) return;
  const now = Date.now();
  if (!force && now < r.nextSave) return;
  r.nextSave = now + (r.host && r.active ? 1000 : 5000);
  try {
    const key = returnPrefix + r.recoveryId + '.' + r.slot;
    const record = {
      host:r.host, slot:r.slot, quick:r.quick, minimum:r.minimum, code:r.code, active:r.active,
      relayToken:r.relayToken, viaServer:r.viaServer,
      recoveryId:r.recoveryId, ticket:r.ticket, expires:now + holdMs, config:r.config,
    };
    if (r.host) {
      const tick = performance.now();
      record.guests = [];
      for (const [c,slot] of r.links)
        record.guests.push({ticket:c.ticket, slot, minimum:c.minimum, expires:record.expires});
      for (const [ticket,hold] of r.holds)
        record.guests.push({ticket,slot:hold.slot,minimum:hold.minimum,expires:now+hold.until-tick});
      if (!record.guests.length && !r.active) return deleteReturn(r.record);
      if (r.active) {
        record.world = packBattle(match);
        record.clock = clock;
      }
    }
    localStorage.setItem(key,JSON.stringify(record));
    if (r.record !== key || force) {
      localStorage.setItem(returnMarker,key);
      sessionStorage.setItem(returnMarker,key);
      if (r.record && r.record !== key) deleteReturn(r.record);
      r.record = key;
    }
  } catch {
    if (r.active && !r.warned) match.hint('无法保存返房进度，请保持页面打开',4);
    r.warned = true;
  }
}
function readReturn() {
  try {
    // 清理上次卡退且已超时的记录，不清除其他标签页仍在使用的房间。
    for (const key of Object.keys(localStorage)) {
      if (key === returnMarker || !key.startsWith(returnPrefix)) continue;
      try { if (!(JSON.parse(localStorage.getItem(key))?.expires > Date.now())) deleteReturn(key); }
      catch { deleteReturn(key); }
    }
    for (const store of [sessionStorage,localStorage]) {
      const key = store.getItem(returnMarker);
      if (!key?.startsWith(returnPrefix)) continue;
      const s = JSON.parse(localStorage.getItem(key));
      if (s && s.expires > Date.now() && validConfig(s.config) && s.config.online &&
          /^resume-[A-Z2-9]{16}$/.test(s.recoveryId) && s.config.seats[s.slot] &&
          (s.host ? s.slot===0 && Array.isArray(s.guests) : validTicket(s.ticket))) return {...s,record:key};
    }
  } catch {}
  return null;
}
function offerReturn() {
  const saved = readReturn();
  $('#returnGame').hidden = !saved;
  if (!saved || (location.hash.startsWith('#room=') && location.hash.slice(6)!==saved.code)) return false;
  let sameTab = false;
  try {
    sameTab = sessionStorage.getItem(returnMarker + '.returning') === saved.record;
    sessionStorage.removeItem(returnMarker + '.returning');
  } catch {}
  if (sameTab || performance.getEntriesByType('navigation')[0]?.type === 'reload' ||
      performance.navigation?.type === 1) return resumeGame(saved);
  state = 'room';
  show(saved.active ? '对局尚未结束' : '返回选人房间',
    '<p>' + modeTitle(saved.config.mode,saved.config.size) + ' · ' + (saved.host ? '房主' : 'P' + (saved.slot+1)) +
    '</p>' + button('returnGame',saved.host ? '恢复房间' : '回到原席位') + button('back','先回大厅','secondary'));
  return true;
}
// 已开战的房主只重开本房重连入口，绝不占用正在匹配的公共队列。
function resumeGame(saved=readReturn()) {
  if (!saved) {
    $('#returnGame').hidden=true;
    back();
    return false;
  }
  const {world, clock:timeLeft, guests, expires, ...data} = saved;
  const r = room = {...data, active:false, ready:true, stamp:0, waitSince:performance.now(),
    lastSeen:performance.now(), links:new Map(), holds:new Map(), inputs:{}};
  state='room';
  $('#returnGame').hidden=true;
  r.watch=setInterval(()=>watchRoom(r),2000);
  try {
    if (!r.host) {
      show('正在返回房间','<p id="netStatus" role="status"></p>'+button('back','退出重连','secondary'));
      reconnectSeat(r,expires-Date.now());
      return true;
    }
    if (saved.active) {
      r.active=true;
      start(r.config);
      unpackBattle(match,world);
      clock=timeLeft;
      refreshShop();
    }
    for (const guest of guests) {
      const {slot,ticket,minimum} = guest;
      if (!validTicket(ticket) || !slot || !r.config.seats[slot]) continue;
      if (r.active) {
        const f = match.fighters[slot];
        f.human=false;
        f.name='AI·'+abilityLabel(f.p);
      }
      r.config.seats[slot].away=true;
      r.holds.set(ticket,{slot,minimum,until:performance.now()+guest.expires-Date.now()});
    }
    if (!r.quick) hostRelay(r);
    openRecovery(r);
    if (r.active) match.hint('战局已恢复 · 等待队友重连',3);
    else {
      showSeats();
      if (window.Peer && window.RTCPeerConnection) reopenLobby(r);
    }
    saveReturn(r,true);
  } catch {
    deleteReturn(r.record);
    netFail('未能恢复这场对局，请重新建房。');
  }
  return true;
}
function reopenLobby(r) {
  if (r !== room || r.active) return;
  const retry = () => {
    if (r !== room || r.active) return;
    clearTimeout(r.reconnect);
    r.reconnect = setTimeout(() => {
      if (r !== room || r.active) return;
      r.peer?.destroy();
      reopenLobby(r);
    },2500);
  };
  try {
    const peer = r.peer = createPeer(protocolPrefix + r.code);
    peer.on('connection', c => {
      if (room !== r || c.serialization !== 'raw') c.close();
      else attach(c,r);
    });
    peer.on('error', () => { if (!peer.open) retry(); });
    peer.on('disconnected',retry);
  } catch { retry(); }
}
