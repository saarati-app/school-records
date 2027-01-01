'use strict';
// Informational drafts only. No payroll operation, signature or dispatch.
const {createHash}=require('node:crypto');
const core=require('./reconcile.cjs');
const {storeFor}=require('../portal/portal-scope.cjs');
const stages=[2,3,4,5,6,7],hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const label=h=>h===2?'تنبيه شفهي للمراجعة':h===7?'مسودة إحالة حسم يوم للمراجعة النظامية':'تنبيه تراكمي للعلم';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function plan(events,teacher,year){
 year=String(year);if(!/^20\d{2}$/.test(year))throw Error('Invalid financial year');
 const rows=events.filter(e=>e.teacher===teacher&&e.day?.startsWith(year+'-')&&['late','early','midday'].includes(e.type)&&e.managerDecision==='rejected')
  .sort((a,b)=>a.day.localeCompare(b.day)||a.from-b.from||a.to-b.to||a.key.localeCompare(b.key));
 const seen=new Set(),prefix=[],details=[],out=[];let minutes=0;
 for(const e of rows){
  if(seen.has(e.key)||!hex(e.key)||!hex(e.sourceVersion)||!Number.isInteger(e.minutes)||e.minutes<=0||e.minutes!==e.to-e.from)throw Error('Invalid reviewed occurrence');
  const counted=core.decisionMinutes(e);if(!Number.isInteger(counted)||counted<0||counted>e.minutes)throw Error('Invalid reviewed duration');if(!counted)continue;seen.add(e.key);prefix.push([e.key,e.sourceVersion,counted]);details.push({day:e.day,type:e.type,from:e.from,to:e.to,minutes:counted});minutes+=counted;
  for(const h of stages)if(minutes>=h*60&&!out.some(x=>x.hours===h))out.push({hours:h,day:e.day,minutes,digest:digest(prefix),label:label(h),details:[...details]});
 }
 return {minutes,stages:out};
}
async function refresh(c,school,teacher,year,actor=null){
 await require('./deployment-scope.cjs').verify(c,school,undefined,{lock:true});
 const role=await c.query("SELECT 1 FROM hani_sign_accounts WHERE school=$1 AND id=$2 AND active AND role='teacher' FOR SHARE",[school,teacher]);if(role.rowCount!==1)throw Object.assign(Error('Teacher discipline only'),{status:403});
 const from=year+'-01-01',to=year+'-12-31';
 const st=await storeFor(c,{school,teacher,from,to});
 const context=await require('./v590.cjs').contextFor(c,{school,teacher,from,to});
 const current=plan(core.events(st,context),teacher,year);
 const existing=(await c.query('SELECT threshold_hours,state,source_digest FROM hani_hodoor_v2_draft_stage WHERE school=$1 AND teacher=$2 AND financial_year=$3 FOR UPDATE',[school,teacher,Number(year)])).rows;
 const by=new Map(current.stages.map(x=>[x.hours,x]));
 const known=new Map(existing.map(x=>[x.threshold_hours,x]));
 for(const row of existing){
  const now=by.get(row.threshold_hours);
  if(!now||now.digest!==row.source_digest)await c.query("UPDATE hani_hodoor_v2_draft_stage SET state='needs-review' WHERE school=$1 AND teacher=$2 AND financial_year=$3 AND threshold_hours=$4",[school,teacher,Number(year),row.threshold_hours]);
 }
 for(const stage of current.stages){if(!known.has(stage.hours)){await c.query("INSERT INTO hani_hodoor_v2_draft_stage(school,teacher,financial_year,threshold_hours,state,source_digest,crossed_day,crossed_minutes) VALUES($1,$2,$3,$4,'draft',$5,$6,$7) ON CONFLICT DO NOTHING",[school,teacher,Number(year),stage.hours,stage.digest,stage.day,stage.minutes]);}
  const before=known.get(stage.hours);if(!before||before.state==='draft'&&before.source_digest===stage.digest)await require('./notice-contract.cjs').materialize(c,school,teacher,year,stage,actor);
 }
 return current;
}
module.exports={plan,refresh,label};
