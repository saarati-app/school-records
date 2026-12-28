'use strict';
const crypto=require('node:crypto'),cal=require('./reviewed-calendar.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const allowedHosts=new Set(['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com']);
function subscription(input){
 const s=input?.subscription;
 if(typeof s?.endpoint!=='string'||s.endpoint.length>1800)fail(400,'Invalid endpoint');
 let u;try{u=new URL(s.endpoint)}catch{fail(400,'Invalid endpoint')}
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!allowedHosts.has(u.hostname)||u.pathname.length<2)fail(400,'Unsupported browser push endpoint');
 const k=s.keys||{};if(typeof k.p256dh!=='string'||typeof k.auth!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(k.p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(k.auth))fail(400,'Invalid subscription keys');
 const pub=Buffer.from(k.p256dh,'base64url');if(pub.length!==65||pub[0]!==4||Buffer.from(k.auth,'base64url').length!==16)fail(400,'Invalid subscription keys');
 try{crypto.ECDH.convertKey(pub,'prime256v1')}catch{fail(400,'Invalid subscription key')}
 return {endpoint:u.href,keys:{p256dh:k.p256dh,auth:k.auth}};
}
function localParts(now){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,minute:Number(p.hour)*60+Number(p.minute)}}
function dailyTasks(payload,closures,now=new Date()){
 const {day,minute}=localParts(now);if(minute<405)return [];
 const p=payload?.adminPlanner2026||{},checked=p.checked||{},tasks=[];
 const raw=payload?.recordPilot494;
 if(raw&&Array.isArray(raw.schedules)){
  const rules=require('../v5-original/records494.js'),keyFor={attendance:'students',staff:'staff',writing:'editorial'};
  const meetings=(payload.meetings||[]).filter(m=>m.date===day&&!m.signatures4951&&!m.sent4954);
  for(const r of rules.schedules(payload)){
   if(!rules.due(r,day,raw,(d,a)=>cal.closedOn(closures,d,a))||rules.complete(payload,day,r)||meetings.some(m=>m.title===r.name))continue;
   tasks.push('task:'+day+':'+(keyFor[r.id]||'record:'+sha(r.id)));
  }
  for(const m of meetings)if(!cal.closedOn(closures,day,'staff'))tasks.push('task:'+day+':meeting:'+sha(String(m.id)));
 }else{
  for(const [k,a] of [['students','students'],['staff','staff']])if(!cal.closedOn(closures,day,a)&&!checked[day+':'+k])tasks.push('task:'+day+':'+k);
  if(p.weekly===new Date(day+'T12:00:00Z').getUTCDay()&&!cal.closedOn(closures,day,'staff')&&!checked[day+':editorial'])tasks.push('task:'+day+':editorial');
 }
 for(const m of (p.meetings||[]))if(m.date===day&&(require('./v5-meeting-extensions.cjs').examTitle(m.title)||!cal.closedOn(closures,day,'staff'))&&!(payload.meetings||[]).some(x=>x.id===m.id))tasks.push('task:'+day+':meeting:'+sha(String(m.id)));
 for(const m of (payload?.meetings||[]))if(m.next===day&&!cal.closedOn(closures,day,'staff')&&!(payload.meetings||[]).some(n=>n.id!==m.id&&n.title===m.title&&n.date===m.next))tasks.push('task:'+day+':meeting:'+sha(String(m.id)));
 return [...new Set(tasks)];
}
function inboxKeys(items){return items.map(x=>'inbox:'+sha(JSON.stringify([x.kind,x.id,x.student,x.date,x.period,x.slot,x.version,x.status,...(x.remindedAt?[x.remindedAt]:[])])));}
function pending(keys,sent){return [...new Set(keys)].filter(k=>!sent[k])}
// In full-term mode background devices follow the actual Riyadh school date, not a browser tab or an arbitrary latest semester.
// The portfolio-only/term1 feature retains its previously verified scope.
async function cleanPushScope(c,a,now,secondTermRecords){
 const ready=(await c.query("SELECT to_regclass('public.hani_academic_terms') IS NOT NULL AS ready")).rows[0]?.ready;
 if(!ready)return {academicYear:null,semester:0};
 if(secondTermRecords){const day=localParts(now).day,rows=(await c.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to" FROM hani_academic_terms WHERE school=$1 AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND $2::date BETWEEN from_day AND to_day LIMIT 2',[a.school,day])).rows;const term=rows.length===1?rows[0]:null;return term&&[1,2].includes(Number(term.semester))&&term.from<=day&&term.to>=day?term:{academicYear:null,semester:0};}
 return (await c.query('SELECT academic_year AS "academicYear",semester,from_day::text AS "from",to_day::text AS "to" FROM hani_academic_terms WHERE school=$1 AND semester=1 ORDER BY academic_year DESC LIMIT 1',[a.school])).rows[0]||{academicYear:null,semester:0};
}
function open(pool,{inbox,transport=require('web-push'),clock=()=>new Date(),clean=false,secondTermRecords=false}={}){
 let keysPromise;
 async function keys(){if(!keysPromise)keysPromise=(async()=>{const k=transport.generateVAPIDKeys();await pool.query('INSERT INTO hani_push_keys(singleton,public_key,private_key) VALUES(true,$1,$2) ON CONFLICT DO NOTHING',[k.publicKey,k.privateKey]);return (await pool.query('SELECT public_key,private_key FROM hani_push_keys WHERE singleton')).rows[0]})().catch(e=>{keysPromise=null;throw e});return keysPromise}
 async function actor(c,s){const a=(await c.query("SELECT id,school,role FROM hani_sign_accounts WHERE id=$1 AND active=true AND role IN ('manager','teacher','parent')",[s?.id])).rows[0];if(!a)fail(403,'Push not permitted');return a}
 async function send(sub,kind,role,target=null){const k=await keys();await transport.sendNotification(sub,JSON.stringify({kind,role,...(target||{})}),{TTL:86400,urgency:'normal',timeout:10000,vapidDetails:{subject:'https://github.com/saarati-app/school-records',publicKey:k.public_key,privateKey:k.private_key}})}
 async function config(s){await actor(pool,s);return {publicKey:(await keys()).public_key,enabled:true}}
 function expected(a,input,required=false){if((required||input?.expectedAccount!==undefined)&&input?.expectedAccount!==a.id)fail(409,'Session account changed')}
 async function status(s,input){const a=await actor(pool,s);expected(a,input,true);const sub=subscription(input);const row=await pool.query('SELECT 1 FROM hani_push_devices WHERE endpoint_hash=$1 AND account=$2 AND school=$3 AND subscription=$4::jsonb',[sha(sub.endpoint),a.id,a.school,JSON.stringify(sub)]);return {registered:row.rowCount===1};}

 async function subscribe(s,input){const a=await actor(pool,s);expected(a,input);const sub=subscription(input),id=sha(sub.endpoint);const c=await pool.connect();let tryTest=false;try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(hashtext($1),920028)',[a.id]);const prior=(await c.query('SELECT account,sent FROM hani_push_devices WHERE endpoint_hash=$1 FOR UPDATE',[id])).rows[0];if(!prior){const n=(await c.query('SELECT count(*)::int n FROM hani_push_devices WHERE account=$1',[a.id])).rows[0].n;if(n>=8)fail(409,'Device limit reached')}else if(prior.account!==a.id)fail(409,'Remove existing device subscription before switching accounts');tryTest=!prior||!(Number(prior.sent?.test)>clock().getTime()-60000);const saved={...(prior?.sent||{}),...(tryTest?{test:clock().getTime()}: {})};const row=await c.query("INSERT INTO hani_push_devices(endpoint_hash,account,school,subscription,sent) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) ON CONFLICT(endpoint_hash) DO UPDATE SET subscription=EXCLUDED.subscription,next_at=now(),sent=EXCLUDED.sent WHERE hani_push_devices.account=EXCLUDED.account AND hani_push_devices.school=EXCLUDED.school RETURNING endpoint_hash",[id,a.id,a.school,JSON.stringify(sub),JSON.stringify(saved)]);if(!row.rowCount)fail(409,'Device already registered to another account');await c.query('COMMIT')}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}let testAccepted=false;if(tryTest)try{await send(sub,'test',a.role);testAccepted=true}catch{}return {subscribed:true,testAccepted}}
 async function unsubscribe(s,input){const a=await actor(pool,s);expected(a,input);const sub=subscription(input);const removed=await pool.query('DELETE FROM hani_push_devices WHERE endpoint_hash=$1 AND account=$2 AND school=$3 RETURNING endpoint_hash',[sha(sub.endpoint),a.id,a.school]);return {subscribed:false,removed:!!removed.rowCount}}
 let running=false;
 async function tick(){if(running)return;running=true;try{
 const devices=(await pool.query("SELECT d.endpoint_hash,d.account,d.school,d.subscription,d.sent,a.role FROM hani_push_devices d JOIN hani_sign_accounts a ON a.id=d.account AND a.school=d.school AND a.active=true WHERE d.next_at<=now() AND a.role IN ('manager','teacher','parent') ORDER BY d.next_at LIMIT 40")).rows;
 for(const d of devices){const c=await pool.connect();try{await c.query('BEGIN');const live=(await c.query('SELECT * FROM hani_push_devices WHERE endpoint_hash=$1 AND account=$2 AND next_at<=now() FOR UPDATE SKIP LOCKED',[d.endpoint_hash,d.account])).rows[0];if(!live){await c.query('ROLLBACK');continue}const a=await actor(c,{id:d.account});if(a.school!==d.school)throw Error('Scope changed');const now=clock(),inboxOpts=clean?{academicScope:await cleanPushScope(c,a,now,secondTermRecords)}:{},active=!clean||!secondTermRecords||!!inboxOpts.academicScope.from&&!!inboxOpts.academicScope.to;const listed=active?(typeof inbox.timeline==='function'?await inbox.timeline({id:a.id},inboxOpts):await inbox.list({id:a.id},inboxOpts)):{items:[]};const items=listed.items.filter(x=>x.current!==false&&(!x.state||x.state!=='completed'));let tasks=[],cleanDue=[];if(a.role==='manager'&&clean){cleanDue=active&&localParts(now).minute>=405?(await require('./clean-reminders.cjs').forActor(c,a,now,secondTermRecords?inboxOpts.academicScope:null)).items:[];tasks=cleanDue.map(x=>x.deliveryKey);}else if(a.role==='manager'){const day=localParts(clock()).day;const snapshot=(await c.query('SELECT payload FROM hani_legacy_stage WHERE school=$1',[a.school])).rows[0]?.payload;const from=new Date(Date.parse(day+'T12:00:00Z')-31*86400000).toISOString().slice(0,10);tasks=dailyTasks(snapshot,await cal.closures(c,a.school,from,day),clock())}
 const today=clock().getTime(),sent=Object.fromEntries(Object.entries(live.sent||{}).filter(([,t])=>Number.isFinite(t)&&t>today-30*86400000));const alerts=pending(inboxKeys(items),sent),due=pending(tasks,sent);
 try{if(alerts.length){await send(live.subscription,'inbox',a.role);for(const k of alerts)sent[k]=today}if(due.length){if(clean){const notified=cleanDue.filter(x=>due.includes(x.deliveryKey));await send(live.subscription,'clean-reminder',a.role,require('./clean-reminders.cjs').pushTarget(notified));}else await send(live.subscription,'tasks',a.role);for(const k of due)sent[k]=today}}catch(e){if([404,410].includes(e.statusCode)){await c.query('DELETE FROM hani_push_devices WHERE endpoint_hash=$1',[d.endpoint_hash]);await c.query('COMMIT');continue}await c.query("UPDATE hani_push_devices SET sent=$2::jsonb,next_at=now()+interval '5 minutes' WHERE endpoint_hash=$1",[d.endpoint_hash,JSON.stringify(sent)]);await c.query('COMMIT');continue}
 await c.query("UPDATE hani_push_devices SET sent=$2::jsonb,next_at=now()+interval '30 seconds' WHERE endpoint_hash=$1",[d.endpoint_hash,JSON.stringify(sent)]);await c.query('COMMIT')
 }catch(e){await c.query('ROLLBACK');await pool.query("UPDATE hani_push_devices SET next_at=now()+interval '5 minutes' WHERE endpoint_hash=$1 AND account=$2",[d.endpoint_hash,d.account]);}finally{c.release()}}
 }finally{running=false}}
 return {config,status,subscribe,unsubscribe,tick};
}
module.exports={open,subscription,dailyTasks,pending,inboxKeys};
