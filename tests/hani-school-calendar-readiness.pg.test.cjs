'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{Pool}=require('pg'),{calendarReadiness}=require('../server-development/start.cjs');
test('calendar migration requires complete schema and exact append-only/limited runtime grants, including flag-off active decision safety',{timeout:30000},async()=>{
 const dsn=new URL(process.env.HANI_CALENDAR_ACL_DB);assert.equal(dsn.hostname,'127.0.0.1');assert.equal(dsn.username,'hani_test');assert.equal(dsn.pathname,'/hani_calendar_acl_test');
 const owner=new Pool({connectionString:dsn.href});let app;
 try{
  assert.equal(await calendarReadiness(owner,false),false);await assert.rejects(calendarReadiness(owner,true),/schema not ready/);await owner.query('CREATE TABLE hani_school_calendar_events(id uuid)');await assert.rejects(calendarReadiness(owner,false),/schema not ready/);await owner.query('DROP TABLE hani_school_calendar_events');
  await owner.query(fs.readFileSync(path.join(__dirname,'../server-development/schema.sql'),'utf8'));
  await owner.query(fs.readFileSync(path.join(__dirname,'../server-development/school-calendar.sql'),'utf8'));
  assert.equal(await calendarReadiness(owner,true,true),true);await owner.query('ALTER TABLE hani_school_calendar_events ADD COLUMN invalid_prototype boolean');await assert.rejects(calendarReadiness(owner,true,true),/schema columns not ready/);await owner.query('ALTER TABLE hani_school_calendar_events DROP COLUMN invalid_prototype');
  await assert.rejects(calendarReadiness(owner,true),/privileges not ready/);
  await owner.query("CREATE ROLE hani_calendar_app_fixture LOGIN PASSWORD 'CalendarFixtureOnly1234'; GRANT USAGE ON SCHEMA public TO hani_calendar_app_fixture; GRANT SELECT, INSERT ON hani_school_calendar_events, hani_school_calendar_deferrals TO hani_calendar_app_fixture; GRANT UPDATE(state,revision) ON hani_school_calendar_events TO hani_calendar_app_fixture; GRANT UPDATE(event_id,effective_due,effective_year,effective_semester,effective_term_revision,rule_digest,snapshot,revoked,history) ON hani_school_calendar_deferrals TO hani_calendar_app_fixture; GRANT SELECT,INSERT ON hani_school_calendar_audit,hani_school_calendar_files TO hani_calendar_app_fixture");
  const url=new URL(dsn);url.username='hani_calendar_app_fixture';url.password='CalendarFixtureOnly1234';app=new Pool({connectionString:url.href});
  assert.equal(await calendarReadiness(app,true),true);assert.equal(await calendarReadiness(app,false),true);
  await assert.rejects(app.query('DELETE FROM hani_school_calendar_events WHERE false'),{code:'42501'});
  await assert.rejects(app.query('UPDATE hani_school_calendar_audit SET action=action WHERE false'),{code:'42501'});await app.query('SELECT id FROM hani_school_calendar_events WHERE false FOR UPDATE');await app.query('SELECT reminder_id FROM hani_school_calendar_deferrals WHERE false FOR UPDATE');await assert.rejects(app.query('UPDATE hani_school_calendar_events SET reason=reason WHERE false'),{code:'42501'});await assert.rejects(app.query('UPDATE hani_school_calendar_deferrals SET original_due=original_due WHERE false'),{code:'42501'});
  await owner.query('GRANT DELETE ON hani_school_calendar_events TO hani_calendar_app_fixture');await assert.rejects(calendarReadiness(app,true),/privileges not ready/);await owner.query('REVOKE DELETE ON hani_school_calendar_events FROM hani_calendar_app_fixture');
  await owner.query('REVOKE SELECT ON hani_school_calendar_deferrals FROM hani_calendar_app_fixture');await assert.rejects(calendarReadiness(app,false),/privileges not ready/);
  console.log('CALENDAR_PRIVATE_MIGRATION_RUNTIME_GRANTS_AND_FLAG_OFF_FAIL_CLOSED_PASS');
 }finally{if(app)await app.end();await owner.end();}
});
