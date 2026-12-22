'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto'),{Pool}=require('pg');
const dsn=process.env.HANI_SCHOOL_FEATURES_TEST_DB,root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const schema=['schema.sql','sessions.sql','student-schema.sql','legacy-stage.sql','account-login-name.sql','account-recovery.sql','account-recovery-rate.sql','staff-account-binding.sql','daily-device.sql','student-period-workflow.sql','student-period-replay.sql'].map(x=>'server-development/'+x).concat(['drafts/staff-reconciliation/hodoor-schema.sql','drafts/staff-reconciliation/staff-evidence-schema.sql','server-development/migrations/project-owner-grant.sql']);
const names=async p=>(await p.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename);
async function hashes(p,tables){const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');const out={};for(const t of tables){assert.match(t,/^[a-z_]+$/);out[t]={rows:hash((await p.query('SELECT row_to_json(t)::text AS row FROM public.'+t+' t ORDER BY row_to_json(t)::text')).rows),schema:hash((await p.query("SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position",[t])).rows)}}return out}
async function migrate(p){const c=await p.connect();try{await c.query('BEGIN');await c.query(read('server-development/school-notices.sql'));await c.query(read('server-development/teacher-portfolio.sql'));await c.query('GRANT SELECT, INSERT, UPDATE ON public.hani_school_notices TO hani; GRANT SELECT, INSERT ON public.hani_teacher_portfolio_evidence TO hani');await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
test('additive migration 35->37 and three role-scoped HTTP modules',{skip:!dsn},async()=>{
 const u=new URL(dsn);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.pathname,'/hani_school_features');const source=new Pool({connectionString:dsn});const ownerUrl=new URL(dsn);ownerUrl.pathname='/postgres';const admin=new Pool({connectionString:ownerUrl.href});let clone,app,server;
 try{
  assert.deepEqual(await names(source),[],'dedicated empty database only');
  await admin.query('CREATE ROLE hani LOGIN');
  for(const file of schema)await source.query(read(file));
  const tables=await names(source);assert.equal(tables.length,35);
  await source.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('manager','hani-acceptance-synthetic','manager'),('teacher','hani-acceptance-synthetic','teacher'),('other','hani-acceptance-synthetic','teacher'),('parent','hani-acceptance-synthetic','parent'),('supervisor','hani-acceptance-synthetic','supervisor'),('foreign-manager','foreign','manager')");
  await source.query("INSERT INTO hani_project_owner_grant(account,school,enabled) VALUES('manager','hani-acceptance-synthetic',true)");
  await source.query('GRANT SELECT, UPDATE(active) ON hani_sign_accounts TO hani; GRANT SELECT,INSERT,DELETE ON hani_sign_sessions TO hani; GRANT SELECT,INSERT,UPDATE ON hani_legacy_stage TO hani; GRANT SELECT,INSERT ON hani_legacy_stage_history,hani_document_numbers TO hani;');
  const baseline=await hashes(source,tables);await source.end();
  await admin.query('CREATE DATABASE hani_school_features_rehearsal TEMPLATE hani_school_features');
  const clonedUrl=new URL(dsn);clonedUrl.pathname='/hani_school_features_rehearsal';clone=new Pool({connectionString:clonedUrl.href});
  assert.deepEqual(await hashes(clone,tables),baseline);
  await migrate(clone);assert.equal((await names(clone)).length,37);assert.deepEqual(await hashes(clone,tables),baseline);
  for(const n of ['hani_school_notices','hani_teacher_portfolio_evidence'])assert.equal((await clone.query('SELECT count(*)::int AS n FROM '+n)).rows[0].n,0);
  const pilot=new Pool({connectionString:dsn});try{assert.equal((await names(pilot)).length,35);assert.deepEqual(await hashes(pilot,tables),baseline);await migrate(pilot);assert.equal((await names(pilot)).length,37);assert.deepEqual(await hashes(pilot,tables),baseline)}finally{await pilot.end()}
  const checks=(await clone.query("SELECT has_table_privilege('hani','hani_school_notices','SELECT') AS ns,has_table_privilege('hani','hani_school_notices','INSERT') AS ni,has_table_privilege('hani','hani_school_notices','UPDATE') AS nu,has_table_privilege('hani','hani_school_notices','DELETE') AS nd,has_table_privilege('hani','hani_school_notices','TRUNCATE') AS nt,has_table_privilege('hani','hani_teacher_portfolio_evidence','SELECT') AS ps,has_table_privilege('hani','hani_teacher_portfolio_evidence','INSERT') AS pi,has_table_privilege('hani','hani_teacher_portfolio_evidence','UPDATE') AS pu,has_table_privilege('hani','hani_teacher_portfolio_evidence','DELETE') AS pd,has_table_privilege('hani','hani_teacher_portfolio_evidence','TRUNCATE') AS pt")).rows[0];assert.deepEqual(checks,{ns:true,ni:true,nu:true,nd:false,nt:false,ps:true,pi:true,pu:false,pd:false,pt:false});
  clonedUrl.username='hani';clonedUrl.password='';app=new Pool({connectionString:clonedUrl.href});const {sessions,serve}=require('../server-development/sequential-http.cjs'),auth=sessions(app);let clock=new Date('2026-12-20T21:00:00Z');
  server=serve({},auth,null,{allowInsecureDevelopment:true,legacyStage:require('../server-development/legacy-stage.cjs').open(app,{numbering:true}),legacyOwnerOnly:true,ownerDashboard:{allowed:async a=>a.id==='manager'},schoolNotices:require('../server-development/school-notices.cjs').open(app,{clock:()=>clock}),teacherPortfolio:require('../server-development/teacher-portfolio.cjs').open(app)});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const tokens={};for(const who of ['manager','teacher','other','parent','supervisor','foreign-manager'])tokens[who]=await auth.issue(who);
  async function req(who,route,b){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/signing'+route,{headers:{...(who?{Authorization:'Bearer '+tokens[who]}:{}),...(b?{'content-type':'application/json'}:{})},...(b?{method:'POST',body:JSON.stringify(b)}:{})});return {status:r.status,data:r.headers.get('content-type')?.startsWith('application/json')?await r.json():Buffer.from(await r.arrayBuffer())}}
  const file={name:'synthetic.pdf',type:'application/pdf',data:Buffer.from('%PDF-1.4\nsynthetic attachment\n%%EOF').toString('base64')};
  const notice={title:'تجربة',body:'جدول وهمي',from:'2026-12-21',through:'2026-12-21',audienceTeacher:true,audienceParent:true,published:true,attachments:[file]};
  const n=await req('manager','/school-notices',notice);assert.equal(n.status,200);
  assert.equal((await req('teacher','/school-notices')).data.items.length,1);assert.equal((await req('parent','/school-notices')).data.items.length,1);assert.equal((await req('foreign-manager','/school-notices')).data.items.length,0);
  assert.equal((await req('teacher','/school-notices',notice)).status,403);
  const pid=randomUUID(),payload={expectedAccount:'teacher',id:pid,year:'1448-1449',category:1,subcategory:2,title:'دليل وهمي',file};
  assert.equal((await req('teacher','/teacher-portfolio',payload)).status,200);
  assert.equal((await req('teacher','/teacher-portfolio',payload)).status,200);
  const t=await req('teacher','/teacher-portfolio?year=1448-1449'),m=await req('manager','/teacher-portfolio?year=1448-1449&teacher=teacher');
  assert.equal(t.data.catalog.length,11);assert.deepEqual(t.data.rows,m.data.rows);assert.equal(t.data.rows.length,1);assert.equal((await req('other','/teacher-portfolio/files/'+pid)).status,404);assert.equal((await req('parent','/teacher-portfolio/files/'+pid)).status,403);assert.equal((await req('foreign-manager','/teacher-portfolio/files/'+pid)).status,404);
  assert.deepEqual((await req('teacher','/teacher-portfolio/files/'+pid)).data,Buffer.from(file.data,'base64'));assert.deepEqual((await req('manager','/teacher-portfolio/files/'+pid)).data,Buffer.from(file.data,'base64'));
  assert.equal((await req('manager','/teacher-portfolio',payload)).status,403);assert.equal((await req(null,'/teacher-portfolio?year=1448-1449')).status,401);assert.equal((await req(null,'/school-notices')).status,401);
  assert.equal((await app.query('SELECT count(*)::int AS n FROM hani_teacher_portfolio_evidence')).rows[0].n,1);
  const image={name:'photo.png',type:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII='};
  assert.equal((await req('teacher','/teacher-portfolio',{...payload,id:randomUUID(),file:image})).status,200);
  const cap=await Promise.all(Array.from({length:4},()=>req('teacher','/teacher-portfolio',{...payload,id:randomUUID()})));
  assert.equal(cap.filter(x=>x.status===200).length,3);assert.equal(cap.filter(x=>x.status===409).length,1);
  await clone.query('GRANT SELECT,INSERT,UPDATE,DELETE ON hani_sign_credentials TO hani');
  await auth.provision('teacher','SyntheticTeacher-876');
  await clone.query("UPDATE hani_sign_accounts SET login_name='renamed-teacher' WHERE id='teacher'");
  tokens.teacher=await auth.login('renamed-teacher','SyntheticTeacher-876',true);
  assert.equal((await auth.profile(await auth.verify(tokens.teacher))).id,'teacher');
  assert.equal((await req('teacher','/teacher-portfolio?year=1448-1449')).data.rows.length,5);

  const letter={expectedAccount:'manager',letter:{id:'test-letter',title:'Synthetic letter',recipient:'Fixture',body:'Fixture',assignment:false}};
  const issued=await req('manager','/legacy-stage/letter',letter);assert.equal(issued.status,200);assert.equal(issued.data.number,'1');
  assert.deepEqual((await req('manager','/legacy-stage/letter',letter)).data,issued.data);
  assert.equal((await req('teacher','/legacy-stage/letter',letter)).status,403);assert.equal((await req('foreign-manager','/legacy-stage/letter',letter)).status,403);
  assert.equal((await app.query('SELECT count(*)::int AS n FROM hani_school_notices')).rows[0].n,1);
  console.log('TRIPLE_REAL_PG_35_TO_37_HTTP_PASS all 35 rows/schema preserved, grants scoped, shared portfolio and notices and letter numbering');
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r))}if(app)await app.end();if(clone)await clone.end();await source.end().catch(()=>{});await admin.end()}
});
