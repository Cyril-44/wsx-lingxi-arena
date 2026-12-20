const game = 'https://tpbl543.github.io';
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
const digest = async s => hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
async function verifyKey(key, salt) {
  const base = await crypto.subtle.importKey('raw',encoder.encode(key),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:encoder.encode(salt)},base,256));
}
function equal(a,b) {
  let n=a.length ^ b.length;
  for(let i=0;i<a.length;i++) n |= a.charCodeAt(i)^b.charCodeAt(i);
  return n===0;
}
const headers = {
  'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer', 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const cors = {'Access-Control-Allow-Origin':game,'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'86400'};
const json=(v,status=200)=>Response.json(v,{status,headers:{...headers,...cors}});
const fail=(message,status=400)=>json({error:message},status);
const html=body=>new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>灵犀竞技场 · 账号管理</title><style>body{background:#0c0f20;color:#f1f5ff;font:16px/1.7 system-ui;margin:10vh auto;padding:0 20px;max-width:680px}h1{border-left:6px solid #daff36;padding-left:14px}a,button{display:inline-block;color:#101528;background:#daff36;border:none;border-radius:6px;padding:9px 16px;cursor:pointer;text-decoration:none;font-weight:bold}article{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #374060;padding:10px 0}small{color:#86e2ff}button[disabled]{opacity:.6}</style><body><small>灵犀宇宙　/　竞技场</small>'+body+'</body></html>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
const adminPage=`<h1>全站账号管理</h1><p>请核对本人身份，私下交付重置码。重置码 15 分钟内有效，仅可使用一次。</p><main></main><p id="status"></p><button id="more">加载更多</button>　<a href="/signout-with-chatgpt?return_to=/">退出管理</a>
<script>
let cursor=0;
const more=document.querySelector('#more'),msg=document.querySelector('#status');
async function call(data) {
 const res=await fetch('/admin/players',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 if(!res.ok)throw Error('操作失败，请重新登录或稍后再试');
 return res.json();
}
async function load(){
 more.disabled=true;
 try{
 const {players}=await call({cursor});
 for(const p of players){
  cursor=p.id;
  const row=document.createElement('article'),b=document.createElement('button');
  row.textContent='#'+p.id+'　'+p.name;
  const label=()=>b.textContent=p.disabled?'恢复':'停用';label();
  b.onclick=async()=>{if(!confirm(b.textContent+'账号 '+p.name+'？'))return;
   b.disabled=true;
   try{await call({id:p.id,disabled:1-p.disabled});p.disabled=1-p.disabled;reset.disabled=!!p.disabled;label();msg.textContent='已更新 '+p.name}
   catch(e){msg.textContent=e.message}finally{b.disabled=false}};
  const reset=document.createElement('button');
  reset.textContent='重置密码';reset.disabled=!!p.disabled;
  reset.onclick=async()=>{
   if(!confirm('为 '+p.name+' 生成临时重置码？旧临时码将失效。'))return;
   reset.disabled=true;
   try{const {code}=await call({id:p.id,issue:true});prompt('请私下交给 '+p.name+'，15 分钟内在游戏的忘记密码页面使用',code);}
   catch(e){msg.textContent=e.message}finally{reset.disabled=!!p.disabled}
  };
  if(!p.manager)row.append(b);
  row.append(reset);document.querySelector('main').append(row);
 }
 more.hidden=players.length<50;
 if(!cursor)msg.textContent='还没有玩家注册。';
 }catch(e){msg.textContent=e.message}finally{more.disabled=false}
}
more.onclick=load;load();
</script>`;
const within=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const newCode=()=>crypto.randomUUID().replaceAll('-','').toUpperCase();
function isManager(env, player) {
  return String(player.id)===env.ADMIN_PLAYER_ID && player.name===env.ADMIN_PLAYER_NAME;
}
async function manage(env, body, owner=false) {
  const db=env.DB;
  if (body.id!==undefined) {
    if (!within(body.id,Number.MAX_SAFE_INTEGER)) return fail('无效编号');
    const target=await db.prepare('SELECT id,name,disabled FROM players WHERE id=?').bind(body.id).first();
    if (!target) return fail('找不到账号',404);
    if (isManager(env,target) && (!owner || !body.issue)) return fail('管理员账号受保护',403);
    if (body.issue===true) {
      if (target.disabled) return fail('请先恢复账号');
      const code=newCode(), until=Date.now()+15*60000;
      await db.prepare('UPDATE players SET reset_hash=?,reset_until=? WHERE id=? AND disabled=0')
        .bind(await digest(code),until,target.id).run();
      return json({code,until});
    }
    if (!within(body.disabled,1)) return fail('无效请求');
    await db.prepare('UPDATE players SET disabled=?,reset_hash=NULL,reset_until=NULL WHERE id=?')
      .bind(body.disabled,target.id).run();
    return json({ok:true});
  }
  if (!within(body.cursor,Number.MAX_SAFE_INTEGER)) return fail('无效请求');
  const {results}=await db.prepare('SELECT id,name,disabled FROM players WHERE id>? ORDER BY id LIMIT 50').bind(body.cursor).all();
  return json({players:results.map(p=>isManager(env,p)?{...p,manager:true}:p)});
}
async function handle(req,env){
 const url=new URL(req.url),path=url.pathname, origin=req.headers.get('Origin'), db=env.DB;
 const admin=!!env.ADMIN_EMAIL && req.headers.get('oai-authenticated-user-email')?.toLowerCase()===env.ADMIN_EMAIL.toLowerCase() && !!req.headers.get('oai-authenticated-user-id');
 if(req.method==='GET' && path==='/')return html('<h1>账号与比赛记录</h1><p>在游戏中点「游客 · 账号」注册、登录并查看个人战绩。</p><a href="'+game+'/lingxi-arena/gh-pages/">进入游戏</a>　<a href="/admin">管理入口</a>');
 if(req.method==='GET' && path==='/admin')return html(admin ? adminPage : '<h1>管理员登录</h1><p>仅绑定的站点所有者可管理账号。普通玩家请在游戏内登录。</p><a href="/signin-with-chatgpt?return_to=/admin">使用 ChatGPT 登录</a>');
 if(req.method==='OPTIONS' && path==='/profile')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST'||!['/profile','/admin/players'].includes(path))return fail('无效地址',404);
 if(path==='/admin/players' ? (!admin || origin!==url.origin) : origin!==game)return fail('没有访问权限',403);
 if(Number(req.headers.get('content-length'))>2400)return fail('请求过长',413);
 let body;
 try{const raw=await req.text();if(raw.length>2400)return fail('请求过长',413);body=JSON.parse(raw)}catch{return fail('格式错误')}
 if(!body || typeof body!=='object')return fail('无效请求');
 if(path==='/admin/players')return manage(env,body,true);
 const {name,key,action,record:r,cursor=0}=body;
 if(typeof name!=='string'||!(/^[一-鿿a-zA-Z0-9]{2,12}$/).test(name)||typeof key!=='string'||!(/^[a-f0-9]{64}$/).test(key)||
    !['register','history','save','manage','recovery','reset','change'].includes(action)||!within(cursor,Number.MAX_SAFE_INTEGER))return fail('请检查昵称、密码和操作');
 const time=Date.now(), period=Math.floor(time/60000);
 const bucket=await digest(period+':'+(req.headers.get('CF-Connecting-IP')||'shared')+':'+(action==='register'?'signup':name.toLowerCase()));
 const hits=await db.prepare('INSERT INTO throttle(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(bucket,time+120000).first();
 if(hits.count>(action==='register'?60:45))return fail('操作频繁，请一分钟后重试',429);
 if(hits.count===1)await db.prepare('DELETE FROM throttle WHERE key IN (SELECT key FROM throttle WHERE expires<? LIMIT 200)').bind(time).run();
 let recovery;
 if(action==='register'){
  recovery=newCode();
  const salt=crypto.randomUUID(),proof=await verifyKey(key,salt);
  const added=await db.prepare('INSERT INTO players(name,salt,verifier,created,recovery_hash) VALUES(?,?,?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id').bind(name,salt,proof,time,await digest(recovery)).first();
  if(!added)return fail('昵称已被注册，请更换昵称或登录',409);
 }
 let player=await db.prepare('SELECT * FROM players WHERE name=?').bind(name).first();
 if(action==='reset'||action==='change'){
  const next=action==='reset'?key:body.nextKey;
  if(typeof next!=='string'||!/^[a-f0-9]{64}$/.test(next))return fail('无效的新密码');
  const salt=crypto.randomUUID(), proof=await verifyKey(next,salt);
  recovery=newCode();
  const nextHash=await digest(recovery);
  let condition,values;
  if(action==='reset'){
   const code=typeof body.code==='string'?body.code.replace(/[-\s]/g,'').toUpperCase():'';
   if(!/^[A-F0-9]{32}$/.test(code))return fail('请输入完整的找回码或临时重置码');
   const hash=await digest(code);
   condition='(recovery_hash=? OR (reset_hash=? AND reset_until>?))';
   values=[hash,hash,Date.now()];
  }else{
   const previous=await verifyKey(key,player?.salt||crypto.randomUUID());
   if(!player||!equal(previous,player.verifier)||player.disabled)return fail('当前密码不正确或账号已停用',401);
   if(next===key)return fail('新密码不能和原密码相同');
   condition='verifier=?';
   values=[player.verifier];
  }
  // The check and consumption must be atomic even on simultaneous submissions.
  player=await db.prepare('UPDATE players SET salt=?,verifier=?,recovery_hash=?,reset_hash=NULL,reset_until=NULL WHERE name=? AND disabled=0 AND '+condition+' RETURNING *')
    .bind(salt,proof,nextHash,name,...values).first();
  if(!player)return fail('找回码无效、已使用或已过期，或账号已停用',401);
 }else{
  const proof=await verifyKey(key,player?.salt||crypto.randomUUID());
  if(!player||!equal(proof,player.verifier)||player.disabled)return fail('昵称或密码不正确，或账号已停用',401);
 }
 const id=player.id, manager=isManager(env,player);
 if(action==='manage')return manager?manage(env,body):fail('需要管理员权限',403);
 if(action==='recovery'){
  const code=newCode();
  const changed=await db.prepare('UPDATE players SET recovery_hash=? WHERE id=? AND disabled=0 AND verifier=? RETURNING id')
    .bind(await digest(code),id,player.verifier).first();
  return changed?json({recovery:code}):fail('请重新登录',401);
 }
 if(action==='save'){
  if(!r ||typeof r.uuid!=='string'||!/^[0-9a-f]{32}$/.test(r.uuid)||!['bomb','tower','solo'].includes(r.mode)||
    !within(r.arena,7)||!within(r.power,20)||!within(r.rank,10)||r.rank===0||!within(r.played,time+86400000)||
    !['kills','deaths','assists','damage'].every(k=>within(r[k],1e8))||
    !within(r.silver??0,1)||!within(r.siege??0,100000)||!within(r.towers??0,6)||
    !['online','won','mvp'].every(k=>within(r[k],1)))return fail('比赛数据无效');
  await db.prepare('INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(player,uuid) DO NOTHING')
   .bind(id,r.uuid,r.played,r.mode,r.arena,r.power,r.online,r.won,r.mvp,r.kills,r.deaths,r.assists,r.damage,r.rank,+!!(r.silver&&!r.won),r.siege??0,r.towers??0).run();
  return json({ok:true});
 }
 const stats=await db.prepare('SELECT count(*) games,coalesce(sum(won),0) wins,coalesce(sum(won AND mvp),0) mvp, coalesce(sum(NOT won AND (mvp OR silver)),0) silver FROM matches WHERE player=?').bind(id).first();
 const {results}=await db.prepare('SELECT id,played,mode,arena,power,online,won,(won AND mvp) AS mvp,(NOT won AND (mvp OR silver)) AS silver,siege,towers,kills,deaths,assists,damage,rank FROM matches WHERE player=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT 21').bind(id,cursor,cursor).all();
 return json({name:player.name,manager,recovery,...stats,more:results.length>20,history:results.slice(0,20)});
}
export default { async fetch(req,env){try{return await handle(req,env)}catch{return fail('战绩服务繁忙，请稍后重试',503)}} };
