'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Pool}=require('pg');
const {bootstrap,release}=require('./seed.cjs');
const {serve}=require('../server-development/sequential-http.cjs');
const ttl=12*60*60*1000, key=process.env.LAB_ACCESS_CODE;
if(!key||key.length<32)throw Error('A private lab access code is required');
const dbUrl=process.env.LAB_DATABASE_URL||'postgresql://node@127.0.0.1:5433/hani_portal_lab';const db=new URL(dbUrl);if(!['127.0.0.1','localhost','postgres'].includes(db.hostname)||db.pathname!=='/hani_portal_lab')throw Error('Refusing any non-isolated database');
const dbPool=new Pool({connectionString:dbUrl,max:5});
const random=()=>crypto.randomBytes(32).toString('hex'),equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const sessions=new Map();const loginHTML='<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مختبر البوابات – الدخول</title><link rel="stylesheet" href="/lab-ui.css"><body><main><div class="welcome"><span class="logo">م</span><div><h1>مختبر البوابات</h1><p>دخول خاص بمدير المدرسة · بيانات تجريبية فقط</p></div></div><section class="panel" style="margin:20px auto;max-width:460px"><form id="unlock"><label for="code">رمز دخول المختبر</label><input id="code" type="password" autocomplete="off" required style="width:100%;padding:12px;border:1px solid #bfddd0;border-radius:10px;margin:12px 0;font-size:18px"><button class="safe" type="submit">دخول المختبر</button><p id="result"></p></form></section></main><script src="/unlock.js" defer></script></body></html>';
const loginJS="const form=document.getElementById('unlock'),input=document.getElementById('code'),out=document.getElementById('result');let k=new URLSearchParams(location.hash.slice(1)).get('code');history.replaceState(null,'',location.pathname);async function enter(code){out.textContent='جارٍ الدخول…';try{const r=await fetch('/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});if(!r.ok)throw Error();location.replace('/')}catch{out.textContent='الرمز غير صحيح أو انتهت الجلسة.'}}form.onsubmit=e=>{e.preventDefault();enter(input.value)};if(k)enter(k);";
const send=(res,status,type,body)=>{res.writeHead(status,{'content-type':type});res.end(body)};const err=(res,n=403)=>send(res,n,'application/json; charset=utf-8',JSON.stringify({error:'هذا المسار غير متاح في المختبر.'}));
const content=(file)=>fs.readFileSync(path.join(__dirname,file));
async function start(){
 const state=await bootstrap(dbPool),{auth,roster,assets,records,options}=state;
 // The sole laboratory-specific client change is a per-frame path prefix. The exact production components and request/response logic are otherwise kept.
 const js=assets['/clean-v5/app.js'];let src=js.body.toString('utf8'); const edits=[
 ["const ROOT='/clean-v5/', API='/api/signing/';", "const LAB_PREFIX=(location.pathname.match(/^\\/lab\\/[a-z0-9]+/)||[])[0];if(!LAB_PREFIX)throw Error('Lab pane missing');const ROOT=LAB_PREFIX+'/clean-v5/', API='/api/signing/';"],
 ["fetch(u,{method,credentials:","fetch(LAB_PREFIX+u.pathname+u.search,{method,credentials:"],
 ["credentials:'omit'","credentials:'same-origin'"],
 ["async function workerRegistration(){","async function workerRegistration(){throw Error('إشعارات شاشة القفل غير مفعلة داخل المختبر.');"] ];
 for(const [a,b] of edits){if(!src.includes(a))throw Error('Missing exact V5.54 lab adaptation: '+a);src=src.replaceAll(a,b);}js.body=Buffer.from(src);
 const actual=serve(records,auth,assets,options).listeners('request')[0];
 const attempts=new Map();
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow,noarchive');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','SAMEORIGIN');
  const url=new URL(req.url,'http://lab.invalid'),p=url.pathname;const secure=process.env.LAB_TEST_INSECURE!=='1';
  try{
   if(p==='/healthz')return send(res,200,'application/json','{"ok":true,"lab":true}');
   if(p==='/robots.txt')return send(res,200,'text/plain','User-agent: *\nDisallow: /\n');
   if(p==='/lab-ui.css')return send(res,200,'text/css; charset=utf-8',content('lab-ui.css'));
   if(p==='/unlock.js')return send(res,200,'application/javascript; charset=utf-8',loginJS);
   if(p==='/unlock'&&req.method==='POST'){
    if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return err(res);
    // Limit guesses without storing secrets in logs or in browser storage.
    const ip=req.socket.remoteAddress,now=Date.now(),previous=attempts.get(ip)||{n:0,at:now};if(now-previous.at>60_000){previous.n=0;previous.at=now}if(previous.n++>=12)return err(res,429);attempts.set(ip,previous);
    let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>4096)return err(res,413);chunks.push(c)}let received;try{received=JSON.parse(Buffer.concat(chunks)).code;}catch{return err(res,400)}if(typeof received!=='string'||!equal(received,key))return err(res,401);
    for(const [id,x] of sessions)if(x.until<=now)sessions.delete(id);const sid=random();sessions.set(sid,{until:now+ttl,tokens:new Map()});res.setHeader('Set-Cookie','lab_session='+sid+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200'+(secure?'; Secure':''));return send(res,200,'application/json','{"ok":true}');
   }
   const sid=(req.headers.cookie||'').match(/(?:^|;\s*)lab_session=([a-f0-9]{64})(?:;|$)/)?.[1],session=sid&&sessions.get(sid);const permitted=session&&session.until>Date.now();
   if(p==='/'||p==='/index.html')return send(res,200,'text/html; charset=utf-8',permitted?content('hub.html'):loginHTML);
   if(!permitted)return err(res,401);
   if(p==='/lab-ui.js')return send(res,200,'application/javascript; charset=utf-8',content('lab-ui.js'));
   const match=p.match(/^\/lab\/(manager|t1|t2|t3|t4|parent|supervisor)(\/.*)$/);
   if(!match){if(req.method==='GET'&&(p.startsWith('/clean-v5/')||p.startsWith('/hani-pdf-engine/')||p.startsWith('/hani-guides/')||p.startsWith('/hani-push-icon'))&&!p.endsWith('index.html')&&!p.endsWith('worker.js')){req.headers.cookie='';delete req.headers.authorization;return actual(req,res);}return err(res,404);}
   const [,slot,inner]=match,actor=roster[slot];
   if(!actor||!(/^\/clean-v5\/[a-zA-Z0-9_.-]+$/.test(inner)||inner.startsWith('/api/signing/')||inner.startsWith('/hani-guides/')))return err(res,404);
   if(inner==='/clean-v5/worker.js'||/^\/api\/signing\/(?:push\/|role-login|role-logout|account-recovery|owner-project)/.test(inner))return err(res,403);
   if(inner.startsWith('/api/signing/')){
    if(req.headers['x-hani-role']&&req.headers['x-hani-role']!==actor.role)return err(res,403);
    if(req.headers['x-hani-expected-account']&&req.headers['x-hani-expected-account']!==actor.id)return err(res,403);
    if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return err(res,403);
   }
   let token=session.tokens.get(slot);if(!token){token=auth.issue(actor.id,ttl);session.tokens.set(slot,token);} token=await token;
   req.headers.cookie='hani_session_'+actor.role+'='+token;delete req.headers.authorization;req.headers['x-hani-role']=actor.role;req.url=inner+url.search;
   // Scope the one framing exception to the lab gateway. No production security header is changed.
   const set=res.setHeader.bind(res);res.setHeader=(name,value)=>{if(String(name).toLowerCase()==='content-security-policy'&&inner==='/clean-v5/index.html')value=String(value).replace(/frame-ancestors 'none'/g,"frame-ancestors 'self'");if(String(name).toLowerCase()==='set-cookie')return res; if(String(name).toLowerCase()==='location'&&String(value).startsWith('/clean-v5/'))value='/lab/'+slot+value;return set(name,value)};
   return actual(req,res);
  }catch(e){console.error('LAB_GATEWAY_ERROR',e?.message);if(!res.headersSent)err(res,500);else res.end();}
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(Number(process.env.PORT||10000),'0.0.0.0',r)});console.log('PORTAL_LAB_READY '+release);return {server,pool:dbPool};
}
if(require.main===module)start().catch(e=>{console.error('Portal lab failed:',e.message);process.exit(1)});
