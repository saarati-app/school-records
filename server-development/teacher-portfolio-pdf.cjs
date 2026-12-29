'use strict';
// One private, freshly rendered portfolio — no new persisted or cached evidence.
// Uses the established Ministry-only HTML renderer for all Arabic index pages.
const {PDFDocument,PDFName,PDFArray,PDFDict,pushGraphicsState,popGraphicsState,concatTransformationMatrix}=require('pdf-lib');
const {createHash}=require('node:crypto');
const {portfolioIllustrations,portfolioScene}=require('../clean-v5/portfolio-art.mjs');
const {renderHtml,logo}=require('./accountability-pdf.cjs');
const LIMITS=Object.freeze({inputBytes:48*1024*1024,outputBytes:64*1024*1024,pages:250,imagePixels:20000000,rows:250});
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const tooLarge=()=>fail(413,'ملف الإنجاز أكبر من حد التصدير الآمن. لم يُقتطع أي شاهد؛ جميع الأصول محفوظة. استبعد ما لا تحتاج إليه من الشواهد وأعد التصدير.');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arab=x=>String(x).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
const clean=(v,n=200)=>String(v??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,n);
const profileText=(v,n)=>clean(v,n).replace(/\p{Nd}{10,}/gu,'').trim();
const titleOf=r=>clean(r.title||r.name||'شاهد مرفق',160)||'شاهد مرفق';
const broken=r=>fail(422,'تعذر دمج شاهد «'+titleOf(r)+'». الأصل محفوظ؛ راجع المرفق قبل إعادة التصدير.');
const css='@page{size:A4 portrait;margin:15mm}html{direction:rtl;font:11.5pt/1.38 "Noto Naskh Arabic","DejaVu Sans",sans-serif;color:#173d34}body{margin:0}.sheet{break-after:page}.sheet:last-child{break-after:auto}.cover{min-height:260mm;border:1.2pt solid #ceddce;border-top:2mm solid #6ca28c;border-bottom:2mm solid #dcb976;padding:7mm 10mm;box-sizing:border-box;text-align:center;background:linear-gradient(180deg,#fffaf0 0%,#f2f7ef 55%,#fffdf8 100%)}.cover-logo{width:43mm;height:auto;margin:2mm auto 2mm}.cover-art{margin:2mm auto 1mm;width:114mm;height:58mm}.cover-art svg{width:100%;height:100%}.ministry{font-size:10.5pt;line-height:1.35;color:#41655c;margin:1mm auto}.cover h1{font-size:29pt;color:#284f44;margin:5mm 0 1mm;line-height:1.15;overflow-wrap:anywhere}.cover h2{font-size:20pt;color:#437e6c;margin:0 0 2mm;line-height:1.2;overflow-wrap:anywhere}.year{font-size:11pt;margin:2mm 0}.stats{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:2mm;margin:3mm 0 2mm}.stats td{border:.7pt solid #adcec2;border-top:2pt solid #2f7862;border-radius:2mm;background:#f0f6f2;padding:3mm 1mm;font-size:10pt;color:#426759}.stats strong{display:block;font-size:19pt;line-height:1.2;color:#174e42}.school{margin:0;color:#2d6b5a;font-size:12pt}.brand{font-size:9pt;color:#58796e;margin:2mm 0 0;border-top:.6pt solid #d1dfd8;padding-top:2mm}.head{border-bottom:1.5pt solid #158675;padding:0 0 2.5mm;margin:0 0 4mm;color:#54786d;display:table;width:100%;font-size:10pt}.head span{display:table-cell;width:50%;overflow-wrap:anywhere}.head span+span{text-align:left}.section-badge{color:#51796d;font-size:11pt;margin:3mm 0 0}.section-title{font-size:21pt;color:#17584b;margin:0 0 4mm;line-height:1.25}.overview{width:100%;table-layout:fixed;border-collapse:collapse;font-size:11pt}.overview th,.overview td{border:.6pt solid #bfd7cd;padding:1.65mm 2.2mm;vertical-align:middle;overflow-wrap:anywhere}.overview th{background:#dfefe7}.overview .num{width:13%;text-align:center}.overview .count{width:18%;text-align:center}.overview tr{break-inside:avoid}.muted{color:#607c73;font-size:10pt}.lead{font-size:11pt;margin:2mm 0}.source-list{list-style:none;padding:0;margin:8mm 0}.source-list li{background:#f0f7f3;border:.65pt solid #bad6c8;border-radius:2mm;padding:4mm 5mm;margin:3mm 0;overflow-wrap:anywhere;break-inside:avoid}.source-list b{display:block;font-size:13pt}.source-list small{display:block;color:#577970}.item-title{font-size:18pt;color:#1a725c;margin:4mm 0}.badge{display:inline-block;background:#e6f3ed;padding:1.5mm 4mm;border-radius:2mm;color:#1b604d}';
// Dark foregrounds and pale backgrounds maintain contrast across all 19
// principal sections. Original evidence pages are never tinted or altered.
const PALETTE=Object.freeze([
 ['#155A48','#E5F3EC'],['#234A78','#E7EFF9'],['#76521B','#F7F0DF'],['#6B3D78','#F3EAF7'],['#8C3D48','#FAEBEE'],
 ['#236A79','#E1F3F3'],['#4E6530','#EDF4E4'],['#884625','#FAEFE6'],['#3E4D90','#EDEFFA'],['#635246','#F4EFEB'],
 ['#8A3567','#F9EAF3'],['#155F67','#E3F2F4'],['#595C28','#F1F2E2'],['#3F7960','#E5F4EA'],['#794C93','#F1EAF7'],
 ['#9B4B35','#FBEDE7'],['#325F9B','#EAF1FA'],['#675F80','#F0EDF5'],['#385D53','#E8F1EE']
]);
const structureCss='.toc-title{font-size:25pt;color:#174e42;margin:3mm 0 1mm}.toc-grid{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:5mm;font-size:13pt}.toc-grid th{background:#e5f3ec;padding:3mm;color:#155a48;text-align:right;border-bottom:1.2pt solid #b4cfc0}.toc-grid td{padding:2.6mm 2mm;border-bottom:.6pt solid #d6e5dd;vertical-align:middle;line-height:1.25}.toc-grid tbody tr:nth-child(even){background:#f6f9f7}.toc-grid .toc-no{width:17mm;text-align:center}.toc-grid .toc-page{width:25mm;text-align:center;font-weight:bold}.toc-marker{display:inline-block;width:3mm;height:7mm;vertical-align:middle;margin-left:2mm}.divider{height:250mm;box-sizing:border-box;border-right:4mm solid;border-top:1.2pt solid;border-bottom:1.2pt solid;border-left:1.2pt solid;padding:10mm;border-radius:3mm;position:relative;text-align:center}.divider-top{font-size:12pt;line-height:1.5;border-bottom:.6pt solid;padding:0 0 5mm;font-weight:bold}.divider-number{font-size:32pt;line-height:1.2;margin:12mm auto 5mm;font-weight:bold}.divider h1{font-size:28pt;line-height:1.3;margin:6mm auto 5mm;max-width:152mm;overflow-wrap:anywhere}.divider-rule{width:40mm;border-top:1.8pt solid;margin:5mm auto}.divider-art{width:83mm;height:53mm;margin:4mm auto 2mm}.divider-art svg{width:100%;height:100%}.item-divider .divider-art{width:70mm;height:45mm;margin:3mm auto 1mm}.divider-count{display:inline-block;font-size:13pt;margin:3mm auto;padding:3mm 6mm;border:.8pt solid;border-radius:2mm;background:#ffffffb0}.divider-page{font-size:11pt;margin:5mm auto 0;color:inherit}.section-heading{padding:4mm 5mm;border-right:3mm solid;margin-bottom:6mm;border-radius:2mm}.section-heading .section-badge{margin:0 0 1mm}.section-heading h2{font-size:17pt;line-height:1.3;margin:0;color:inherit}.rubric{table-layout:fixed;width:100%;border-collapse:collapse;margin-top:5mm;font-size:12pt}.rubric td{border-bottom:.6pt solid #d7e4de;padding:3mm 2mm;vertical-align:middle;line-height:1.3;overflow-wrap:anywhere}.rubric .num{width:14%;text-align:center;font-weight:bold}.rubric .count{width:18%;text-align:center;color:#64746c;font-size:10pt}.item-title{font-size:21pt;line-height:1.4;margin:6mm 0}.item-number{font-size:12pt;display:inline-block;padding:1.5mm 4mm;border-radius:2mm;font-weight:bold}.section-foot{font-size:10pt;color:#62746b;margin:6mm 0}.source-list li{border-color:inherit}.source-list small{color:inherit}.sub-toc{font-size:10.8pt;margin-top:3mm}.sub-toc td{padding:1.3mm 1.5mm;line-height:1.18}.sub-toc th{padding:1.7mm 1.5mm}.sub-toc .toc-no{width:20mm}.sub-toc .toc-page{width:23mm}.sub-toc .toc-marker{height:4mm;width:2mm}.item-divider h1{font-size:25pt;line-height:1.35}.item-divider .divider-number{font-size:27pt;margin-top:12mm}.item-divider .divider-top{font-size:15pt;font-weight:bold}.item-divider .divider-count{font-size:13pt}';
function makeStructure(input,groups){
 const {title,ownerName,schoolName,year,scope,catalog}=input;
 const total=catalog.reduce((n,g)=>n+g.length-1,0),filled=groups.filter(g=>g.sources.length).length,count=groups.reduce((n,g)=>n+g.sources.length,0);
 const yearText=arab(year),termText=scope?.academicYear?' · العام الهجري '+arab(scope.academicYear)+' هـ · الفصل الدراسي '+(Number(scope.semester)===2?'الثاني':'الأول'):'';
 const header=()=>'<div class="head"><span>منظومتي المدرسية | '+esc(schoolName)+'</span><span>'+esc(ownerName)+' · <bdi>'+esc(yearText)+'</bdi></span></div>';
 const color=cat=>PALETTE[(cat-1)%PALETTE.length],isDirector=title.includes('مدير'),art=(cat)=>'<div class="divider-art" aria-hidden="true">'+portfolioScene(cat-1,isDirector)+'</div>';
 const tone=cat=>{const [ink,pale]=color(cat);return 'color:'+ink+';background-color:'+pale+';border-color:'+ink};
 const sheet=(html,sources=[],metadata={})=>({html:'<section class="sheet">'+html+'</section>',sources,...metadata});
 const cover=sheet('<div class="cover"><p class="ministry">المملكة العربية السعودية<br>وزارة التعليم<br>الإدارة العامة للتعليم بالأحساء</p><img class="cover-logo" alt="شعار وزارة التعليم" src="'+logo+'"><p class="school">'+esc(schoolName)+'</p><h1>'+esc(title)+'</h1><h2>'+esc(ownerName)+'</h2><p class="year">العام الدراسي <bdi>'+esc(yearText)+'</bdi>'+esc(termText)+'</p><div class="cover-art" aria-hidden="true">'+portfolioIllustrations[isDirector?'director':'teacher']+'</div><table class="stats"><tr><td><strong>'+arab(catalog.length)+'</strong>أقسام</td><td><strong>'+arab(total)+'</strong>بنود</td><td><strong>'+arab(filled)+'</strong>بنود لها شواهد</td><td><strong>'+arab(count)+'</strong>شواهد</td></tr></table><p class="lead">ملف موحد مرتب وفق البنود المحددة</p><p class="muted">تظهر جميع البنود، وتندرج صفحات الشواهد الأصلية بعد عنوان البند الموافق لها.</p><p class="brand">منظومتي المدرسية · ملف إنجاز تجميعي</p></div>',[],{kind:'cover',pageNumber:1});
 const content=[],index=[],tocSize=12,tocCount=Math.ceil(catalog.length/tocSize);
 let pageNumber=2+tocCount;
 const add=(html,sources,meta)=>{content.push(sheet(html,sources,{...meta,pageNumber}));pageNumber+=1+sources.reduce((n,s)=>n+s.pages,0)};
 for(let cat=1;cat<=catalog.length;cat++){
  const category=groups.filter(g=>g.category===cat),heading=catalog[cat-1][0],style=tone(cat),[ink,pale]=color(cat);
  const sourceCount=category.reduce((n,g)=>n+g.sources.length,0);
  const sectionPage=pageNumber;
  index.push({cat,heading,page:sectionPage});
  add('<div class="divider" style="'+style+'"><p class="divider-top">منظومتي المدرسية<br>'+esc(title)+' · '+esc(ownerName)+'</p><p class="divider-number">القسم '+arab(cat)+'</p><div class="divider-rule" style="border-color:'+ink+'"></div><h1>'+esc(heading)+'</h1><div class="divider-rule" style="border-color:'+ink+'"></div>'+art(cat)+'<p class="divider-count">'+arab(category.length)+' بنود · '+arab(sourceCount)+' شواهد</p><p class="divider-page">الصفحة <bdi>'+arab(sectionPage)+'</bdi></p></div>',[],{kind:'divider',category:cat});
  const sectionHead=()=>'<div class="section-heading" style="'+style+'"><p class="section-badge" style="color:'+ink+'">القسم '+arab(cat)+'</p><h2>'+esc(heading)+'</h2></div>';
  // One index per category (continued only if a future rubric exceeds
  // 15 entries) and one independent cover page per requirement. Page numbers
  // include every original source page, with no intermediate source-list pages.
  const subSize=15,subCount=Math.ceil(category.length/subSize),subIndex=[];
  let itemPage=pageNumber+subCount;
  for(const g of category){
   subIndex.push({cat,subcategory:g.subcategory,heading:g.label,page:itemPage});
   itemPage+=1+g.sources.reduce((n,s)=>n+s.pages,0);
  }
  for(let o=0;o<subIndex.length;o+=subSize){
   const rows=subIndex.slice(o,o+subSize);
   add(header()+sectionHead()+'<h1 class="toc-title" style="color:'+ink+'">فهرس بنود القسم'+(o?' · تابع':'')+'</h1><table class="toc-grid sub-toc"><thead><tr><th class="toc-no" style="'+style+'">البند</th><th style="'+style+'">العنوان</th><th class="toc-page" style="'+style+'">الصفحة</th></tr></thead><tbody>'+rows.map(r=>'<tr><td class="toc-no" style="color:'+ink+'"><bdi>'+arab(r.cat)+'.'+arab(r.subcategory)+'</bdi></td><td style="color:'+ink+'"><span class="toc-marker" style="background:'+ink+'"></span>'+esc(r.heading)+'</td><td class="toc-page" style="'+style+'"><bdi>'+arab(r.page)+'</bdi></td></tr>').join('')+'</tbody></table>',[],{kind:'subtoc',category:cat,index:rows});
  }
  for(const g of category){
   const planned=subIndex[g.subcategory-1].page,sourcePages=g.sources.reduce((n,s)=>n+s.pages,0);
   if(pageNumber!==planned)fail(422,'تعذر مطابقة فهرس بنود ملف الإنجاز.');
   add('<div class="divider item-divider" style="'+style+'"><p class="divider-top">القسم '+arab(cat)+' · '+esc(heading)+'</p><p class="divider-number">البند <bdi>'+arab(cat)+'.'+arab(g.subcategory)+'</bdi></p><div class="divider-rule" style="border-color:'+ink+'"></div><h1>'+esc(g.label)+'</h1><div class="divider-rule" style="border-color:'+ink+'"></div>'+art(cat)+'<p class="divider-count">'+(g.sources.length?arab(g.sources.length)+' شواهد · '+arab(sourcePages)+' صفحات تلي هذا العنوان':'لم ترفق شواهد لهذا البند بعد')+'</p><p class="divider-page">الصفحة <bdi>'+arab(planned)+'</bdi></p></div>',g.sources,{kind:'item',category:cat,subitems:[g.subcategory]});
  }
 }
 const toc=[];
 for(let i=0;i<index.length;i+=tocSize){
  const rows=index.slice(i,i+tocSize);
  toc.push(sheet(header()+'<h1 class="toc-title">فهرس المحتويات</h1><p class="muted">عناوين الأقسام الرئيسية وأرقام صفحاتها في هذا الملف'+(i?' · تابع':'')+'</p><table class="toc-grid"><thead><tr><th class="toc-no">القسم</th><th>العنوان</th><th class="toc-page">الصفحة</th></tr></thead><tbody>'+rows.map(r=>{const [ink,pale]=color(r.cat);return '<tr><td class="toc-no" style="color:'+ink+'"><bdi>'+arab(r.cat)+'</bdi></td><td style="color:'+ink+'"><span class="toc-marker" style="background:'+ink+'"></span>'+esc(r.heading)+'</td><td class="toc-page" style="background:'+pale+';color:'+ink+'"><bdi>'+arab(r.page)+'</bdi></td></tr>'}).join('')+'</tbody></table>',[],{kind:'toc',pageNumber:2+toc.length,index:rows}));
 }
 return [cover,...toc,...content];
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
function portfolioCacheInput(args){const {rows,...meta}=args;const descriptors=rows.map(({content,...row})=>({...row,contentDigest:Buffer.isBuffer(content)?createHash('sha256').update(content).digest('hex'):null}));return ['complete-portfolio-v3-illustrated',meta,descriptors];}
function portfolioInputDigest(args){
 // Authorization recheck follows the same verified canonical source/page
 // selection, not metadata in a transient redacted PDF. Keep the render
 // cache strictly keyed by exact transport bytes via portfolioCacheInput.
 if(args.selectionPolicy!==true)return createHash('sha256').update(JSON.stringify(portfolioCacheInput(args))).digest('hex');
 const {rows,...meta}=args;const descriptors=rows.map(({content,...row})=>{
  if(!row.automatic)return {...row,contentDigest:Buffer.isBuffer(content)?createHash('sha256').update(content).digest('hex'):null};
  if(!/^[a-f0-9]{64}$/.test(row.sourceIdentity||'')||!Buffer.isBuffer(content)||createHash('sha256').update(content).digest('hex')!==row.sha256)fail(409,'تعذر مطابقة أصل أو نقل الشاهد المعتمد.');
  const {sha256:transport,size:transportSize,...logical}=row;return logical;
 });return createHash('sha256').update(JSON.stringify(['complete-portfolio-selection-source-v1',meta,descriptors])).digest('hex');
}
const backgroundKeys=new Set();
async function renderPortfolio(args,{priority='normal',signal=null,actorKey=''}={}){
 const cache=require('./private-pdf-cache.cjs'),background=priority==='background';if(signal?.aborted)fail(503,'توقف تجهيز ملف الإنجاز.');
 if(!cache.enabled()||!Array.isArray(args?.rows)||args.rows.some(r=>!r||typeof r!=='object'))return renderPortfolioFresh(args,{priority,signal});
 const input=portfolioCacheInput(args),k=actorKey+':'+createHash('sha256').update(JSON.stringify(input)).digest('hex'),joining=!background&&backgroundKeys.has(k);
 if(background)backgroundKeys.add(k);
 try{try{return await cache.render(input,()=>renderPortfolioFresh(args,{priority,signal}));}catch(e){
  // A foreground click waiting on the exact prepared input may survive
  // interruption by another official render. Retry only that join, once.
  if(!joining||e.status!==503)throw e;return cache.render(input,()=>renderPortfolioFresh(args,{priority:'normal'}));
 }}finally{if(background)backgroundKeys.delete(k);}
}
async function renderPortfolioFresh(args,{priority='normal',signal=null}={}){
 const guard=()=>{if(signal?.aborted)fail(503,'توقف تجهيز ملف الإنجاز.');};guard();
 if(active>=2)fail(503,'يجري تجهيز ملفات إنجاز أخرى؛ حاول بعد قليل.');
 active++;
 try {
 const title=clean(args.title||'ملف الإنجاز',120),ownerName=profileText(args.ownerName,150),schoolName=profileText(args.schoolName||'المدرسة',150)||'المدرسة',year=clean(args.year,15),scope=args.scope||null;
 const catalog=args.catalog,rows=args.rows,selectionPolicy=args.selectionPolicy===true,maxPages=selectionPolicy?450:LIMITS.pages,maxRows=selectionPolicy?300:LIMITS.rows;
 if(!title||!ownerName||!year||!Array.isArray(catalog)||!catalog.length||catalog.length>30||catalog.some(g=>!Array.isArray(g)||g.length<2||g.some(x=>typeof x!=='string'||!x.trim()||x.length>500))||catalog.reduce((n,g)=>n+g.length-1,0)>200||!Array.isArray(rows))fail(422,'تعذر مطابقة بنود ملف الإنجاز.');
 if(rows.length>maxRows||rows.reduce((sum,r)=>sum+(Buffer.isBuffer(r.content)?r.content.length:0),0)>LIMITS.inputBytes)tooLarge();
 const validationDoc=await PDFDocument.create();
 const groups=Array.from(catalog.entries()).flatMap(([i,g])=>g.slice(1).map((label,j)=>({category:i+1,subcategory:j+1,label,sources:[]})));
 const byGroup=new Map(groups.map(g=>[g.category+':'+g.subcategory,g]));
 let sourcePages=0;
 for(const row of rows){
  guard();const group=byGroup.get(row.category+':'+row.subcategory);if(!group||!Number.isInteger(row.category)||!Number.isInteger(row.subcategory))broken(row);
  const bytes=row.content;if(!Buffer.isBuffer(bytes)||!bytes.length||row.sha256&&createHash('sha256').update(bytes).digest('hex')!==String(row.sha256))broken(row);
  let source;
  try {
   if(row.mime==='application/pdf'){
    const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
    const pages=doc.getPageCount();if(!pages)broken(row);
    const chosen=selectionPolicy?require('./portfolio-evidence-selection.cjs').validatePages(row.selectedPages,pages):null;if(selectionPolicy&&!chosen)broken(row);source={row,doc,pages:chosen?chosen.length:pages,indices:chosen?chosen.map(n=>n-1):doc.getPageIndices()};
   }else if(row.mime==='image/png'||row.mime==='image/jpeg'){
    if(row.mime==='image/png'){
     if(bytes.length<24||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(16)*bytes.readUInt32BE(20)>LIMITS.imagePixels)broken(row);
    }
    const image=await (row.mime==='image/png'?validationDoc.embedPng(bytes):validationDoc.embedJpg(Uint8Array.from(bytes)));
    if(!image.width||!image.height||image.width*image.height>LIMITS.imagePixels)broken(row);
    if(selectionPolicy&&JSON.stringify(row.selectedPages)!=='[1]')broken(row);source={row,pages:1,orientation:row.mime==='image/jpeg'?jpegOrientation(bytes):1};
   }else broken(row);
  }catch(e){if(e?.status)throw e;broken(row)}
  sourcePages+=source.pages;if(sourcePages>maxPages)tooLarge();if(selectionPolicy&&(group.sources.length>=3||group.sources.reduce((n,s)=>n+s.pages,0)+source.pages>3))fail(409,'يتجاوز الشاهد الحد الأقصى ثلاث صفحات للبند الفرعي.');group.sources.push(source);
 }
 guard();const structure=makeStructure({title,ownerName,schoolName,year,scope,catalog},groups);
 if(structure.length+sourcePages>maxPages)tooLarge();
 const html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+css+structureCss+'</style></head><body>'+structure.map(s=>s.html).join('')+'</body></html>';
 // Every structural page is explicitly bounded to one A4 page. Fail closed
 // rather than misassociate a witness if text ever spills across a page.
 const output=await PDFDocument.load(await renderHtml(html,{priority,signal}),{updateMetadata:false});guard();
 if(output.getPageCount()!==structure.length)fail(422,'تعذر ضبط صفحات فهرس ملف الإنجاز؛ لم يُحذف أي شاهد.');
 // Keep WeasyPrint's original Arabic font resources as the master document.
 // Only the evidence pages are copied; do not duplicate structural fonts.
 let inserted=0;
 for(const [i,struct] of structure.entries()){
  for(const s of struct.sources){
   guard();try{
    if(s.doc){
     const copies=await output.copyPages(s.doc,s.indices);for(const p of copies){stripActions(p);output.insertPage(i+1+inserted,p);inserted++;}
    }else{
     const image=await (s.row.mime==='image/png'?output.embedPng(s.row.content):output.embedJpg(Uint8Array.from(s.row.content)));
     const p=output.insertPage(i+1+inserted,[595.28,841.89]);inserted++;placeImage(p,image,s.orientation);
    }
   }catch(e){if(e?.status)throw e;broken(s.row)}
  }
 }
 if(output.getPageCount()!==structure.length+sourcePages)fail(422,'تعذر مطابقة صفحات الشواهد.');
 output.setTitle(title+' — '+ownerName);output.setSubject(year);output.setCreator('منظومتي المدرسية');
 guard();const bytes=Buffer.from(await output.save({useObjectStreams:true}));guard();if(bytes.length>LIMITS.outputBytes)tooLarge();return bytes;
 }finally{active--;}
}
module.exports={renderPortfolio,portfolioInputDigest,LIMITS,makeStructure,PALETTE};
