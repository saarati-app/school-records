'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Pool}=require('pg'),crypto=require('node:crypto');
const seq=require('../server-development/document-numbers.cjs'),push=require('../server-development/push-notifications.cjs'),stage=require('../server-development/legacy-stage.cjs');
const {open:records}=require('../server-development/sequential-store.cjs'),policy=require('../server-development/sequential-policy.cjs');
const db=process.env.HANI_DEVICE_TEST_DB;
test('database-backed cross-record number sequence, native snapshot idempotence, and push delivery boundaries',{skip:!db,timeout:90000},async()=>{
 const pool=new Pool({connectionString:db});try{
 const m={id:'m'},t={id:'t'},o={id:'other'},school='device-school';
 await pool.query("INSERT INTO hani_sign_accounts(id,school,role) VALUES ('m',$1,'manager'),('t',$1,'teacher'),('other','other-school','manager')",[school]);
 const ledger=seq.open(pool),ms=seq.nativeRef(m,'meetings','meeting-1'),ls=seq.nativeRef(m,'letters','letter-1');
 const first=await ledger.next(m,ms);assert.equal(first.number,'1');assert.equal((await ledger.next(m,ms)).number,'1');
 const second=await ledger.next(m,ls);assert.equal(second.number,'2');assert.equal((await ledger.next(o,ls)).number,'1');
 await assert.rejects(ledger.next(t,ms),e=>e.status===403);
 const otherIds=Array.from({length:8},(_,i)=>seq.nativeRef(m,'duties','d'+i));const nums=await Promise.all(otherIds.map(x=>ledger.next(m,x)));assert.deepEqual(nums.map(x=>Number(x.number)).sort((a,b)=>a-b),[3,4,5,6,7,8,9,10]);
 const payload={schema:1,staff:[],events:[],meetings:[{id:'meeting-1',number:1}],letters:[{id:'letter-1',number:2}],duties:[{id:'d1'}],adminPlanner2026:{weekly:0,checked:{},meetings:[]}};
 const st=stage.open(pool,{numbering:true}),saved=await st.write(m,{revision:0,payload});assert.equal(saved.numbered.find(x=>x.kind==='meetings').number,'1');const snap=await st.read(m);assert.equal(snap.payload.letters[0].transactionNumber,'2');assert.equal((await st.write(m,{revision:1,payload:snap.payload})).numbered.length,3);
 const central=records(pool,{numbering:true});let r=await central.create(m,ms,'محضر اختبار',[{id:'m',role:'manager',account:'m'}]);assert.equal(r.transactionNumber,'1');const ink={version:1,strokes:[{width:.01,points:[[.1,.2],[.3,.4]]}]};let signed=policy.sign({...m,role:'manager',school},r,r.version,'m',ink);let approved=policy.approve({...m,role:'manager',school},signed,signed.version);assert.ok(policy.verify(approved));assert.equal(policy.verify({...approved,transactionNumber:'55'}),false);
 const sent=[],web=require('web-push'),transport={generateVAPIDKeys:web.generateVAPIDKeys,sendNotification:async(sub,body)=>{sent.push([sub.endpoint,JSON.parse(body)])}};
 let inboxItems=[{kind:'signature-request',id:'abc',version:1,slot:'arrival'}];const service=push.open(pool,{transport,clock:()=>new Date('2026-12-20T04:00:00Z'),inbox:{list:async a=>({items:a.id==='m'?inboxItems:[]})}});
 const cfg=await service.config(m);assert.equal(cfg.publicKey,(await service.config(t)).publicKey);
 const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();const keys={p256dh:ecdh.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')};const subscription={endpoint:'https://web.push.apple.com/QsyntheticFixture',keys};
 await assert.rejects(service.subscribe(m,{subscription:{...subscription,endpoint:'https://127.0.0.1/test'}}),e=>e.status===400);
 assert.equal((await service.subscribe(m,{subscription})).testAccepted,true);assert.equal(sent[0][1].kind,'test');assert.equal((await service.subscribe(m,{subscription})).testAccepted,false);assert.equal(sent.length,1);await assert.rejects(service.subscribe(t,{subscription}),e=>e.status===409);
 await service.tick();assert.deepEqual(sent.map(x=>x[1].kind),['test','inbox','tasks']);assert.ok(sent.every(x=>x[0]===subscription.endpoint&&x[1].role==='manager'&&Object.keys(x[1]).sort().join(',')==='kind,role'));
 await pool.query('UPDATE hani_push_devices SET next_at=now()');await service.tick();assert.equal(sent.length,3);
 inboxItems=[{kind:'signature-request',id:'abc',version:2,slot:'departure'}];await pool.query('UPDATE hani_push_devices SET next_at=now()');await service.tick();assert.equal(sent.length,4);assert.equal(sent[3][1].kind,'inbox');
 assert.equal((await service.unsubscribe(t,{subscription})).removed,false);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_push_devices')).rows[0].n,1);assert.equal((await service.unsubscribe(m,{subscription})).removed,true);assert.equal((await pool.query('SELECT count(*)::int n FROM hani_push_devices')).rows[0].n,0);
 assert.deepEqual(push.dailyTasks(payload,[],new Date('2026-12-18T04:00:00Z')),[]);assert.deepEqual(push.dailyTasks(payload,[],new Date('2026-12-20T03:00:00Z')),[]);
 }finally{await pool.end()}
});
