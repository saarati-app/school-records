'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),dsn=process.env.HANI_CENTRAL_LETTER_DB;
test('frozen raw V5 transform guards issuance and prints canonical letter number and numeric Hijri date',()=>{
 const raw=fs.readFileSync(path.join(root,'v5-original/index.html'),'utf8'),html=require('../server-development/native-letter-surface.cjs').apply(raw);
 assert.match(html,/لا يصدر خطاب دون الرقم المركزي/);
 assert.match(html,/header4955=\['الرقم: '\+ar\(d\.transactionNumber\|\|d\.number\),'التاريخ: '\+hij\(d\.date\)/);
 assert.match(html,/\(d\.transactionNumber\|\|d\.number\)\+'\.pdf'/);
 assert.match(html,/hij=d=>\{try.*?month:'2-digit'.*?timeZone:'Asia\/Riyadh'.*?p\.day\+'-'\+p\.month\+'-'\+p\.year/);
 assert.equal(require('../server-development/document-numbers.cjs').riyadhDay(new Date('2026-12-22T21:00:00Z')),'2026-12-23');
});
test('different devices submit concurrent original letters and retry same letter without renumbering',{skip:!dsn},async()=>{
 const addr=new URL(dsn);assert.ok(addr.hostname==='127.0.0.1'&&addr.pathname==='/hani_letters_test');
 const {Pool}=require('pg'),pool=new Pool({connectionString:dsn}),stage=require('../server-development/legacy-stage.cjs').open(pool,{numbering:true}),{serve,sessions}=require('../server-development/sequential-http.cjs');let server;
 try{
  for(const f of ['schema.sql','sessions.sql','legacy-stage.sql','daily-device.sql'])await pool.query(fs.readFileSync(path.join(root,'server-development',f),'utf8'));
  await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('owner','synthetic','manager'),('other','other','manager')");
  const auth=sessions(pool),device1=await auth.issue('owner'),device2=await auth.issue('owner'),outsider=await auth.issue('other');
  server=serve({},auth,null,{allowInsecureDevelopment:true,legacyStage:stage,legacyOwnerOnly:true,ownerDashboard:{allowed:async a=>a.id==='owner'}});
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res);});
  const url='http://127.0.0.1:'+server.address().port+'/api/signing/legacy-stage/letter';
  const letter=id=>({id,assignment:false,title:'Synthetic letter',recipient:'Fixture',body:'Fixture content'});
  const change=(token,id,edit={})=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:'owner',letter:{...letter(id),...edit}})});
  const rs=await Promise.all([change(device1,'alpha'),change(device2,'beta')]);assert.ok(rs.every(x=>x.status===200));
  const result=await Promise.all(rs.map(x=>x.json()));assert.deepEqual(result.map(x=>x.number).sort(),['1','2']);
  assert.ok(result.every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)));
  const again=await change(device2,'alpha');assert.deepEqual(await again.json(),result[0]);
  assert.equal((await change(device2,'alpha',{title:'Changed'})).status,409);
  assert.equal((await change(outsider,'foreign')).status,403);
  assert.equal((await (await change(device2,'gamma')).json()).number,'3');
  const prior=await stage.read({id:'owner'});assert.equal(prior.payload.letters.length,3);
  await stage.write({id:'owner'},{revision:prior.revision,payload:{schema:1,staff:[],events:[]}});
  assert.equal((await stage.read({id:'owner'})).payload.letters.length,3);
 }finally{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pool.end();}
});
