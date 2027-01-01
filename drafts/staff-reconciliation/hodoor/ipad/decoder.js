/* Isolated iPad parser candidate. No network, no persistence, no real roster.
   Schema adapted from V5.92 server/xlsx-preview.py. Not a production importer. */
'use strict';
(function(root){
const MAX=8*1024*1024, EXP=48*1024*1024, NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const fail=()=>{throw Error('Hodoor workbook needs review')};
const get=(o,k)=>o[k]??'';
const text=s=>String(s??'').trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x6f0?0x6f0:0x660)));
const utf=new TextDecoder('utf-8',{fatal:true});
const CRC_TABLE=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);return v>>>0});
function crc32(bytes){let v=0xffffffff;for(const b of bytes)v=(v>>>8)^CRC_TABLE[(v^b)&255];return (v^0xffffffff)>>>0}
async function unzip(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length>MAX||bytes.length<22)fail();
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break}
 if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))fail();
 const n=u16(end+10),size=u32(end+12),off=u32(end+16);
 if(n<1||n>128||off+size!==end)fail();
 let p=off,total=0;const out=new Map(),ranges=[];
 for(let i=0;i<n;i++){
  if(p+46>end||u32(p)!==0x02014b50)fail();
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),clen=u32(p+20),len=u32(p+24),nl=u16(p+28),xl=u16(p+30),cm=u16(p+32),disk=u16(p+34),local=u32(p+42);
  if((flags&1)||disk||![0,8].includes(method)||p+46+nl+xl+cm>end||len>EXP||(total+=len)>EXP||local+30>off||u32(local)!==0x04034b50)fail();
  const name=utf.decode(bytes.subarray(p+46,p+46+nl));
  if(!name||name.startsWith('/')||name.includes('\\')||name.split('/').includes('..')||/vbaProject|externalLinks|embeddings|activeX/i.test(name)||out.has(name)||u16(local+6)!==flags||u16(local+8)!==method)fail();
  const lnl=u16(local+26),lxl=u16(local+28),start=local+30+lnl+lxl;
  if(start+clen>off||utf.decode(bytes.subarray(local+30,local+30+lnl))!==name||ranges.some(([a,b])=>local<b&&start+clen>a))fail();
  ranges.push([local,start+clen]);let data;
  if(method===0){data=bytes.slice(start,start+clen);if(data.length!==len)fail()}
  else{
   const reader=new Blob([bytes.subarray(start,start+clen)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let parts=[],count=0;
   try{for(;;){const x=await reader.read();if(x.done)break;count+=x.value.byteLength;if(count>len||count>EXP)fail();parts.push(x.value)}}finally{await reader.cancel().catch(()=>{})}
   if(count!==len)fail();data=new Uint8Array(count);let at=0;for(const part of parts){data.set(part,at);at+=part.length}
  }
  if(crc32(data)!==crc)fail();
  out.set(name,data);p+=46+nl+xl+cm;
 }
 if(p!==end)fail();return out;
}
function xml(z,path){
 if(!z.has(path))fail();const s=utf.decode(z.get(path));if(/<!DOCTYPE|<!ENTITY/i.test(s))fail();const d=new DOMParser().parseFromString(s,'application/xml');
 if(d.getElementsByTagName('parsererror').length)fail();return d;
}
const tags=(node,name)=>Array.from(node.getElementsByTagNameNS(NS,name));
async function rowsFrom(bytes){
 const z=await unzip(bytes),workbook=xml(z,'xl/workbook.xml'),rels=xml(z,'xl/_rels/workbook.xml.rels');
 const sheets=tags(workbook,'sheet');if(sheets.length!==1)fail();
 const sheetId=sheets[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
 const relationships=Array.from(rels.getElementsByTagNameNS('http://schemas.openxmlformats.org/package/2006/relationships','Relationship'));
 if(relationships.some(r=>r.getAttribute('TargetMode')==='External'))fail();
 const rel=relationships.filter(r=>r.getAttribute('Id')===sheetId&&r.getAttribute('Type')?.endsWith('/worksheet'));if(rel.length!==1)fail();
 const target=rel[0].getAttribute('Target');if(!target||target.split('/').includes('..'))fail();
 const path=target.startsWith('/')?target.slice(1):'xl/'+target;
 if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path))fail();
 const shared=z.has('xl/sharedStrings.xml')?tags(xml(z,'xl/sharedStrings.xml'),'si').map(si=>tags(si,'t').map(t=>t.textContent).join('')):[];
 if(shared.length>200000)fail();
 const styleKinds=[];
 const date1904=['1','true'].includes(tags(workbook,'workbookPr')[0]?.getAttribute('date1904'));
 if(z.has('xl/styles.xml')){
  const styles=xml(z,'xl/styles.xml'),custom=new Map(tags(styles,'numFmt').map(f=>[Number(f.getAttribute('numFmtId')),f.getAttribute('formatCode')]));
  const builtinDate=new Set([14,15,16,17,22]), builtinTime=new Set([18,19,20,21,45,47]);
  const xfs=tags(styles,'cellXfs');
  if(xfs.length>1)fail();
  for(const xf of (xfs.length?tags(xfs[0],'xf'):[])){
   const id=Number(xf.getAttribute('numFmtId')),fmt=String(custom.get(id)??'').toLowerCase();
   // Only recognized, ordinary date/time formats. Duration and locale-specific
   // numerical formats stay rejected by the field validator.
   const clean=fmt.replace(/"[^"]*"|\\.|\[[^\]]*\]/g,'');
   const isDate=builtinDate.has(id)||/[yd]/.test(clean)&&/m/.test(clean);
   const isTime=builtinTime.has(id)||/h/.test(clean)&&/m/.test(clean);
   styleKinds.push(isDate?'date':isTime&&!/\[[hms]+\]/i.test(fmt)?'time':null);
  }
 }
 function styled(v,style){
  if(!styleKinds[style]||!/^\d+(?:\.\d+)?$/.test(v))return v;
  const serial=Number(v);if(!Number.isFinite(serial))fail();
  if(styleKinds[style]==='time'){
   if(serial<0||serial>=1)fail();const seconds=Math.round(serial*86400);if(seconds>=86400)fail();
   return String(Math.floor(seconds/3600)).padStart(2,'0')+':'+String(Math.floor(seconds%3600/60)).padStart(2,'0')
  }
  if(serial<1||serial>2958465||(!date1904&&Math.floor(serial)===60))fail();
  const days=Math.floor(serial),base=Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31);
  const dt=new Date(base+(days-(!date1904&&days>60?1:0))*864e5);
  return dt.toISOString().slice(0,10);
 }
 const sheet=xml(z,path),rows=[];let last=0;
 for(const row of tags(sheet,'row')){
  const rn=Number(row.getAttribute('r'));if(!Number.isInteger(rn)||rn<=last||rn>20000)fail();last=rn;
  const arr=[];while(rows.length<rn-1)rows.push([]);
  for(const c of tags(row,'c')){
   const a=/^([A-Z]{1,3})([0-9]+)$/.exec(c.getAttribute('r')||'');if(!a||Number(a[2])!==rn||tags(c,'f').length)fail();
   let col=0;for(const ch of a[1])col=26*col+ch.charCodeAt(0)-64;col--;
   if(col>=80||col<0||Object.hasOwn(arr,col))fail();
   const type=c.getAttribute('t'),v=tags(c,'v')[0]?.textContent??'';
   if(type==='s'){if(!/^\d+$/.test(v)||Number(v)>=shared.length)fail();arr[col]=shared[Number(v)]}
   else if(type==='inlineStr')arr[col]=tags(c,'t').map(t=>t.textContent).join('');
   else if(type==='str'||type==='d')arr[col]=v;
   else if(type==='n'||!type)arr[col]=styled(v,Number(c.getAttribute('s')||0));
   else fail();
  }rows.push(arr);
 }return rows;
}
const H={attendance:{identity:['السجل المدني'],date:['التاريخ'],state:['حالة التحضير'],arrival:['توقيت الحضور'],departure:['توقيت الإنصراف','توقيت الانصراف']},permissions:{identity:['السجل المدني'],request:['رقم الطلب'],status:['حالة الطلب'],type:['نوع الطلب','نوع الاستئذان'],from_date:['من تاريخ'],to_date:['إلى تاريخ','الى تاريخ'],from:['من وقت'],to:['إلى وقت','الى وقت']}};
const ATT={'غياب':'absent','مكتمل':'present','مكتملة':'present','دوام مكتمل':'present','إجازة سنوية':'leave','اجازة سنوية':'leave','إجازة عمل':'leave','استئذان طارئ':'present','استئذان عمل':'present','خروج تلقائي':'unrecorded','انصراف تلقائي':'unrecorded','إجازة مرضية':'leave'};
const PER={'مقبول':'approved','مرفوض':'rejected','تحت الإجراء':'pending','تحت الاجراء':'pending'};
const weekdays=[['sunday','الأحد','الاحد'],['monday','الاثنين','الإثنين'],['tuesday','الثلاثاء'],['wednesday','الأربعاء','الاربعاء'],['thursday','الخميس'],['friday','الجمعة'],['saturday','السبت']];
function day(value){
 let v=text(value),w,y,m,d;let r=/^(?:(\p{L}+)\s+)?(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/u.exec(v);
 if(r){w=r[1];d=+r[2];m=+r[3];y=+r[4];if(y<100)y+=2000}
 else{r=/^(\d{4})-(\d\d)-(\d\d)$/.exec(v);if(!r)fail();y=+r[1];m=+r[2];d=+r[3]}
 const dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d||w&&!weekdays[dt.getUTCDay()].includes(w.toLowerCase()))fail();
 return dt.toISOString().slice(0,10);
}
function clock(v){v=text(v);if(!v||v==='-')return '-';const m=/^(\d{1,2}):(\d\d)(?::\d\d)?$/.exec(v);if(!m||+m[1]>23||+m[2]>59)fail();return m[1].padStart(2,'0')+':'+m[2]}
const totals=new Set(['ساعات الدوام','ساعات الدوام الفعلي','تأخير حضور','انصراف مبكر','العمل الإضافي','العمل الإضافي الزائد','إضافي العطلات','النقص في الدوام','الاستئذانات','حضور مبكر']);
function decode(rows,kind,codes){
 if(!Object.hasOwn(H,kind)||!(codes instanceof Map))fail();
 const candidates=[];
 for(const [i,row] of rows.slice(0,12).entries()){
  const mapped={};for(const [key,aliases] of Object.entries(H[kind])){const found=Array.from(row.entries()).filter(([,v])=>aliases.includes(text(v)));if(found.length===1)mapped[key]=found[0][0]}
  if(Object.keys(mapped).length===Object.keys(H[kind]).length)candidates.push([i,mapped]);
 }
 if(candidates.length!==1)fail();const [first,cols]=candidates[0],result=[];
 for(const row of rows.slice(first+1)){
  const g=k=>text(row[cols[k]]),id=g('identity');if(!id){if(row.some(v=>text(v)))fail();continue}
  if(kind==='attendance'&&['المجموع','الإجمالي'].includes(id)&&['date','state','arrival','departure'].every(k=>!g(k))&&row.every((v,j)=>!text(v)||j===cols.identity||totals.has(text(rows[first][j]))))continue;
  if(Object.keys(cols).some(k=>g(k).startsWith('=')))fail();
  const teacher=codes.get(id);if(!Number.isSafeInteger(teacher)||teacher<1)fail();
  if(kind==='attendance'){
   const state=ATT[g('state')];if(!state||!Object.hasOwn(ATT,g('state')))fail();
   result.push({teacher,day:day(g('date')),state,arrival:clock(g('arrival')),departure:clock(g('departure'))});
  }else{
   const status=PER[g('status')];if(!status||!Object.hasOwn(PER,g('status')))fail();
   const a=day(g('from_date')),b=day(g('to_date')),f=clock(g('from')),t=clock(g('to')),req=g('request'),type=['شخصي','مهمة عمل'].includes(g('type'))?g('type'):'أخرى';
   if(a>b||Date.parse(b)-Date.parse(a)>366*864e5||!/^[A-Za-z0-9_-]{1,100}$/.test(req))fail();
   if(a===b&&f!=='-'&&t!=='-'&&f<t)result.push({teacher,day:a,requestId:req,status,type,from:f,to:t});
   else if(a!==b||f==='-'||t==='-'){
    for(let ms=Date.parse(a);ms<=Date.parse(b);ms+=864e5){if(result.length>=20000)fail();result.push({teacher,day:new Date(ms).toISOString().slice(0,10),requestId:req,status,type,from:'-',to:'-',scope:a===b?'untimed-review':'range-review',originFromDay:a,originToDay:b,originFromClock:f,originToClock:t})}
   }else fail();
  }
 }return result;
}
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
async function syntheticPair(attBytes,permBytes,registry,from,to){
 // Deliberately synthetic; a future production adapter must reuse one verified
 // encrypted registry and pass server-side binding checks.
 if(!(registry instanceof Map)||Array.from(registry.keys()).some(k=>!/^TEST[-_A-Za-z0-9]{1,60}$/.test(k))||new Set(registry.values()).size!==registry.size)fail();
 if(day(from)!==from||day(to)!==to||from>to||Date.parse(to)-Date.parse(from)>366*864e5)fail();
 const attendance=decode(await rowsFrom(attBytes),'attendance',registry),permissions=decode(await rowsFrom(permBytes),'permissions',registry);
 if(!attendance.length)fail();const seen=new Map(),days=new Set();
 for(const r of attendance){if(r.day<from||r.day>to)fail();const k=JSON.stringify([r.teacher,r.day]),s=JSON.stringify(r);if(seen.has(k)&&seen.get(k)!==s)fail();seen.set(k,s);days.add(k)}
 const att=[...seen.values()].map(JSON.parse);seen.clear();
 const active=att.map(r=>r.day).sort(),staff=new Set(att.map(r=>r.teacher)),dropped=new Set(),kept=new Set();
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(7),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 for(const r of permissions){
  const sourceKey=JSON.stringify([r.teacher,r.requestId]);
  if(r.scope){
   if(!staff.has(r.teacher))fail();
   if(r.day<active[0]||r.day>active.at(-1)||r.day<from||r.day>to){dropped.add(sourceKey);continue}
   kept.add(sourceKey)
  }else if(r.day<from||r.day>to||!days.has(JSON.stringify([r.teacher,r.day])))fail();
  r.requestId=hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('request:'+r.requestId)));
  const k=JSON.stringify([r.teacher,r.day,r.requestId]),s=JSON.stringify(r);if(seen.has(k)&&seen.get(k)!==s)fail();seen.set(k,s);
 }
 if([...dropped].some(x=>!kept.has(x)))fail();
 return {attendance:att,permissions:[...seen.values()].map(JSON.parse)};
}



