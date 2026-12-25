'use strict';
// One private, freshly rendered portfolio — no new persisted or cached evidence.
// Uses the established Ministry-only HTML renderer for all Arabic index pages.
const {PDFDocument,PDFName,PDFArray,PDFDict,pushGraphicsState,popGraphicsState,concatTransformationMatrix}=require('pdf-lib');
const {createHash}=require('node:crypto');
const {renderHtml,logo}=require('./accountability-pdf.cjs');
const LIMITS=Object.freeze({inputBytes:48*1024*1024,outputBytes:64*1024*1024,pages:250,imagePixels:20000000,rows:250});
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const tooLarge=()=>fail(413,'ملف الإنجاز أكبر من حد التصدير الآمن (٦٤ ميغابايت أو ٢٥٠ صفحة). لم يُقتطع أي شاهد؛ جميع الأصول محفوظة.');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arab=x=>String(x).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const clean=(v,n=200)=>String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,n);
const titleOf=r=>clean(r.title||r.name||'شاهد مرفق',160)||'شاهد مرفق';
const broken=r=>fail(422,'تعذر دمج شاهد «'+titleOf(r)+'». الأصل محفوظ؛ راجع المرفق قبل إعادة التصدير.');
const css='@page{size:A4 portrait;margin:15mm}html{direction:rtl;font:11.5pt/1.38 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}body{margin:0}.sheet{break-after:page}.sheet:last-child{break-after:auto}.cover{min-height:260mm;border:1.2pt solid #a9c8bd;padding:17mm 12mm;box-sizing:border-box;text-align:center;background:linear-gradient(180deg,#f3faf6 0%,#fff 58%)}.cover-logo{width:55mm;height:auto;margin:5mm auto 10mm}.ministry{font-size:12pt;line-height:1.5;color:#41655c}.cover h1{font-size:35pt;color:#174e42;margin:14mm 0 4mm}.cover h2{font-size:22pt;color:#1b7860;margin:0 0 8mm;overflow-wrap:anywhere}.year{font-size:13pt;margin:4mm 0}.stats{width:100%;table-layout:fixed;border-collapse:collapse;margin:12mm 0 8mm}.stats td{border:.6pt solid #adcec2;background:#e7f3ee;padding:5mm;font-size:11pt}.stats strong{display:block;font-size:19pt}.school{margin:0;color:#2d6b5a;font-size:12pt}.brand{font-size:10pt;color:#58796e;margin:13mm 0 0}.head{border-bottom:1.5pt solid #158675;padding:0 0 2mm;margin:0 0 4mm;color:#54786d;display:table;width:100%;font-size:10pt}.head span{display:table-cell;width:50%;overflow-wrap:anywhere}.head span+span{text-align:left}.section-badge{color:#51796d;font-size:11pt;margin:3mm 0 0}.section-title{font-size:21pt;color:#17584b;margin:0 0 4mm;line-height:1.25}.overview{width:100%;table-layout:fixed;border-collapse:collapse;font-size:11pt}.overview th,.overview td{border:.6pt solid #bfd7cd;padding:1.65mm 2.2mm;vertical-align:middle;overflow-wrap:anywhere}.overview th{background:#dfefe7}.overview .num{width:13%;text-align:center}.overview .count{width:18%;text-align:center}.overview tr{break-inside:avoid}.muted{color:#607c73;font-size:10pt}.lead{font-size:13pt;margin:6mm 0}.source-list{list-style:none;padding:0;margin:8mm 0}.source-list li{background:#f0f7f3;border:.65pt solid #bad6c8;border-radius:2mm;padding:4mm 5mm;margin:3mm 0;overflow-wrap:anywhere;break-inside:avoid}.source-list b{display:block;font-size:13pt}.source-list small{display:block;color:#577970}.item-title{font-size:18pt;color:#1a725c;margin:4mm 0}.badge{display:inline-block;background:#e6f3ed;padding:1.5mm 4mm;border-radius:2mm;color:#1b604d}';
function makeStructure(input,groups){
 const {title,ownerName,schoolName,year,scope,catalog}=input;
 const total=catalog.reduce((n,g)=>n+g.length-1,0),filled=groups.filter(g=>g.sources.length).length,count=groups.reduce((n,g)=>n+g.sources.length,0);
 const yearText=arab(year),termText=scope?.academicYear?' · العام الهجري '+arab(scope.academicYear)+' هـ · الفصل الدراسي '+(Number(scope.semester)===2?'الثاني':'الأول'):'';
 const header=()=>'<div class="head"><span>منظومتي المدرسية | '+esc(schoolName)+'</span><span>'+esc(ownerName)+' · <bdi>'+esc(yearText)+'</bdi></span></div>';
 const pages=[{html:'<section class="sheet"><div class="cover"><p class="ministry">المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء</p><img class="cover-logo" alt="شعار وزارة التعليم" src="'+logo+'"><p class="school">'+esc(schoolName)+'</p><h1>'+esc(title)+'</h1><h2>'+esc(ownerName)+'</h2><p class="year">العام الدراسي <bdi>'+esc(yearText)+'</bdi>'+esc(termText)+'</p><table class="stats"><tr><td><strong>'+arab(catalog.length)+'</strong>أقسام</td><td><strong>'+arab(total)+'</strong>بنود</td><td><strong>'+arab(filled)+'</strong>بنود لها شواهد</td><td><strong>'+arab(count)+'</strong>شواهد</td></tr></table><p class="lead">ملف موحد مرتب وفق البنود المحددة</p><p class="muted">تظهر جميع البنود، وتندرج صفحات الشواهد الأصلية بعد عنوان البند الموافق لها.</p><p class="brand">منظومتي المدرسية · ملف إنجاز تجميعي</p></div></section>',sources:[]}];
 for(let cat=1;cat<=catalog.length;cat++){
  const category=groups.filter(g=>g.category===cat),heading=catalog[cat-1][0];
  for(let o=0;o<category.length;o+=12){
   const portion=category.slice(o,o+12);
   pages.push({html:'<section class="sheet">'+header()+'<p class="section-badge">القسم '+arab(cat)+' من '+arab(catalog.length)+(o?' · تابع':'')+'</p><h2 class="section-title">'+esc(heading)+'</h2><table class="overview"><thead><tr><th class="num">البند</th><th>العنوان</th><th class="count">الشواهد</th></tr></thead><tbody>'+portion.map(g=>'<tr><td class="num">'+arab(cat)+'.'+arab(g.subcategory)+'</td><td>'+esc(g.label)+'</td><td class="count">'+(g.sources.length?arab(g.sources.length)+' شاهد':'—')+'</td></tr>').join('')+'</tbody></table><p class="muted">البنود التي لم ترفق لها شواهد تبقى ظاهرة في هذا السجل.</p></section>',sources:[]});
  }
  for(const g of category){
   // A short, exact item heading and witness index, followed by the original
   // pages in this same order, never scattered into another category.
   for(let i=0;i<g.sources.length;i+=5){
    const chunk=g.sources.slice(i,i+5);
    pages.push({html:'<section class="sheet">'+header()+'<p class="section-badge">القسم '+arab(cat)+' · '+esc(heading)+'</p><h2 class="item-title">'+esc(g.label)+'</h2><span class="badge">البند '+arab(cat)+'.'+arab(g.subcategory)+'</span><p class="lead">الشواهد المرفقة لهذا البند'+(i?' — تابع':'')+'</p><ol class="source-list">'+chunk.map((s,j)=>'<li><b>'+arab(i+j+1)+'. '+esc(titleOf(s.row))+'</b><small>'+arab(s.pages)+' صفحة'+(s.row.source?' · '+esc(clean(s.row.source,120)):'')+'</small></li>').join('')+'</ol><p class="muted">صفحات الشواهد تلي هذا الفهرس بالترتيب الموضح.</p></section>',sources:chunk});
   }
  }
 }
 return pages;
}
function stripActions(page){
 // Keep copied visual page and annotations, but no embedded annotation action,
 // auto-open page action, chained script, or attachment launch is executable.
 const key=k=>PDFName.of(k),node=page.node,ctx=page.doc.context;
 node.delete(key('AA'));node.delete(key('A'));node.delete(key('PresSteps'));
 const annots=node.lookupMaybe(key('Annots'),PDFArray);
 if(!annots)return;
 for(let i=annots.size()-1;i>=0;i--){
  const a=ctx.lookup(annots.get(i));if(!(a instanceof PDFDict)){annots.remove(i);continue;}
  const sub=a.get(key('Subtype'))?.toString();
  if(['/FileAttachment','/RichMedia','/Screen','/Movie','/Sound','/3D'].includes(sub)){annots.remove(i);continue;}
  a.delete(key('A'));a.delete(key('AA'));a.delete(key('JS'));a.delete(key('Dest'));
 }
}
function jpegOrientation(bytes){
 // Read only the bounded JPEG APP1 EXIF TIFF orientation tag. No metadata
 // is changed in the original evidence. Default orientation is landscape/as stored.
 let off=2;
 while(off+4<=bytes.length&&bytes[off]===0xff){
  while(off<bytes.length&&bytes[off]===0xff)off++;
  const marker=bytes[off++];if(marker===0xda||marker===0xd9)break;
  if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
  if(off+2>bytes.length)break;
  const len=bytes.readUInt16BE(off),start=off+2,end=off+len;if(len<2||end>bytes.length)break;
  if(marker===0xe1&&start+14<=end&&bytes.toString('ascii',start,start+6)==='Exif\0\0'){
   try{
    const t=start+6,order=bytes.toString('ascii',t,t+2);if(!['II','MM'].includes(order))return 1;
    const little=order==='II',u16=p=>{if(p+2>end||p<t)throw Error();return little?bytes.readUInt16LE(p):bytes.readUInt16BE(p)},u32=p=>{if(p+4>end||p<t)throw Error();return little?bytes.readUInt32LE(p):bytes.readUInt32BE(p)};
    if(u16(t+2)!==42)return 1;const dir=t+u32(t+4),n=u16(dir);
    if(n>4096||dir+2+n*12>end)return 1;
    for(let i=0;i<n;i++){const p=dir+2+i*12;if(u16(p)===0x112&&u16(p+2)===3&&u32(p+4)===1){const v=u16(p+8);return v>=1&&v<=8?v:1}}
   }catch{}
  }
  off=end;
 }
 return 1;
}
function placeImage(page,image,orientation){
 const sw=page.getWidth()-56,sh=page.getHeight()-56,turn=orientation>=5;
 const iw=image.width,ih=image.height,ow=turn?ih:iw,oh=turn?iw:ih,factor=Math.min(sw/ow,sh/oh,3);
 const w=iw*factor,h=ih*factor,x=(page.getWidth()-(turn?h:w))/2,y=(page.getHeight()-(turn?w:h))/2;
 const matrices={1:[1,0,0,1,0,0],2:[-1,0,0,1,w,0],3:[-1,0,0,-1,w,h],4:[1,0,0,-1,0,h],5:[0,-1,-1,0,h,w],6:[0,-1,1,0,0,w],7:[0,1,1,0,0,0],8:[0,1,-1,0,h,0]};
 const [a,b,c,d,e,f]=matrices[orientation]||matrices[1];
 page.pushOperators(pushGraphicsState(),concatTransformationMatrix(a,b,c,d,e+x,f+y));
 page.drawImage(image,{x:0,y:0,width:w,height:h});page.pushOperators(popGraphicsState());
}
let active=0;
async function renderPortfolio(args){
 if(active>=2)fail(503,'يجري تجهيز ملفات إنجاز أخرى؛ حاول بعد قليل.');
 active++;
 try {
 const title=clean(args.title||'ملف الإنجاز',120),ownerName=clean(args.ownerName,150),schoolName=clean(args.schoolName||'المدرسة',150),year=clean(args.year,15),scope=args.scope||null;
 const catalog=args.catalog,rows=args.rows;
 if(!title||!ownerName||!year||!Array.isArray(catalog)||!catalog.length||catalog.length>30||catalog.some(g=>!Array.isArray(g)||g.length<2||g.some(x=>typeof x!=='string'||!x.trim()||x.length>500))||catalog.reduce((n,g)=>n+g.length-1,0)>200||!Array.isArray(rows))fail(422,'تعذر مطابقة بنود ملف الإنجاز.');
 if(rows.length>LIMITS.rows||rows.reduce((sum,r)=>sum+(Buffer.isBuffer(r.content)?r.content.length:0),0)>LIMITS.inputBytes)tooLarge();
 const output=await PDFDocument.create();
 const groups=Array.from(catalog.entries()).flatMap(([i,g])=>g.slice(1).map((label,j)=>({category:i+1,subcategory:j+1,label,sources:[]})));
 const byGroup=new Map(groups.map(g=>[g.category+':'+g.subcategory,g]));
 let sourcePages=0;
 for(const row of rows){
  const group=byGroup.get(row.category+':'+row.subcategory);if(!group||!Number.isInteger(row.category)||!Number.isInteger(row.subcategory))broken(row);
  const bytes=row.content;if(!Buffer.isBuffer(bytes)||!bytes.length||row.sha256&&createHash('sha256').update(bytes).digest('hex')!==String(row.sha256))broken(row);
  let source;
  try {
   if(row.mime==='application/pdf'){
    const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
    const pages=doc.getPageCount();if(!pages)broken(row);
    source={row,doc,pages};
   }else if(row.mime==='image/png'||row.mime==='image/jpeg'){
    if(row.mime==='image/png'){
     if(bytes.length<24||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>LIMITS.imagePixels)broken(row);
    }
    const image=await (row.mime==='image/png'?output.embedPng(bytes):output.embedJpg(Uint8Array.from(bytes)));
    if(!image.width||!image.height||image.width*image.height>LIMITS.imagePixels)broken(row);
    source={row,image,pages:1,orientation:row.mime==='image/jpeg'?jpegOrientation(bytes):1};
   }else broken(row);
  }catch(e){if(e?.status)throw e;broken(row)}
  sourcePages+=source.pages;if(sourcePages>LIMITS.pages)tooLarge();group.sources.push(source);
 }
 const structure=makeStructure({title,ownerName,schoolName,year,scope,catalog},groups);
 if(structure.length+sourcePages>LIMITS.pages)tooLarge();
 const html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+css+'</style></head><body>'+structure.map(s=>s.html).join('')+'</body></html>';
 // Every structural page is explicitly bounded to one A4 page. Fail closed
 // rather than misassociate a witness if text ever spills across a page.
 const structurePdf=await PDFDocument.load(await renderHtml(html),{updateMetadata:false});
 if(structurePdf.getPageCount()!==structure.length)fail(422,'تعذر ضبط صفحات فهرس ملف الإنجاز؛ لم يُحذف أي شاهد.');
 const coverPages=await output.copyPages(structurePdf,structure.map((_,i)=>i));
 for(const [i,page] of coverPages.entries()){
  output.addPage(page);
  for(const s of structure[i].sources){
   try{
    if(s.doc){
     const copies=await output.copyPages(s.doc,s.doc.getPageIndices());for(const p of copies){stripActions(p);output.addPage(p);}
    }else{
     const p=output.addPage([595.28,841.89]);placeImage(p,s.image,s.orientation);
    }
   }catch(e){if(e?.status)throw e;broken(s.row)}
  }
 }
 if(output.getPageCount()!==structure.length+sourcePages)fail(422,'تعذر مطابقة صفحات الشواهد.');
 output.setTitle(title+' — '+ownerName);output.setSubject(year);output.setCreator('منظومتي المدرسية');
 const bytes=Buffer.from(await output.save());if(bytes.length>LIMITS.outputBytes)tooLarge();return bytes;
 }finally{active--;}
}
module.exports={renderPortfolio,LIMITS};
