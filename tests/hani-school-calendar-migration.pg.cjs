'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID,createHash}=require('node:crypto'),{execFileSync}=require('node:child_process'),{Pool}=require('pg'),{calendarReadiness}=require('../server-development/start.cjs');
const root=path.join(__dirname,'..'),sha=b=>createHash('sha256').update(b).digest('hex');
const newTables=['hani_school_calendar_audit','hani_school_calendar_deferrals','hani_school_calendar_events','hani_school_calendar_files'];
test('offline exact calendar migration on independent synthetic backup restore, idempotent and non-destructive with explicit grants',{timeout:120000},async()=>{
 const original=new URL(process.env.HANI_CALENDAR_MIGRATION_SOURCE),restored=new URL(process.env.HANI_CALENDAR_MIGRATION_RESTORE);
 for(const [url,name] of [[original,'hani_calendar_migration_source'],[restored,'hani_calendar_migration_restore']]){assert.equal(url.hostname,'127.0.0.1');assert.equal(url.username,'hani_test');assert.equal(url.pathname,'/'+name);}
 assert.notEqual(original.pathname,restored.pathname);assert.equal(original.port,restored.port);
 const bin=process.env.HANI_CALENDAR_PG_BIN;assert.ok(bin&&path.isAbsolute(bin));
 const source=new Pool({connectionString:original.href}),target=new Pool({connectionString:restored.href});let runtime,offServer;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hani-calendar-restore-')),archive=path.join(dir,'synthetic.dump');
 async function inventory(pool){const rows=(await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows,out={};for(const x of rows){assert.match(x.tablename,/^hani_[a-z0-9_]+$/);const objects=(await pool.query('SELECT to_jsonb(r)::text AS item FROM public."'+x.tablename+'" r ORDER BY to_jsonb(r)::text')).rows;out[x.tablename]={count:objects.length,sha256:sha(JSON.stringify(objects.map(r=>r.item)))};}return out;}
 try{
  assert.deepEqual(await inventory(source),{});assert.deepEqual(await inventory(target),{});
  for(const f of ['schema','sessions','legacy-stage','staff-account-binding','academic-terms','student-schema','daily-device','notification-receipts','manager-identity'])await source.query(fs.readFileSync(path.join(root,'server-development',f+'.sql'),'utf8'));
  const school='calendar-migration-fixture',m={id:'migration-manager',school,role:'manager'},t={id:'migration-teacher',school,role:'teacher'};
  const seedAuth=require('../server-development/sequential-http.cjs').sessions(source);for(const a of [m,t]){await source.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[a.id,a.school,a.role]);await seedAuth.provision(a.id,'SyntheticMigrationOnly1234');}
  const terms=require('../server-development/academic-terms.cjs').open(source),stage=require('../server-development/legacy-stage.cjs').open(source),store=require('../server-development/sequential-store.cjs').open(source);
  await stage.write(m,{revision:0,expectedAccount:m.id,payload:{schema:1,school:'مدرسة ترحيل تجريبي',director:'مدير تجريبي',year:'١٤٤٨',staff:[{id:'fixture-t',name:'معلم تجريبي',roles:['معلم']}],students:[],letters:[],events:[],meetings:[],duties:[]}});
  await source.query('INSERT INTO hani_staff_account_bindings(school,source_staff_id,account,bound_by) VALUES($1,$2,$3,$4)',[school,'fixture-t',t.id,m.id]);
  const first=await terms.save(m,{expectedAccount:m.id,academicYear:'1448',semester:1,from:'2026-08-23',to:'2027-01-06',expectedRevision:0,reviewed:true});await terms.save(m,{expectedAccount:m.id,academicYear:'1448',semester:2,from:'2027-01-10',to:'2027-06-23',expectedRevision:0,reviewed:true});
  const ink={version:1,strokes:[{width:.014,points:[[.2,.4],[.5,.6],[.8,.4]]}]};
  let letter=await store.cleanCreate(m,{kind:'letter',expectedAccount:m.id,requestId:randomUUID(),fields:{date:'2026-12-28',recipient:'جهة تجريبية',topic:'وثيقة أصلية تجريبية',content:'SYNTHETIC ORIGINAL SIGNED RECORD',signers:[t.id]}},first);
  for(const slot of letter.slots){const actor=slot.role==='manager'?m:t;letter=await store.change(actor,letter.id,letter.version,'sign',{slot:slot.id,ink,method:'remote',size:1},first);}assert.ok(letter.approval);const signed=sha(await store.pdf(m,letter.id,letter.version));
  const baseline=await inventory(source);assert.ok(baseline.hani_sign_pdf_archive.count>0);assert.equal(await calendarReadiness(source,false,true),false);
  execFileSync(path.join(bin,'pg_dump'),['--format=custom','--no-owner','--no-acl','--dbname='+original.href,'--file='+archive]);assert.ok(fs.statSync(archive).size>0);const backupDigest=sha(fs.readFileSync(archive));
  execFileSync(path.join(bin,'pg_restore'),['--exit-on-error','--no-owner','--no-acl','--dbname='+restored.href,archive]);assert.deepEqual(await inventory(target),baseline);assert.equal(await calendarReadiness(target,false,true),false);
  const schema=fs.readFileSync(path.join(root,'server-development/school-calendar.sql'),'utf8');const apply=async()=>{const c=await target.connect();try{await c.query('BEGIN');await c.query(schema);await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}};
  await apply();await apply();const final=await inventory(target);assert.deepEqual(Object.keys(final).filter(k=>!Object.hasOwn(baseline,k)),newTables);for(const name of Object.keys(baseline))assert.deepEqual(final[name],baseline[name],name);for(const name of newTables)assert.equal(final[name].count,0);
  await target.query("CREATE ROLE hani_calendar_migration_app_fixture LOGIN PASSWORD 'SyntheticCalendarMigrate1234'; GRANT USAGE ON SCHEMA public TO hani_calendar_migration_app_fixture; GRANT SELECT, INSERT ON hani_school_calendar_events, hani_school_calendar_deferrals TO hani_calendar_migration_app_fixture; GRANT UPDATE(state,revision) ON hani_school_calendar_events TO hani_calendar_migration_app_fixture; GRANT UPDATE(event_id,effective_due,effective_year,effective_semester,effective_term_revision,rule_digest,snapshot,revoked,history) ON hani_school_calendar_deferrals TO hani_calendar_migration_app_fixture; GRANT SELECT,INSERT ON hani_school_calendar_files,hani_school_calendar_audit TO hani_calendar_migration_app_fixture");
  const url=new URL(restored);url.username='hani_calendar_migration_app_fixture';url.password='SyntheticCalendarMigrate1234';runtime=new Pool({connectionString:url.href});
  assert.equal(await calendarReadiness(runtime,true),true);assert.equal(await calendarReadiness(runtime,false),true);
  for(const name of newTables)await assert.rejects(runtime.query('DELETE FROM public.'+name+' WHERE false'),{code:'42501'});
  assert.deepEqual(await inventory(source),baseline);assert.equal(sha(await require('../server-development/sequential-store.cjs').open(target).pdf(m,letter.id,letter.version)),signed);
  // Test explicit activation on the restored synthetic school only; disabling
  // authoring never withdraws a previously approved closure.
  const service=require('../server-development/school-calendar.cjs').open(target),event=await service.create(m,{expectedAccount:m.id,requestId:randomUUID(),kind:'official',reason:'SYNTHETIC RESTORE TEST ONLY',from:'2027-01-11',to:'2027-01-11',dayMode:'holiday',attachments:[]});
  await service.change(m,event.id,{expectedAccount:m.id,revision:event.revision,action:'activate',confirmed:true});assert.equal(await calendarReadiness(runtime,false),true);await assert.rejects(require('../server-development/reviewed-calendar.cjs').assertIncidentWorkingDay(target,school,'2027-01-11'),{status:409});
  const {serve,sessions}=require('../server-development/sequential-http.cjs'),auth=sessions(target),offTerms=require('../server-development/academic-terms.cjs').open(target);offServer=serve(require('../server-development/sequential-store.cjs').open(target),auth,null,{academicTerms:offTerms,schoolCalendar:null,allowInsecureDevelopment:true});await new Promise(r=>offServer.listen(0,'127.0.0.1',r));const off=await fetch('http://127.0.0.1:'+offServer.address().port+'/api/signing/school-calendar',{headers:{Authorization:'Bearer '+await auth.issue(m.id),'X-Hani-Role':'manager'}});assert.equal(off.status,404);await assert.rejects(require('../server-development/reviewed-calendar.cjs').assertIncidentWorkingDay(target,school,'2027-01-11'),{status:409});
  assert.equal(sha(await require('../server-development/sequential-store.cjs').open(target).pdf(m,letter.id,letter.version)),signed);assert.deepEqual(await inventory(source),baseline);
  // Rehearse the prior unpublished prototype shape. Every original column,
  // digest, audit and archive is preserved; only the new mode is explicit review.
  await target.query('ALTER TABLE hani_school_calendar_events DROP COLUMN day_mode');
  await assert.rejects(calendarReadiness(runtime,false),/schema columns not ready/);
  const legacyActive=randomUUID(),legacyDraft=randomUUID(),legacyIncident=randomUUID();
  for(const [id,day,state,closed] of [[legacyActive,'2027-01-12','active',true],[legacyDraft,'2027-01-13','draft',true],[legacyIncident,'2027-01-14','active',false]]){
   await target.query("INSERT INTO hani_school_calendar_events(school,id,request_id,request_digest,kind,from_day,to_day,reason,nonworking,state,created_by) VALUES($1,$2,$3,$4,'weather',$5,$5,'SYNTHETIC PRIOR PROTOTYPE',$6,$7,$8)",[school,id,randomUUID(),'a'.repeat(64),day,closed,state,m.id]);
   await target.query("INSERT INTO hani_school_calendar_audit(school,event_id,revision,actor,action,reason) VALUES($1,$2,1,$3,'create','SYNTHETIC PRIOR PROTOTYPE')",[school,id,m.id]);
  }
  const prior=await inventory(target);
  await apply();await apply();
  for(const [name,row] of Object.entries(await inventory(target)))if(name!=='hani_school_calendar_events')assert.deepEqual(row,prior[name],name);
  const oldFacts=(await target.query("SELECT (to_jsonb(r)-'day_mode')::text AS item FROM hani_school_calendar_events r ORDER BY (to_jsonb(r)-'day_mode')::text")).rows;
  assert.equal(sha(JSON.stringify(oldFacts.map(x=>x.item))),prior.hani_school_calendar_events.sha256);
  assert.equal((await target.query("SELECT count(*)::int n FROM hani_school_calendar_events WHERE day_mode<>'legacy-review'")).rows[0].n,0);
  assert.equal(await calendarReadiness(runtime,false),true);
  assert.equal((await service.dayMode(t,'2027-01-12')).mode,'legacy-review');
  assert.equal((await service.dayMode(t,'2027-01-14')).mode,'ordinary');
  await assert.rejects(service.change(m,legacyDraft,{expectedAccount:m.id,revision:1,action:'activate',confirmed:true}),{status:409});
  await assert.rejects(require('../server-development/reviewed-calendar.cjs').assertIncidentWorkingDay(target,school,'2027-01-12'),{status:409});
  await require('../server-development/reviewed-calendar.cjs').assertIncidentWorkingDay(target,school,'2027-01-14');
  await assert.rejects(runtime.query("UPDATE hani_school_calendar_events SET day_mode='holiday' WHERE id=$1",[legacyActive]),{code:'42501'});
  await assert.rejects(target.query("UPDATE hani_school_calendar_events SET day_mode='remote' WHERE id=$1",[legacyActive]),{code:'23514'});
  await assert.rejects(target.query("UPDATE hani_school_calendar_events SET day_mode='holiday' WHERE id=$1",[legacyActive]),{code:'23514'});
  assert.equal(sha(await require('../server-development/sequential-store.cjs').open(target).pdf(m,letter.id,letter.version)),signed);
  console.log('CALENDAR_LEGACY_PROTOTYPE_UPGRADE_MODE_IMMUTABLE_NO_RECLASSIFICATION_PASS');
  console.log('CALENDAR_OFFLINE_BACKUP_RESTORE_MIGRATION_PASS',{backupSha256:backupDigest,migrationSha256:sha(schema),legacyTables:Object.keys(baseline).length,addedTables:newTables.length,originalArchivePreserved:true,idempotent:true,leastPrivilege:true,flagOffClosurePreserved:true});
 }finally{if(offServer){offServer.closeAllConnections();await new Promise(r=>offServer.close(r))}if(runtime)await runtime.end();await source.end();await target.end();fs.rmSync(dir,{recursive:true,force:true});}
});