// Synthetic rehearsal of the V5 coded envelope. The local registry must be
// provisioned separately. Never allocate a number from spreadsheet row order.
 const bytes=s=>new TextEncoder().encode(s);
 const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
 const sha=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(v))),n=>n.toString(16).padStart(2,'0')).join('');
 const ascii=v=>JSON.stringify(v).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 const compare=(a,b)=>a.teacher-b.teacher||(a.day<b.day?-1:a.day>b.day?1:0)||
  (a.requestId<b.requestId?-1:a.requestId>b.requestId?1:0);
 async function syntheticEnvelope(pair,registry){
  if(!(registry instanceof Map)||!registry.size||registry.size>1000||
   [...registry.values()].some(n=>!Number.isSafeInteger(n)||n<1||n>2147483647))throw Error('Invalid test registry');
  const mapping=new Map(registry);
  const {attendance,permissions}=await syntheticPair(pair.attendance,pair.permissions,mapping,pair.from,pair.to);
  if(attendance.length+permissions.length>20000)throw Error('Oversize');
  attendance.sort(compare);permissions.sort(compare);
  const extended=permissions.some(r=>r.scope);
  const files={
   attendance:attendance.map(r=>[r.teacher,r.day,r.state,r.arrival,r.departure]),
   permissions:permissions.map(r=>[r.teacher,r.day,r.requestId,r.status,r.type,r.from,r.to,
    ...(extended?[r.scope,r.originFromDay,r.originToDay,r.originFromClock,r.originToClock]:[])])
  };
  const days=attendance.map(r=>r.day).sort();
  const payload={schema:1,registry:await sha('synthetic-ipad:'+JSON.stringify([...mapping].sort((a,b)=>a[1]-b[1]))),
   receipt:await sha(ascii(files)),from:days[0],to:days.at(-1),
   attendanceDigest:await sha(ascii(files.attendance)),permissionDigest:await sha(ascii(files.permissions)),attendance,permissions};
  return {...payload,digest:await sha(JSON.stringify(canonical(payload)))};
 }
 async function syntheticDelivery(pair,registry,receiver){
  const envelope=await syntheticEnvelope(pair,registry);
  const ack=await receiver(structuredClone(envelope));
  if(ack?.id!==envelope.digest||typeof ack.duplicate!=='boolean'||typeof ack.pendingReview!=='boolean')
   throw Error('Missing or mismatched receipt');
  return {receipt:envelope.receipt,duplicate:ack.duplicate,state:ack.pendingReview?'review':ack.duplicate?'duplicate':'received'};
 }
 root.HodoorIPadPrototype=Object.freeze({syntheticPair,syntheticEnvelope,syntheticDelivery});
})(globalThis);
