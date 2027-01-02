'use strict';
// Separate, manager-authorized lab surface. The ordinary app, cookie names and
// API handlers remain untouched. Every simulator uses an independently authenticated
// session for one test account of this school, and reads/writes the same live records.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT='/clean-v5/portal-lab/',roles={t1:'teacher',t2:'teacher',t3:'teacher',t4:'teacher',parent:'parent',supervisor:'supervisor'};
const mockName=v=>typeof v==='string'&&/(?:وهم[يية]|تجريب[يية]|اختبار|(?:^|[\s_-])(?:demo|test|synthetic)(?:[\s_-]|$))/iu.test(v.trim());
function attach(server,{auth,pool,assets,env=process.env,loginNames=true,allowInsecure=false,ownerDashboard}){
 const originals=server.listeners('request');if(originals.length!==1)throw Error('Unexpected server request configuration');const base=originals[0],sessionSeconds=24*60*60;
 // The nonce is a path-scoped HttpOnly cookie, not an actor credential.
 // The actual actor session is registered only by successful auth.login and
 // checked in the normal DB session store, bound cryptographically to this
 // manager's current session and this specific pane. Neither restarting a
 // process nor reloading an iframe changes it. No password or raw actor token
 // is stored on the client. Manager expiry/revocation invalidates the pane.
 const cookieName=slot=>'hani_lab_nonce_'+slot;
 const paneToken=(managerToken,slot,nonce)=>crypto.createHmac('sha256',Buffer.from(managerToken,'hex')).update('hani-portal-lab-v1\0'+slot+'\0'+nonce).digest('hex');
 const cookie=(slot,nonce,clear=false)=>cookieName(slot)+'='+(clear?'':nonce)+'; Path='+ROOT+'pane/'+slot+'/; HttpOnly; SameSite=Strict; Max-Age='+(clear?0:sessionSeconds)+(allowInsecure?'':'; Secure');
 const value=(req,name)=>String(req.headers.cookie||'').match(new RegExp('(?:^|;\\s*)'+name+'=([^;]+)(?:;|$)'))?.[1];
 const send=(res,status,body,type='application/json; charset=utf-8')=>{res.statusCode=status;res.setHeader('Content-Type',type);res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow,noarchive');res.setHeader('X-Content-Type-Options','nosniff');res.end(type.startsWith('application/json')?JSON.stringify(body):body)};
 const fail=(res,status,message)=>send(res,status,{error:message});
 const files={'/clean-v5/portal-lab/':['index.html','text/html; charset=utf-8'],'/clean-v5/portal-lab/index.html':['index.html','text/html; charset=utf-8'],'/clean-v5/portal-lab/lab.css':['lab.css','text/css; charset=utf-8'],'/clean-v5/portal-lab/lab.js':['lab.js','application/javascript; charset=utf-8']};
 const previewApp=assets['/clean-v5/app.js'].body.toString('utf8');let js=previewApp;for(const [a,b] of [["const ROOT='/clean-v5/', API='/api/signing/';","const LAB_PREFIX=(location.pathname.match(/^\\/clean-v5\\/portal-lab\\/pane\\/[a-z0-9]+/)||[])[0];if(!LAB_PREFIX)throw Error('Lab pane missing');const ROOT=LAB_PREFIX+'/clean-v5/', API='/api/signing/';"],["fetch(u,{method,credentials:","fetch(LAB_PREFIX+u.pathname+u.search,{method,credentials:"],["credentials:'omit'","credentials:'same-origin'"],["p.value='';await verifySession(false,true);","p.value='';if(sessionCheck)await sessionCheck.catch(()=>{});await verifySession(false,true);"],["async function workerRegistration(){","async function workerRegistration(){throw Error('إشعارات شاشة القفل غير مفعلة داخل المختبر.');"]]){if(!js.includes(a))throw Error('Lab client adaptation not applicable: '+a);js=js.replaceAll(a,b)}
 const checkName=async(manager,actor)=>{
  if(actor.school!==manager.school||actor.role==='manager')return false;
  if(actor.role==='teacher'){const q=await pool.query("SELECT s.value->>'name' AS name FROM hani_staff_account_bindings b JOIN hani_legacy_stage l ON l.school=b.school CROSS JOIN LATERAL jsonb_array_elements(COALESCE(l.payload->'staff','[]'::jsonb)) s(value) WHERE b.school=$1 AND b.account=$2 AND s.value->>'id'=b.source_staff_id",[manager.school,actor.id]);return q.rowCount===1&&mockName(q.rows[0].name);}
  if(actor.role==='parent'){const q=await pool.query('SELECT p.name FROM hani_sign_parent_links l JOIN hani_student_profiles p ON p.student=l.student AND p.school=l.school WHERE l.parent=$1 AND l.school=$2',[actor.id,manager.school]);return q.rowCount>0&&q.rows.every(x=>mockName(x.name));}
  return actor.role==='supervisor'&&/^supervisor-shared-[a-f0-9]{24}$/.test(actor.id);
 };
 async function body(req){let n=0,parts=[];for await(const c of req){n+=c.length;if(n>4096)throw Object.assign(Error('طلب غير صالح'),{status:413});parts.push(c)}let b;try{b=JSON.parse(Buffer.concat(parts))}catch{throw Object.assign(Error('طلب غير صالح'),{status:400})}if(!b||typeof b!=='object'||Array.isArray(b))throw Object.assign(Error('طلب غير صالح'),{status:400});return b;}
 async function lab(req,res){let parsed;try{parsed=new URL(req.url,'http://localhost')}catch{return base(req,res)}const p=parsed.pathname;
  // An accidental unscoped API call from a lab frame must never inherit the normal manager cookie.
  if(!p.startsWith(ROOT)){if(p.startsWith('/api/signing/')&&typeof req.headers.referer==='string'){try{if(new URL(req.headers.referer).pathname.startsWith(ROOT+'pane/'))return fail(res,403,'يلزم استخدام جلسة المحاكي.')}catch{}}return base(req,res)}
  try{
   if(!allowInsecure&&!req.socket.encrypted)return fail(res,403,'الاتصال الآمن مطلوب.');
   const managerToken=value(req,'hani_session_manager');let manager;try{manager=await auth.profile(await auth.verify(managerToken));}catch{return fail(res,401,'سجل دخول المدير أولًا من منظومتك المدرسية.');}if(manager.role!=='manager')return fail(res,403,'المختبر مخصص لمدير المدرسة.');if(ownerDashboard?.needsActivation&&await ownerDashboard.needsActivation(manager))return fail(res,428,'أكمل تفعيل حساب المدير أولًا.');
   const file=files[p];if(file&&req.method==='GET'){res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");res.setHeader('Referrer-Policy','same-origin');return send(res,200,fs.readFileSync(path.join(__dirname,'portal-lab-static',file[0])),file[1]);}
   const match=p.match(/^\/clean-v5\/portal-lab\/pane\/(t[1-4]|parent|supervisor)(\/.*)$/);if(!match)return fail(res,404,'صفحة غير موجودة');const [,slot,inner]=match,role=roles[slot],prefix=ROOT+'pane/'+slot;
   if(!(/^\/clean-v5\/[a-zA-Z0-9_.-]+$/.test(inner)||/^\/clean-v5\/fonts\/(?:NotoNaskhArabic-(?:Regular|Bold)\.ttf|OFL\.txt)$/.test(inner)||inner.startsWith('/api/signing/')||inner.startsWith('/hani-guides/')))return fail(res,404,'مسار غير متاح');
   if(inner==='/clean-v5/landing.html'&&req.method==='GET'){res.writeHead(303,{Location:prefix+'/clean-v5/index.html?role='+role});return res.end();}
   if(inner==='/clean-v5/worker.js'||/^\/api\/signing\/(?:push\/|multi-login|login$|account-recovery|owner-project|project-owner|change-password|password)/.test(inner))return fail(res,403,'هذا الإجراء غير متاح في المحاكي.');
   const roleHeader=req.headers['x-hani-role'];if(roleHeader&&roleHeader!==role)return fail(res,403,'الحساب لا يطابق المحاكي.');
   if(!['GET','HEAD'].includes(req.method)&&(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return fail(res,403,'طلب من خارج المختبر');
   const nonce=value(req,cookieName(slot));let token=null;let a=null;
   if(/^[0-9a-f]{64}$/.test(nonce||'')&&inner.startsWith('/api/signing/')){
    const candidate=paneToken(managerToken,slot,nonce);
    try{const actor=await auth.profile(await auth.verify(candidate));if(actor.role===role&&await checkName(manager,actor)){a=actor;token=candidate;}}
    catch(e){if(e.status!==401&&e.status!==403)throw e;}
   }
   if(inner==='/api/signing/role-login'&&req.method==='POST'){
    if(req.headers['x-hani-clean-client']!=='1'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return fail(res,403,'استخدم شاشة الدخول الحالية.');
    const b=await body(req);if(b.expectedRole!==role||(role==='supervisor'&&(!/^supervisor-shared-[a-f0-9]{24}$/.test(b.account||'')||!(/^[a-f0-9]{64}$/).test(b.password||''))))return fail(res,403,'هذه البوابة تستخدم باركود المشرف فقط.');
    const nextNonce=crypto.randomBytes(32).toString('hex');let issued;try{issued=await auth.login(b.account,b.password,loginNames,paneToken(managerToken,slot,nextNonce));const actor=await auth.profile(await auth.verify(issued));if(actor.role!==role||!await checkName(manager,actor)){await auth.revoke(issued);return fail(res,403,'المختبر للحسابات الوهمية أو التجريبية التابعة لمدرستك فقط.');}if(token&&token!==issued)await auth.revoke(token);res.setHeader('Set-Cookie',cookie(slot,nextNonce));return send(res,200,{ok:true,role});}catch(e){if(issued)await auth.revoke(issued).catch(()=>{});return fail(res,e.status===429?429:401,'تحقق من اسم المستخدم وكلمة المرور أو باركود المشرف.');}
   }
   if(inner==='/api/signing/role-logout'&&req.method==='POST'){if(token)await auth.revoke(token);res.setHeader('Set-Cookie',cookie(slot,'',true));return send(res,200,{ok:true});}
   if(inner.startsWith('/api/signing/')&&!a)return fail(res,401,'سجل دخول الحساب التجريبي في هذه الشاشة.');
   if(a&&req.headers['x-hani-expected-account']&&req.headers['x-hani-expected-account']!==a.id)return fail(res,409,'تغير حساب المحاكي.');
   // Assets are derived from the same released V5 files; only the prefix and frame policy differ.
   if(inner==='/clean-v5/app.js'&&req.method==='GET'){const asset=assets[inner],bound=asset.cleanRelease;if(!require('./clean-v5-assets.cjs').staticReleaseMatches(asset,inner,parsed.searchParams))return fail(res,409,'تغير الإصدار المنشور؛ أعد فتح التطبيق');res.setHeader('X-Hani-Clean-Release',bound||'');res.setHeader('X-Hani-Clean-Static','1');return send(res,200,js,'application/javascript; charset=utf-8');}
   if(inner==='/clean-v5/index.html'&&req.method==='GET'){
    if(parsed.searchParams.get('role')!==role){res.writeHead(303,{Location:prefix+'/clean-v5/index.html?role='+role});return res.end();}
    // Keep the exact role UI and release label. Only its entry assets are namespaced.
    const html=assets[inner].body.toString('utf8').replaceAll('/clean-v5/app.css',prefix+'/clean-v5/app.css').replaceAll('/clean-v5/app.js',prefix+'/clean-v5/app.js');res.setHeader('X-Frame-Options','SAMEORIGIN');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' https://iencontent.ien.edu.sa; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'; frame-src 'none'");return send(res,200,html,'text/html; charset=utf-8');}
   // The original server receives only the pane's verified role cookie; never the manager's or another pane's.
   req.headers.cookie=token?'hani_session_'+role+'='+token:'';delete req.headers.authorization;req.headers['x-hani-role']=role;req.url=inner+parsed.search;const set=res.setHeader.bind(res);res.setHeader=(n,v)=>String(n).toLowerCase()==='set-cookie'?res:set(n,v);return base(req,res);
  }catch(e){if(!res.headersSent)return fail(res,e.status||500,e.status&&/[\u0600-\u06ff]/.test(e.message)?e.message:'تعذر فتح المحاكي.');res.end();}
 }
 server.removeListener('request',base);server.on('request',(req,res)=>void lab(req,res));return server;
}
module.exports={attach,mockName};
