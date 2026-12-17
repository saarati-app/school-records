'use strict';
const fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg');
const {serve,sessions}=require('./sequential-http.cjs');
const signing=require('./sequential-store.cjs'),student=require('./student-store.cjs');
const pages=['hani-portal','hani-sequential-ui','hani-attendance-ui','hani-teacher-followup','hani-parent-day','hani-messages','hani-student-history','hani-student-statistics','hani-timetable'];
const tables=['hani_sign_accounts','hani_sign_records','hani_sign_audit','hani_sign_parent_links','hani_sign_receipts','hani_sign_pdf_archive','hani_sign_credentials','hani_sign_sessions','hani_student_days','hani_student_events','hani_student_audit','hani_student_profiles','hani_class_timetable','hani_student_messages','hani_message_attachments','hani_absence_replies','hani_absence_reply_files'];
function assets(root=path.join(__dirname,'..')){const result=Object.create(null);for(const name of [...pages.flatMap(p=>[p+'.html',p+'.js']),'ink496.js','hani-qr.js'])result['/'+name]={type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,name))};result['/']=result['/hani-portal.html'];result['/hani-runtime.json']={type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify({mode:'central',legacyPreview:false}))};return result}
// Local-only legacy inspection: never serve legacy storage on a production origin.
function legacyAssets(root=path.join(__dirname,'..')){
 const result=Object.create(null);
 const scripts=['pako49','durable492','foundation','ink496','records-bridge27','signatures37','settings39','workflow44','ui49','storage50','records494','builder496','registry497','catalog4990','pdf4984','sync4986','layout4987','operations4991','daily4992','review4993','repair4995','resume4996','fix4997','ready4998','calendar5000','boot492'];
 for(const name of scripts)result['/'+name+'.js']={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,name+'.js'))};
 // Do not expose or contact the legacy cloud configuration.
 result['/portal-config.js']={type:'text/javascript; charset=utf-8',body:Buffer.from('window.SCHOOL_CLOUD={};')};
 for(const name of ['moe-logo4955.png','school-icon5000.png','manifest.webmanifest'])result['/'+name]={type:name.endsWith('.png')?'image/png':'application/manifest+json',body:fs.readFileSync(path.join(root,name))};
 // Serve only the catalog's fixed 38 pairs, never arbitrary paths or school archives.
 for(let i=1;i<=38;i++){
  const n=String(i).padStart(2,'0');
  for(const name of ['templates-v6/'+n+'.pdf','templates4985/identity-'+n+'.pdf']){
   const file=path.join(root,name),real=fs.realpathSync(file);
   if(real!==path.join(fs.realpathSync(root),name))throw Error('Unexpected legacy template path: '+name);
   const body=fs.readFileSync(real);
   if(body.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid legacy PDF: '+name);
   result['/'+name]={type:'application/pdf',body};
  }
 }
 result['/legacy-session-preview.js']={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,'server-development/legacy-session-preview.js'))};
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 if(!html.includes('</body>'))throw Error('Legacy body missing');
 result['/hani-runtime.json']={type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify({mode:'local-acceptance',legacyPreview:true}))};
 result['/legacy-v5.html']={type:'text/html; charset=utf-8',body:Buffer.from(html.replace('</body>','<script src="/legacy-session-preview.js"></script></body>'))};
 return result;
}
async function readiness(pool){const r=await pool.query('SELECT count(*)::int AS n FROM unnest($1::text[]) AS t(name) WHERE to_regclass(\'public.\'||t.name) IS NOT NULL',[tables]);if(r.rows[0].n!==tables.length)throw Error('Schema not ready')}
// Explicit opt-in for managed PostgreSQL: verify hostname and certificate, never downgrade.
function databaseOptions(env){
 const connectionString=env.HANI_DATABASE_URL;
 const options={connectionString,connectionTimeoutMillis:5000,query_timeout:5000,max:5,idleTimeoutMillis:10000};
 if(env.HANI_MANAGED_DATABASE==='1'){
  const u=new URL(connectionString);
  if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname)throw Error('Invalid managed database URL');
  for(const key of u.searchParams.keys())if(/^(ssl|sslmode|sslcert|sslkey|sslrootcert|sslnegotiation|uselibpqcompat)$/i.test(key))throw Error('Managed database TLS parameters must be configured separately');
  if(env.NODE_TLS_REJECT_UNAUTHORIZED==='0'||process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw Error('Unsafe TLS environment');
  options.ssl={rejectUnauthorized:true,...(env.HANI_DATABASE_CA?{ca:fs.readFileSync(env.HANI_DATABASE_CA,'utf8')}:{})};
 }
 return options;
}
async function start(env=process.env){if(!env.HANI_DATABASE_URL)throw Error('HANI_DATABASE_URL required');const local=env.HANI_LOCAL_ACCEPTANCE==='1';const legacy=env.HANI_LEGACY_PREVIEW==='1';const stage=env.HANI_LEGACY_STAGE==='1';const guard=env.HANI_GUARDED_PREVIEW==='1';if(guard&&(!local||!legacy))throw Error('Guarded preview requires local acceptance');if(stage&&(!local||!legacy))throw Error('Legacy staging requires local preview');if(legacy&&!local)throw Error('Legacy preview requires local acceptance');if(!local&&(!env.HANI_TLS_KEY||!env.HANI_TLS_CERT))throw Error('TLS key and certificate required');const port=Number(env.PORT||8443);if(!Number.isInteger(port)||port<(local?0:1)||port>65535)throw Error('Invalid port');const pool=new Pool(databaseOptions(env));pool.on('error',()=>{console.warn('Hani idle database connection lost; pool will reconnect on next request')});let server;try{await readiness(pool);if(stage){const q=await pool.query("SELECT to_regclass('public.hani_legacy_stage') AS t");if(!q.rows[0].t)throw Error('Legacy staging schema not ready')}const tls=local?undefined:{key:fs.readFileSync(env.HANI_TLS_KEY),cert:fs.readFileSync(env.HANI_TLS_CERT)};const publicAssets=assets(),previewAssets=legacy?legacyAssets():null;const protectedAssets=guard?new Set(Object.keys(previewAssets).filter(k=>!Object.hasOwn(publicAssets,k))):null;server=serve(signing.open(pool),sessions(pool),legacy?Object.assign(publicAssets,previewAssets):publicAssets,{protectedAssets,studentStore:student.open(pool),legacyStage:stage?require('./legacy-stage.cjs').open(pool):undefined,readiness:()=>readiness(pool),allowInsecureDevelopment:local,tls});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,local?'127.0.0.1':'0.0.0.0',resolve)});return {server,pool,close:async()=>{await new Promise(r=>server.close(r));await pool.end()}}}catch(e){await pool.end();throw e}}
if(require.main===module)start().then(({close})=>{console.log('Hani server listening');for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>close().then(()=>process.exit(0),()=>process.exit(1)))}).catch(()=>{console.error('Hani startup failed; check configuration and database schema');process.exitCode=1});
module.exports={assets,legacyAssets,readiness,start,databaseOptions};
