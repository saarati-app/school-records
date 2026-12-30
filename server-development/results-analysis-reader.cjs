'use strict';
const {spawn}=require('node:child_process'),{norm}=require('./results-analysis-model.cjs');
const num=v=>{const s=String(v??'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace('٫','.').trim();return /^\d+(?:\.\d+)?$/.test(s)?Number(s):null;};
const headerAliases={student:['اسم الطالب','الطالب','student','student name'],subject:['المادة','اسم المادة','subject'],score:['الدرجة','درجة الطالب','المجموع','score'],maximum:['الدرجة العظمى','الدرجة الكلية','من','maximum','max'],descriptor:['مستوى الإتقان','وصف الإتقان','مستوى الأداء','مستوى الطالب','التقدير الوصفي','descriptor'],status:['الحالة','status'],scale:['المقياس','scale'],period:['الفترة','الفترة الدراسية','نوع النتيجة','period']};
const getHeader=row=>Object.fromEntries(Object.entries(headerAliases).map(([k,labels])=>{const matches=row.map((x,i)=>labels.includes(norm(x).toLowerCase())?i:-1).filter(i=>i>=0);return [k,matches.length===1?matches[0]:matches.length>1?-2:-1];}));
const periodName=x=>{const s=norm(x).replace(/[٠١٢]/g,d=>'٠١٢'.indexOf(d));return ['1','الأولى','الفترة الأولى','الفترة 1','one'].includes(s)?'one':['2','الثانية','الفترة الثانية','الفترة 2','two'].includes(s)?'two':['ملخص الفصل','ملخص الفصل الدراسي','نتيجة الفصل الدراسي','النتيجة النهائية','نهائي','semester'].includes(s)?'semester':null;};
const absentWords=['غائب','غياب','غ','absent'],missingWords=['غير متاح','لم يرصد','غير مرصود','مفقود','ناقص','missing'];const descriptors=['مجتاز','غير مجتاز','متقن','غير متقن','متقن بدرجة عالية','متقن بدرجة متوسطة','لم يتقن','متميز','متقدم','متمكن','مبتدئ'];
function candidates(grid,roster,where,period=null){
 const rows=[];let header=null,warnings=[];for(let i=0;i<grid.length;i++){const cells=grid[i].map(v=>typeof v==='string'||typeof v==='number'?String(v):'');const h=getHeader(cells);if(h.student!==-1&&h.subject!==-1&&(h.score!==-1||h.descriptor!==-1||h.status!==-1)){if(Object.values(h).some(v=>v===-2)){header=null;warnings.push('عناوين أعمدة متكررة؛ راجع المصدر يدويًا.');}else header=h;continue;}if(!header)continue;
 const at=k=>header[k]>=0?cells[header[k]]?.trim()||'':'';if(!at('student')||!at('subject'))continue;
 if(period&&header.period>=0&&periodName(at('period'))!==period){warnings.push('صف '+where(i+1)+': فترة المصدر لا تطابق الفترة المختارة أو غير واضحة؛ راجع يدويًا.');continue;}
 const matches=roster.filter(s=>norm(s.name)===norm(at('student'))),score=num(at('score')),maximum=num(at('maximum'));let descriptor=at('descriptor');const rawStatus=norm(at('status')||at('score'));if(!descriptor&&matches.length===1&&matches[0].grade<=2&&descriptors.includes(rawStatus))descriptor=at('status')||at('score');
 const conflict=(absentWords.includes(rawStatus)||missingWords.includes(rawStatus))&&(score!==null||!!descriptor)||!!descriptor&&score!==null;const status=conflict?'missing':absentWords.includes(rawStatus)?'absent':missingWords.includes(rawStatus)?'missing':descriptor?'competency':score!==null?'score':'missing';if(conflict)warnings.push('صف '+where(i+1)+': تعارض الحالة مع الدرجة أو الوصف؛ يلزم التحقق من المصدر يدويًا.');
 rows.push({student:matches.length===1?matches[0].id:'',sourceName:at('student'),subject:at('subject'),status,score:status==='score'?score:null,maximum:status==='score'?maximum:null,descriptor:status==='competency'?descriptor:'',scale:at('scale'),sourceRef:where(i+1),followup:''});
 if(matches.length!==1||status==='missing'&&!missingWords.includes(rawStatus))warnings.push('صف '+where(i+1)+': يلزم تحقق يدوي من الطالب أو القيمة.');
 }return {rows,warnings};
}
let active=0;
async function readPdf(bytes){return new Promise((resolve,reject)=>{const p=spawn('pdftotext',['-layout','-enc','UTF-8','-','-'],{stdio:['pipe','pipe','ignore']});let done=false,n=0,parts=[];const end=(e,data)=>{if(done)return;done=true;clearTimeout(timer);if(e){p.kill('SIGKILL');reject(e);}else resolve(data);};const timer=setTimeout(()=>end(Error('timeout')),10000);p.on('error',end);p.stdin.on('error',()=>{});p.stdout.on('data',b=>{n+=b.length;if(n>1024*1024)return end(Error('limit'));parts.push(b);});p.on('close',c=>c?end(Error('PDF unreadable')):end(null,Buffer.concat(parts).toString('utf8')));p.stdin.end(bytes);});}
async function extract(file,roster,period=null){
 if(active>=2)throw Object.assign(Error('خدمة القراءة مشغولة، حاول بعد قليل.'),{status:503});active++;try{
 let rows=[],warnings=[],raw=[];if(file.mime==='application/pdf'){
  const txt=await readPdf(file.bytes);for(const [p,page] of txt.split('\f').entries()){if(!page.trim())continue;const ls=page.split('\n');raw.push({label:'صفحة '+(p+1),text:page.slice(0,16000)});const found=candidates(ls.map(l=>l.trim().split(/\s{2,}|\t+/)),roster,r=>'صفحة '+(p+1)+'، سطر '+r,period);rows.push(...found.rows);warnings.push(...found.warnings);}
 }else if(file.mime.endsWith('spreadsheetml.sheet')){
  const workbook=new(require('exceljs').Workbook)();await workbook.xlsx.load(file.bytes);let count=0;for(const s of workbook.worksheets){if(s.rowCount>2000||s.columnCount>100||count+s.rowCount>6000)throw Error('Excel too large');count+=s.rowCount;const grid=[];for(let i=1;i<=s.rowCount;i++){let cells=[];for(let j=1;j<=s.columnCount;j++){const v=s.getCell(i,j).value;cells.push(typeof v==='number'||typeof v==='string'?String(v):v&&Array.isArray(v.richText)?v.richText.map(x=>x.text).join(''):'');}grid.push(cells);}raw.push({label:s.name,text:grid.map(row=>row.join(' | ')).join('\n').slice(0,16000)});const found=candidates(grid,roster,r=>'ورقة '+s.name+'، صف '+r,period);rows.push(...found.rows);warnings.push(...found.warnings);}
 }else warnings.push('صيغة XLS القديمة لا تدعم القراءة الآلية؛ انقل القيم يدويًا من الملف الأصلي.');
 if(rows.length>1000)throw Error('too many rows');if(!rows.length)warnings.push('لم تُحدد أعمدة واضحة. استخدم المرجع الأصلي وأدخل القيم يدويًا؛ لا توجد درجات مفترضة.');
 return {rows,warnings,raw:raw.slice(0,40)};
 }catch(e){return {rows:[],warnings:['تعذرت القراءة الآلية الآمنة. راجع الملف وأدخل البيانات يدويًا دون افتراض درجات.'],raw:[]};}finally{active--;}
}
module.exports={extract,candidates,num};
