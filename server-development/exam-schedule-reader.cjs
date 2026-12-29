'use strict';
const {spawn}=require('node:child_process');
const {createHash}=require('node:crypto');
// The PDF is the source of truth; derive all cells from its text coordinates.
// Scanned PDFs, ambiguous rows, missing date/period, duplicate subjects, and
// unrecognizable table geometry fail closed. No school dates or subjects seeded.
let activeExtract=0;
const VERSION=2,MAX=10*1024*1024,MAX_XML=10*1024*1024,TIMEOUT=10000;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const bad=message=>fail(422,'تعذر قراءة جدول الاختبارات: '+message);
const digits=s=>String(s).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
const normalized=s=>digits(String(s).normalize('NFKC').replace(/[\p{M}\p{Cf}\u0640]/gu,'')).trim();
const compact=s=>normalized(s).replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[^\p{L}\p{N}]/gu,'');
const grades=new Map([['الاول',1],['اول',1],['الاولى',1],['اولي',1],['الثاني',2],['ثاني',2],['الثانية',2],['الثالث',3],['ثالث',3],['الثالثة',3],['الرابع',4],['رابع',4],['الرابعة',4],['الخامس',5],['خامس',5],['الخامسة',5],['السادس',6],['سادس',6],['السادسة',6]]);
const days=new Map([['الاحد',0],['احد',0],['الاثنين',1],['الاثنان',1],['اثنين',1],['الثلاثاء',2],['الثثاء',2],['الثلاثا',2],['ثلاثاء',2],['الاربعاء',3],['الاربع',3],['اربعاء',3],['الخميس',4],['خميس',4],['الجمعة',5],['جمعة',5],['السبت',6],['سبت',6]]);
const weekdays=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const strictIso=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const decode=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,e)=>e[0]==='#'?String.fromCodePoint(e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1))):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[e.toLowerCase()]);
const nattr=(tag,name)=>{const v=tag.match(new RegExp('(?:^|\\s)'+name+'="([^"]+)"'));return v?Number(v[1]):NaN;};
const median=a=>{if(!a.length)return 0;let s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
const groupLines=(words,tol=2.8)=>{
 const groups=[];for(const w of [...words].sort((a,b)=>a.y-b.y||a.x-b.x)){const g=groups.at(-1);if(!g||Math.abs(g.y-w.y)>tol)groups.push({y:w.y,words:[w]});else{g.words.push(w);g.y=g.words.reduce((sum,v)=>sum+v.y,0)/g.words.length;}}
 return groups.map(g=>({...g,words:g.words.sort((a,b)=>a.x-b.x)}));
};
function parseXml(xml){
 const pages=[];for(const p of xml.matchAll(/<page\b([^>]*)>([\s\S]*?)<\/page>/g)){
  if(pages.length>=20)bad('عدد الصفحات أكبر من الحد المسموح.');
  const width=nattr(p[1],'width'),height=nattr(p[1],'height');if(!Number.isFinite(width)||!Number.isFinite(height)||width<100||height<100||width>5000||height>5000)bad('أبعاد صفحة غير صحيحة.');
  const words=[];for(const w of p[2].matchAll(/<word\b([^>]*)>([\s\S]*?)<\/word>/g)){
   if(words.length>=15000)bad('كمية النص أكبر من الحد المسموح.');
   const [x,X,y0,y1]=['xMin','xMax','yMin','yMax'].map(k=>nattr(w[1],k));if(![x,X,y0,y1].every(Number.isFinite)||X<x||y1<y0||x< -2||X>width+2||y0< -2||y1>height+2)bad('إحداثيات النص غير واضحة.');
   const raw=decode(w[2]);if(!normalized(raw))continue;words.push({x,X,y0,y1,y:(y0+y1)/2,h:y1-y0,cx:(x+X)/2,t:raw});
  }
  pages.push({width,height,words});
 }
 if(!pages.length||!pages.some(p=>p.words.length))bad('الملف لا يحتوي على نص قابل للاستخراج، أرفق PDF نصيًا.');
 return pages;
}
function textIn(words,reverse){
 let text='',last=null;
 for(const w of [...words].sort((a,b)=>b.x-a.x)){
  let value=w.t;
  // Poppler emits Arabic visual-order tokens in many Arabic PDF generators.
  // Reverse only Arabic-bearing fragments; numeric date/time tokens stay intact.
  if(reverse&&/[\p{Script=Arabic}]/u.test(value)&&!/^[٠-٩۰-۹\d/:.\-–]+$/u.test(value))value=Array.from(value).reverse().join('');
  let gap=last?last.x-w.X:0;const limit=Math.max(1.5,Math.min(w.h,last?.h||w.h)*.10);
  if(last&&gap>limit)text+=' ';
  text+=value;last=w;
 }
 return normalized(text);
}
function runs(words){
 const r=[];for(const w of [...words].sort((a,b)=>a.x-b.x)){const g=r.at(-1),threshold=Math.max(7,Math.min(16,w.h*.65));if(!g||w.x-g.X>threshold)r.push({x:w.x,X:w.X,words:[w]});else{g.words.push(w);g.X=Math.max(g.X,w.X);}}return r.map(x=>({...x,cx:(x.x+x.X)/2}));
}
function gradeOf(text){let key=compact(text).replace(/^الصف/,'').replace(/^صف/,'');if(/^[1-6]$/.test(key))return Number(key);return grades.get(key)||null;}
const isTime=t=>['الزمن','الوقت','الفترة','وقت الاختبار','زمن الاختبار'].map(compact).includes(compact(t));
const isDay=t=>['اليوم','التاريخ','اليوم والتاريخ','اليوم التاريخ'].map(compact).includes(compact(t));
function header(page){
 let candidates=[];
 for(const reverse of [true,false]){
  const lines=groupLines(page.words);
  for(const line of lines){
   const gr=[],times=[],dayCandidates=[];
   for(const r of runs(line.words)){const t=textIn(r.words,reverse),g=gradeOf(t);if(g)gr.push({...r,grade:g});else if(isTime(t))times.push(r);else if(isDay(t))dayCandidates.push(r);}
   if(!gr.length||times.length!==1||new Set(gr.map(g=>g.grade)).size!==gr.length)continue;
   const h=median(line.words.map(w=>w.h));
   // Table headings may have a merged Arabic diagonal cell whose day label
   // is slightly below the grade/time heading (as in the approved PDF).
   for(const next of lines){if(next===line||Math.abs(next.y-line.y)>Math.max(20,h*1.35))continue;for(const r of runs(next.words))if(isDay(textIn(r.words,reverse)))dayCandidates.push(r);}
   if(dayCandidates.length===2&&Math.abs(dayCandidates[0].cx-dayCandidates[1].cx)<h)dayCandidates.splice(1,1);
   if(dayCandidates.length!==1)continue;
   const columns=[...gr.map(g=>({kind:'grade',grade:g.grade,cx:g.cx})),{kind:'time',cx:times[0].cx},{kind:'day',cx:dayCandidates[0].cx}].sort((a,b)=>a.cx-b.cx);
   const gaps=columns.slice(1).map((c,i)=>c.cx-columns[i].cx);if(gaps.some(g=>g<Math.max(12,h*.75)))continue;
   candidates.push({columns,reverse,minY:line.y+Math.max(8,h*.9),headerY:line.y,h,score:gr.length});
  }
 }
 // Both directions can score on numeric-only headers. Prefer the direction
 // evidenced by Arabic labels, and reject ties with different grade geometry.
 if(!candidates.length)return null;
 candidates.sort((a,b)=>b.score-a.score||a.headerY-b.headerY);
 const best=candidates[0],other=candidates.find(c=>c.score===best.score&&Math.abs(c.headerY-best.headerY)>best.h*1.5);if(other)bad('ظهر أكثر من جدول في صفحة واحدة.');
 return best;
}
function column(w,columns){let i=0;for(let j=1;j<columns.length;j++){if(Math.abs(w.cx-columns[j].cx)<Math.abs(w.cx-columns[i].cx))i=j;}return columns[i];}
function range(text){
 const matches=[...digits(text).matchAll(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/g)];
 if(!matches.length)return null;
 if(matches.length!==2||!/[-–—−]|إلى|الى|حتى/.test(text))bad('زمن اختبار غير مكتمل.');
 const mins=matches.map(m=>{const h=Number(m[1]),mm=Number(m[2]);if(h>23||mm>59)bad('وقت الاختبار غير صحيح.');return h*60+mm;}).sort((a,b)=>a-b);
 if(mins[0]===mins[1]||mins[1]-mins[0]>8*60)bad('مدة اختبار غير صحيحة.');
 const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 return {start:fmt(mins[0]),end:fmt(mins[1])};
}
const hijriFmt=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura',{timeZone:'UTC',year:'numeric',month:'numeric',day:'numeric'});
function hijriDate(year,month,day){
 if(year<1300||year>1600||month<1||month>12||day<1||day>30)bad('تاريخ هجري غير صحيح.');
 const estimate=year*0.970224+621.5774+(month-1)/12;
 const guess=Date.UTC(Math.floor(estimate),Math.floor((estimate%1)*12),1);
 for(let d=guess-100*864e5;d<=guess+100*864e5;d+=864e5){const dt=new Date(d),parts=Object.fromEntries(hijriFmt.formatToParts(dt).map(x=>[x.type,x.value]));if(Number(parts.year)===year&&Number(parts.month)===month&&Number(parts.day)===day)return dt.toISOString().slice(0,10);}
 bad('تعذر مطابقة التاريخ الهجري مع تقويم أم القرى.');
}
function getDate(dayLines,reverse,scope){
 let weekday=null,datesFound=[];
 for(const line of dayLines){
  const raw=line.words.map(w=>w.t).join(' '),t=textIn(line.words,reverse);
  for(const m of digits(raw).matchAll(/(?<!\d)(\d{1,4})\s*[/\-]\s*(\d{1,2})\s*[/\-]\s*(\d{1,4})(?!\d)/g)){
   let a=Number(m[1]),b=Number(m[2]),c=Number(m[3]),year,month,day;
   if(m[1].length===4&&m[3].length<=2){year=a;month=b;day=c;}
   else if(m[3].length===4&&m[1].length<=2){year=c;month=b;day=a;}
   else bad('صيغة التاريخ غير واضحة.');
   let date;if(year>=1900&&year<=2200){date=[year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');if(!strictIso(date))bad('تاريخ ميلادي غير صحيح.');}else date=hijriDate(year,month,day);
   datesFound.push(date);
  }
  const key=compact(t).replace(/\d+/g,'').replace(/ه[ـ]?$/,'');const wd=days.get(key);
  if(wd!==undefined){if(weekday!==null&&weekday!==wd)bad('وجد أكثر من يوم في الفترة.');weekday=wd;}
 }
 datesFound=[...new Set(datesFound)];if(datesFound.length!==1||weekday===null)bad('كل فترة تحتاج تاريخًا ويومًا واضحين في الصف نفسه؛ راجع الخلايا المدمجة أو الفارغة.');
 const date=datesFound[0];if(new Date(date+'T12:00:00Z').getUTCDay()!==weekday)bad('اليوم لا يوافق التاريخ '+date+'.');
 if(scope&&(scope.from&&date<scope.from||scope.to&&date>scope.to))bad('تاريخ الاختبار خارج نطاق الفصل المعتمد: '+date+'.');
 return {date,weekday:weekdays[weekday]};
}
function subjectCell(lines,reverse){
 const texts=lines.map(l=>textIn(l.words,reverse)).filter(Boolean).filter(t=>!/^[-–—.\s]+$/.test(t));
 if(!texts.length)return null;
 let central=false,markerSeen=false,subject=[];
 for(let t of texts){
  const k=compact(t);if(['اختبارمركزي','اختبارمركزى','مركزي','مركزى','اختبارغيرمركزي','غيرمركزي','محلي','اختبارمحلي'].includes(k)){if(markerSeen)bad('تكرار إشارة نوع الاختبار.');markerSeen=true;central=!/غير|محلي/.test(k);continue;}
  const inline=t.match(/\(?\s*(?:اختبار\s*)?(?:غير\s*)?مركزي\s*[()]*\s*$/);
  if(inline&&inline.index>0){if(markerSeen)bad('تكرار إشارة نوع الاختبار.');markerSeen=true;central=!/غير/.test(inline[0]);t=t.slice(0,inline.index).replace(/^[()\s]+|[()\s]+$/g,'').trim();}
  if(/[\p{N}]/u.test(t)||t.length>100||!/[\p{Script=Arabic}A-Za-z]/u.test(t))bad('اسم مادة غير واضح: '+t+'.');
  subject.push(t);
 }
 if(subject.length!==1)bad('وجد أكثر من سطر للمادة دون تحديد؛ راجع الجدول.');
 return {subject:subject[0].replace(/\s+/g,' '),central};
}
function parseTable(page,h,scope){
 const {columns,reverse}=h;
 const below=page.words.filter(w=>w.y>h.minY);
 const time=columns.find(c=>c.kind==='time');
 const timeLines=groupLines(below.filter(w=>column(w,columns)===time));
 const periods=[];
 for(const l of timeLines){const t=textIn(l.words,reverse);const matched=range(t);if(matched)periods.push({...matched,y:l.y,h:median(l.words.map(w=>w.h))});}
 if(!periods.length)bad('لم تُحدَّد فترات زمنية تحت رأس الجدول.');
 if(periods.length>80)bad('عدد الفترات أكبر من الحد المسموح.');
 const result=[],typical=median(periods.slice(1).map((p,i)=>p.y-periods[i].y))||Math.max(30,h.h*2.2);
 for(let i=0;i<periods.length;i++){
  const p=periods[i],before=periods[i-1],after=periods[i+1];
  const y0=before?(before.y+p.y)/2:Math.max(h.minY,p.y-typical*.52),y1=after?(after.y+p.y)/2:Math.min(page.height,p.y+typical*.52);
  if(y1-y0<Math.max(12,p.h*.65))bad('تداخل رأسي بين الفترات.');
  const row=below.filter(w=>w.y>=y0&&w.y<y1);
  const day=columns.find(c=>c.kind==='day'),info=getDate(groupLines(row.filter(w=>column(w,columns)===day)),reverse,scope);
  const subjects=[];
  for(const c of columns.filter(c=>c.kind==='grade')){const s=subjectCell(groupLines(row.filter(w=>column(w,columns)===c)),reverse);if(s)subjects.push({grade:c.grade,...s});}
  if(!subjects.length)bad('فترة بلا مادة محددة.');
  subjects.sort((a,b)=>a.grade-b.grade);result.push({...info,start:p.start,end:p.end,subjects});
 }
 return result;
}
function parse(xml,scope={}){
 const pages=parseXml(xml),rows=[];
 for(const page of pages){const h=header(page);if(h)rows.push(...parseTable(page,h,scope));}
 if(!rows.length)bad('لم يُعثر على رأس جدول واضح للصفوف واليوم والزمن.');
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
 for(let i=0;i<rows.length;i++){const a=rows[i],b=rows[i-1];if(b&&a.date===b.date&&a.start<b.end)bad('توجد فترات متداخلة في التاريخ '+a.date+'.');}
 return rows;
}
function extract(bytes){
 return new Promise((resolve,reject)=>{
  const proc=spawn('pdftotext',['-bbox-layout','-enc','UTF-8','-','-'],{stdio:['pipe','pipe','pipe'],env:{...process.env,LC_ALL:'C.UTF-8'}});
  let parts=[],n=0,err='',done=false,timer;
  function finish(e,value){if(done)return;done=true;clearTimeout(timer);if(e){try{proc.kill('SIGKILL');}catch{}reject(e);}else resolve(value);}
  timer=setTimeout(()=>finish(Object.assign(Error('انتهت مهلة قراءة جدول الاختبارات.'),{status:422})),TIMEOUT);
  proc.stdout.on('data',d=>{n+=d.length;if(n>MAX_XML)finish(Object.assign(Error('حجم النص المستخرج أكبر من الحد المسموح.'),{status:422}));else parts.push(d);});
  proc.stderr.on('data',d=>{if(err.length<1024)err+=d.toString('utf8').slice(0,1024-err.length);});
  proc.on('error',()=>finish(Object.assign(Error('خدمة قراءة جدول PDF غير جاهزة.'),{status:503})));
  proc.on('close',code=>{if(code!==0)finish(Object.assign(Error('تعذر استخراج النص من PDF؛ الملف قد يكون تالفًا أو مقفلاً.'),{status:422}));else finish(null,Buffer.concat(parts).toString('utf8'));});
  proc.stdin.on('error',()=>{});proc.stdin.end(bytes);
 });
}
async function read(file,scope){
 if(!file||typeof file!=='object'||typeof file.name!=='string'||!file.name.toLowerCase().endsWith('.pdf')||file.name.length>240||/[\\/\p{Cc}]/u.test(file.name)||typeof file.data!=='string'||file.data.length>Math.ceil(MAX/3)*4)fail(400,'أرفق ملف PDF صالحًا حتى عشرة ميغابايت.');
 if(file.type&&file.type!=='application/pdf'||file.mime&&file.mime!=='application/pdf')fail(400,'نوع المرفق ليس PDF.');
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)||file.data.length%4!==0)fail(400,'ترميز المرفق غير صحيح.');
 const bytes=Buffer.from(file.data,'base64');if(bytes.length<16||bytes.length>MAX||bytes.toString('base64')!==file.data||!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))fail(400,'مرفق PDF غير صالح.');
 if(activeExtract>=2)fail(429,'خدمة قراءة الجدول مشغولة، أعد المحاولة بعد لحظات.');
 activeExtract++;let xml;try{xml=await extract(bytes);}finally{activeExtract--;}
 const rows=parse(xml,scope);return {name:file.name.normalize('NFC'),bytes,sha256:createHash('sha256').update(bytes).digest('hex'),parserVersion:VERSION,rows};
}
module.exports={read,parse,parseXml,extract,VERSION};
