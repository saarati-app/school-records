'use strict';
// Opt-in synthetic acceptance and isolated coded-only deployment boundary. No automatic activation.
const {fail}=require('./staff-evidence-contract.cjs');
const MAX_BYTES=5*1024*1024,MAX_REQUEST=7200000;
async function json(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))fail(415,'JSON required');
 const declared=Number(req.headers['content-length']);if(Number.isFinite(declared)&&declared>MAX_REQUEST)fail(413,'Request too large');
 let n=0,parts=[];for await(const chunk of req){n+=chunk.length;if(n>MAX_REQUEST)fail(413,'Request too large');parts.push(chunk)}
 let b;try{b=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{fail(400,'Invalid JSON')}
 if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Invalid request');return b;
}
function bytes(value){
 if(typeof value!=='string'||!value.length||value.length>4*Math.ceil(MAX_BYTES/3)||value.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))fail(400,'Invalid file encoding');
 const b=Buffer.from(value,'base64');if(b.length>MAX_BYTES||b.toString('base64')!==value)fail(400,'Invalid file encoding');return b;
}
function openHttp(pool,{syntheticOnly=false,enableTransfer=syntheticOnly,approvedCoded=false}={}){
 if(approvedCoded&&syntheticOnly)throw Error('Choose exactly one Hodoor deployment lane');
 const deployment=require('./hodoor/server/deployment-scope.cjs');
 const isLocalPreview=()=>!approvedCoded&&process.env.HANI_LOCAL_ACCEPTANCE==='1'&&process.env.HANI_STAFF_RECONCILIATION_PREVIEW==='1';
 function gate(req,{write=false}={}){
  if(!pool||!approvedCoded&&!syntheticOnly&&!isLocalPreview())fail(404,'Not found');
  const cfg=deployment.configuration();
  if(approvedCoded){
   if(cfg.mode!=='approved-coded')fail(503,'Coded-only deployment disabled');
   // Direct TLS and exact configured authority only; never trust client
   // forwarded-host/proto headers to manufacture a verified origin.
   const expected='https://'+req.headers.host;
   if(!req.socket.encrypted||expected!==cfg.origin||write&&req.headers.origin!==cfg.origin)fail(403,'Verified HTTPS origin required');
  }else if(cfg.mode!=='synthetic')fail(503,'Incompatible acceptance mode');
  return cfg;
 }

 let evidence,workbook,receiptImport,codedTransport;
 return async function handle(req,res,a,auth){
  if(req.url==='/api/signing/staff-reconciliation/hodoor/pair'){
   if(syntheticOnly||!isLocalPreview()||deployment.configuration().mode!=='synthetic')fail(404,'Not found');
   return require('./hodoor/server/pair.cjs').receive(req,res,a,auth);
  }
  if(req.url==='/api/signing/staff-reconciliation/hodoor/coded-status'){
   if(!approvedCoded)fail(404,'Not found');
   const cfg=gate(req,{write:req.method==='POST'});
   const before=await auth.profile(a);
   if(!['GET','POST'].includes(req.method)||before.id!==a.id||before.role!=='manager'||a.id!==cfg.manager)fail(403,'Scoped manager only');
   const b=req.method==='POST'?await json(req):null,c=await pool.connect();let checkpoint; 
   try{
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await deployment.actor(c,a,['manager'],{managerOnly:true});
    if(b){
     if(Object.keys(b).sort().join()!=='codes,registry'||!/^[a-f0-9]{64}$/.test(b.registry||'')||!Array.isArray(b.codes)||!b.codes.length||b.codes.length>1000||b.codes.some(x=>!Number.isSafeInteger(x)||x<1||x>2147483647)||new Set(b.codes).size!==b.codes.length)fail(400,'Coded registry status only');
     const anchor=await c.query('SELECT fingerprint FROM hani_hodoor_v2_binding_registry WHERE school=$1',[cfg.school]);
     if(anchor.rows[0]?.fingerprint!==b.registry)fail(409,'Verified local registry required');
     const rows=await c.query('SELECT code FROM hani_hodoor_v2_binding WHERE school=$1 AND code=ANY($2::integer[])',[cfg.school,b.codes]);
     if(rows.rowCount!==b.codes.length)fail(409,'Review new teacher mappings before download');
    }
    const bounds=(await c.query("SELECT max(to_day)::text AS day,(now() AT TIME ZONE 'Asia/Riyadh')::date::text AS today FROM hani_hodoor_v2_batch WHERE school=$1",[cfg.school])).rows[0],day=bounds?.day||null;
    const terms=(await c.query("SELECT from_day::text AS day FROM hani_academic_terms WHERE school=$1 AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND (now() AT TIME ZONE 'Asia/Riyadh')::date BETWEEN from_day AND to_day",[cfg.school])).rows;
    const pending=(await c.query(`WITH latest AS (
 SELECT DISTINCT ON (teacher,day) teacher,day,status FROM hani_hodoor_v2_portal WHERE school=$1 ORDER BY teacher,day,revision DESC
 ), observed AS (
 SELECT r.teacher,r.day,r.payload FROM hani_hodoor_v2_current x JOIN hani_hodoor_v2_revision r ON r.school=x.school AND r.record_key=x.record_key AND r.source_version=x.source_version
 WHERE x.school=$1 AND r.source_type='attendance'
 )
 SELECT min(l.day)::text AS day FROM latest l LEFT JOIN observed o ON o.teacher=l.teacher AND o.day=l.day
 WHERE l.status IN ('reported','verified') AND COALESCE(o.payload->>'state','absent') IN ('absent','unrecorded')
 AND l.day<(now() AT TIME ZONE 'Asia/Riyadh')::date`,[cfg.school])).rows[0]?.day||null;
 checkpoint={latestDay:day,termFrom:terms.length===1?terms[0].day:null,pendingDay:pending};
    // Use the same bounded calculator as the installed Edge source and the
    // database transaction's Riyadh date, including a null recommendation if
    // the date interval cannot be safely exported.
    const {approvedPeriod}=require('./hodoor/extension/period.js');
    let recommendedPeriod=null;
    if(/^20\d\d-\d\d-\d\d$/.test(bounds?.today||'')){
     try{recommendedPeriod=approvedPeriod(null,checkpoint,new Date(bounds.today+'T12:00:00+03:00'));}catch{}
    }
    checkpoint.recommendedPeriod=recommendedPeriod;
    await c.query('COMMIT');
   }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
   const after=await auth.profile(a);if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify({ready:true,mode:'approved-coded',...checkpoint}));
  }
  if(req.url==='/api/signing/staff-reconciliation/hodoor/coded-bindings'){
   if(!approvedCoded)fail(404,'Not found');
   const cfg=gate(req,{write:true});
   const before=await auth.profile(a);
   if(req.method!=='POST'||before.id!==a.id||before.role!=='manager'||a.id!==cfg.manager)fail(403,'Scoped manager only');
   const result=await require('./hodoor/server/binding.cjs').syncCoded(pool,a,await json(req));
   const after=await auth.profile(a);if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(result));
  }
  const codedAction=/^\/api\/signing\/staff-reconciliation\/hodoor\/coded-pair\/(preview|commit)$/.exec(req.url);
  if(codedAction){
   const cfg=gate(req,{write:true});
   const local=req.socket.remoteAddress==='127.0.0.1'&&req.headers.host==='127.0.0.1:8443';
   if(req.method!=='POST'||!req.socket.encrypted&&!local||req.headers.origin!==(req.socket.encrypted?'https':'http')+'://'+req.headers.host)fail(403,'Verified origin required');
   const profile=await auth.profile(a);if(profile.id!==a.id||profile.role!=='manager'||a.id!==cfg.manager)fail(403,'Scoped manager only');
   const b=await json(req),preview=codedAction[1]==='preview';
   if(preview?Object.keys(b).sort().join()!=='envelope':Object.keys(b).sort().join()!=='acknowledgeChanges,envelope,reviewToken'||typeof b.acknowledgeChanges!=='boolean'||!/^[a-f0-9]{64}$/.test(b.reviewToken||''))fail(400,'Coded envelope request required');
   codedTransport??=require('./hodoor/server/coded-pair-transport.cjs').openSyntheticTransport(pool);
   const result=preview?await codedTransport.preview(a,b.envelope):await codedTransport.commit(a,b.envelope,b.reviewToken,{acknowledgeChanges:b.acknowledgeChanges});
   const after=await auth.profile(a);if(after.id!==a.id||after.role!=='manager')fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(result));
  }
  const receiptAction=/^\/api\/signing\/staff-reconciliation\/hodoor\/pair\/(preview|commit)$/.exec(req.url);
  if(receiptAction){
   if(!pool||!isLocalPreview()||deployment.configuration().mode!=='synthetic')fail(404,'Not found');
   if(req.method!=='POST'||req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:8443'||req.headers.origin!=='http://127.0.0.1:8443')fail(403,'Local origin required');
   const profile=await auth.profile(a);
   if(profile.id!==a.id||profile.role!=='manager'||a.id!=='acceptance-manager')fail(403,'Synthetic manager only');
   const b=await json(req);
   const allowed=receiptAction[1]==='preview'?['receipt']:['receipt','reviewToken','acknowledgeChanges'];
   if(Object.keys(b).some(k=>!allowed.includes(k))||!/^[a-f0-9]{64}$/.test(b.receipt||''))fail(400,'Invalid receipt request');
   receiptImport??=require('./hodoor/server/receipt-import.cjs').openReceiptImport(pool);
   const result=receiptAction[1]==='preview'?await receiptImport.preview(a,b.receipt):await receiptImport.commit(a,b.receipt,b.reviewToken,{acknowledgeChanges:b.acknowledgeChanges===true});
   const after=await auth.profile(a);if(after.id!==a.id||after.role!=='manager')fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('Content-Type','application/json; charset=utf-8');
   return res.end(JSON.stringify(result));
  }
  if(req.url==='/api/signing/staff-reconciliation/hodoor/learning-portal'){
   gate(req,{write:true});
   if(req.method!=='POST'||req.headers.origin!==(req.socket.encrypted?'https':'http')+'://'+req.headers.host)fail(403,'Origin required');
   const before=await auth.profile(a);if(before.id!==a.id||!['manager','teacher'].includes(before.role))fail(403,'Forbidden');
   const result=await require('./hodoor/server/portal-declaration.cjs').open(pool).declare(a,await json(req));
   const after=await auth.profile(a);if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('Content-Type','application/json; charset=utf-8');
   return res.end(JSON.stringify(result));
  }
  if(new URL(req.url,'http://localhost').pathname==='/api/signing/staff-reconciliation/hodoor/draft'){
   gate(req,{write:true});
   if(req.method!=='POST'||req.headers.origin!==(req.socket.encrypted?'https':'http')+'://'+req.headers.host)fail(403,'Origin required');
   const before=await auth.profile(a);if(before.id!==a.id||before.role!=='manager')fail(403,'Manager only');
   const body=await require('./hodoor/server/v590.cjs').createDraft(pool,req,a,await json(req));
   const after=await auth.profile(a);if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
   return res.end(JSON.stringify(body));
  }
  if(new URL(req.url,'http://localhost').pathname==='/api/signing/staff-reconciliation/hodoor/report.pdf'){
   gate(req);
   const before=await auth.profile(a);if(before.id!==a.id||!['manager','teacher'].includes(before.role)||req.method!=='GET')fail(403,'Forbidden');
   const bytes=await require('./hodoor/server/v590.cjs').reportPdf(pool,req,a),after=await auth.profile(a);
   if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','inline');return res.end(bytes);
  }
  if(new URL(req.url,'http://localhost').pathname==='/api/signing/staff-reconciliation/hodoor/stage.pdf'){
   gate(req);
   const before=await auth.profile(a);if(before.id!==a.id||before.role!=='manager'||req.method!=='GET')fail(403,'Manager only');
   const bytes=await require('./hodoor/server/v590.cjs').stagePdf(pool,req,a);
   const after=await auth.profile(a);if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','inline');return res.end(bytes);
  }
  const endpoint=new URL(req.url,'http://localhost').pathname.match(/^\/api\/signing\/staff-reconciliation\/hodoor\/(report|roster)$/);
  if(endpoint){
   gate(req);
   const before=await auth.profile(a);
   if(before.id!==a.id||!['teacher','manager'].includes(before.role))fail(403,'Forbidden');
   const body=await require('./hodoor/server/v590.cjs').read(pool,req,a,endpoint[1]);
   const after=await auth.profile(a);
   if(after.id!==before.id||after.role!==before.role)fail(403,'Account changed');
   res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
   return res.end(JSON.stringify(body));
  }
  // Approved-coded mode exposes no legacy evidence or workbook endpoints.
  if(approvedCoded)fail(404,'Not found');
  evidence??=require('./staff-evidence-store.cjs').openEvidence(pool,{enableTransfer});
  const profile=await auth.profile(a);if(profile.role!=='manager')fail(403,'Manager only');if(syntheticOnly){const q=await pool.query("SELECT 1 FROM hani_sign_accounts WHERE id=$1 AND id='acceptance-manager' AND school='hani-acceptance-synthetic' AND active=true AND role='manager'",[a.id]);if(!q.rowCount)fail(403,'Synthetic acceptance manager only')}
  const u=new URL(req.url,'http://localhost'),p=u.pathname.slice('/api/signing/staff-reconciliation'.length),q=u.searchParams,method=req.method;
  if(method!=='GET'&&method!=='POST')fail(405,'Method not allowed');
  // Cookie requests are protected by the central boundary; additionally reject foreign Origin here.
  if(method==='POST'&&req.headers.origin){
   const expected=(req.socket.encrypted?'https':'http')+'://'+req.headers.host;
   if(req.headers.origin!==expected)fail(403,'Forbidden origin');
  }
  let out;const item=p.match(/^\/evidence\/(evidence-[a-f0-9]{64})(?:\/(source|decision))?$/);
  if(method==='GET'&&p==='/summary')out=await evidence.summary(a,q.get('from'),q.get('to'));
  else if(method==='GET'&&(p==='/absence-report.xlsx'||p==='/attendance-actions.xlsx')){
   const combined=p==='/attendance-actions.xlsx',from=q.get('from'),to=q.get('to');
   const report=combined?await evidence.activityWorkbook(a,from,to):await evidence.transferPreview(a,from,to);
   const f=await require('./absence-report-xlsx.cjs').absenceReport(report,combined);
   const current=await auth.profile(a);if(current.role!=='manager'||current.id!==a.id)fail(403,'Manager only');
   res.setHeader('Content-Type',f.mime);
   res.setHeader('Content-Disposition','attachment; filename="'+f.name+'"');
   res.setHeader('Content-Length',f.bytes.length);return res.end(f.bytes);
  }
  else if(method==='GET'&&p==='/transfer-preview')out=await evidence.transferPreview(a,q.get('from'),q.get('to'));
  else if(method==='POST'&&p==='/transfer-commit'){if(!enableTransfer)fail(404,'Not found');out=await evidence.transfer(a,await json(req))}
  else if(method==='GET'&&p==='/evidence')out=await evidence.list(a,q.get('from'),q.get('to'));
  else if(method==='POST'&&p==='/evidence'){const b=await json(req);out=await evidence.create(a,b.evidence,bytes(b.file));res.statusCode=out.created?201:200}
  else if(method==='GET'&&item&&!item[2])out=await evidence.get(a,item[1]);
  else if(method==='GET'&&item&&item[2]==='source'){
   const f=await evidence.source(a,item[1]);const ext={'image/png':'png','image/jpeg':'jpg','application/pdf':'pdf'}[f.mediaType];
   res.setHeader('Content-Type',f.mediaType);res.setHeader('Content-Disposition','attachment; filename="'+item[1]+'.'+ext+'"');res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");res.setHeader('Content-Length',f.bytes.length);return res.end(f.bytes);
  }else if(method==='POST'&&item&&item[2]==='decision')out=await evidence.decide(a,item[1],await json(req));
  else if(method==='POST'&&['/hodoor/sheets','/hodoor/columns','/hodoor/values','/hodoor/preview','/hodoor/commit'].includes(p)){
   workbook??=require('./hodoor-workbook-service.cjs').openWorkbookService(pool);
   const b=await json(req),file=bytes(b.file);
   if(p==='/hodoor/sheets')out=await workbook.sheets(a,file);
   else if(p==='/hodoor/columns')out=await workbook.columns(a,file,b.options);
   else if(p==='/hodoor/values')out=await workbook.values(a,file,b.options);
   else if(p==='/hodoor/preview')out=await workbook.preview(a,file,b.options);
   else out=await workbook.commit(a,file,b.options);
  }else fail(404,'Not found');
  res.end(JSON.stringify(out));
 }
}
module.exports={openHttp};
