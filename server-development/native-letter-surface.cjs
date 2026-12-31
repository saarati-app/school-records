'use strict';
// Transform only the authenticated hosted V5 copy; preserve checked-in historical HTML byte-for-byte.
function identityLetterPages(d,p,logo){
 return (async()=>{
  // Use the same bundled font in the hosted native letter canvas; load both faces before wrapping.
  if(!window.HaniNativeLetterFontReady)window.HaniNativeLetterFontReady=Promise.all([['Regular','400'],['Bold','700']].map(async([style,weight])=>{const face=new FontFace('Noto Naskh Arabic','url(/clean-v5/fonts/NotoNaskhArabic-'+style+'.ttf)',{weight,style:'normal'});await face.load();document.fonts.add(face);})).catch(e=>{delete window.HaniNativeLetterFontReady;throw Error('تعذر تحميل خط المنظومة؛ أعد المحاولة.');});
  await window.HaniNativeLetterFontReady;await document.fonts.ready;
  const m=p.letterIdentity,images=[],width=595,height=842,table=!m.assignment&&m.tableV1?.version===1?m.tableV1:null;let c,x,y;
  const tableSignatures=!!table?.rows.some(row=>row.some(cell=>cell.signer));
  if(m.assignment||table)d.letterSigningPositions=[];
  function signingPosition(slot,left,top,w,h,signedDate){if(!m.assignment&&!table)return;d.letterSigningPositions.push({slot,page:images.length+1,x:left/width,y:top/height,w:w/width,h:h/height,...(signedDate?{signedDate:{x:signedDate.x/width,y:signedDate.y/height,w:signedDate.w/width,h:signedDate.h/height}}:{})});}
  const ink='#173e39',green='#168574',light='#e4f0ec',border='#a8c8bf',isDraft=!!m.draft||((m.assignment||tableSignatures)&&!(m.centralSource&&d.letterUnsignedSource));
  const numeric=v=>String(v??'').replace(/([٠-٩]{2})-([٠-٩]{2})-([٠-٩]{4})/g,'\u2066$3/$2/$1\u2069');
  function t(value,right,top,size=12,bold=false,align='right'){
   x.direction='rtl';x.textAlign=align;x.font=(bold?'bold ':'')+size+'px "Noto Naskh Arabic"';x.fillStyle=ink;
   x.fillText(numeric(value),right,top);
  }
  function line(a,b,c1,d1,dotted=false){x.strokeStyle=border;x.lineWidth=.65;x.setLineDash(dotted?[1,2]:[]);x.beginPath();x.moveTo(a,b);x.lineTo(c1,d1);x.stroke();x.setLineDash([]);}
  function box(a,b,w,h,fill=false){if(fill){x.fillStyle=light;x.fillRect(a,b,w,h)}x.strokeStyle=border;x.lineWidth=.7;x.strokeRect(a,b,w,h);}
  function wrap(value,max,width=12){
   x.font=width+'px "Noto Naskh Arabic"';const ret=[];
   for(const para of String(value??'').split(/\r?\n/)){let cur='';for(const word of para.split(/\s+/)){if(x.measureText(cur+(cur?' ':'')+word).width<=max){cur+=(cur?' ':'')+word;continue}if(cur){ret.push(cur);cur='';}if(x.measureText(word).width<=max){cur=word;continue}for(const char of [...word]){if(cur&&x.measureText(cur+char).width>max){ret.push(cur);cur=''}cur+=char;}}ret.push(cur)}
   return ret;
  }
  function start(){
   c=document.createElement('canvas');c.width=2480;c.height=3508;x=c.getContext('2d',{alpha:false,willReadFrequently:true});x.scale(c.width/width,c.height/height);x.fillStyle='#fff';x.fillRect(0,0,width,height);
   const headerBlock=(lines,left,right)=>{
    x.font='10px "Noto Naskh Arabic"';const wrapped=lines.flatMap(v=>wrap(v,right-left-10,10));
    const max=Math.max(0,...wrapped.map(v=>x.measureText(numeric(v)).width)),edge=(left+right+max)/2;
    wrapped.forEach((v,i)=>t(v,edge,31+i*18,10));
   };
   headerBlock(['المملكة العربية السعودية','وزارة التعليم','الإدارة العامة للتعليم بالأحساء',m.school||'مدرسة الحني الابتدائية'],386,565);
   if(logo.naturalWidth){let sc=Math.min(110/logo.width,64/logo.height);x.drawImage(logo,297.5-logo.width*sc/2,25,logo.width*sc,logo.height*sc)}
   else throw Error('تعذر تحميل شعار الهوية الوزارية؛ أعد المحاولة');
   headerBlock((p.header4955||[]).map((v,i)=>m.draft&&i===0?'الرقم: مسودة':v),30,209);
   x.fillStyle=green;x.fillRect(30,111,535,1);
   t(m.assignment?'تكليف معلم بالقيام بأعمال مدير المدرسة':'خطاب رسمي',297.5,142,17,true,'center');
   if(images.length)t('تابع — '+ar(images.length+1),297.5,162,10,false,'center');
   y=178;
  }
  function end(){line(30,805,565,805);t(isDraft?'نموذج معاينة فقط • غير معتمد للإصدار':'صفحة '+ar(images.length+1),297.5,820,9,false,'center');x.getImageData(0,0,1,1);images.push(c.toDataURL('image/jpeg',.99).split(',')[1]);c.width=1;c.height=1;}
  function ensure(h){if(y+h>795){end();start();}}
  function paragraph(value,{size=12,gap=5,bold=false,dotted=false}={}){
   const rows=wrap(value,520,size);
   for(const v of rows){ensure(22);t(v,560,y,size,bold);if(dotted)line(35,y+6,560,y+6,true);y+=22;}y+=gap;
  }
  function renderLetterTable(){
   if(!table)return;
   const rows=table.rows,cols=rows[0]?.length;
   if(!Number.isInteger(cols)||cols<1||cols>6||rows.length>20||rows.some(row=>row.length!==cols))throw Error('أبعاد جدول الخطاب غير صالحة');
   const cw=535/cols,cellSize=10,lineHeight=15;
   for(let ri=0;ri<rows.length;ri++){
    const cells=rows[ri],wrapped=cells.map(cell=>wrap(cell.text||'',cw-12,cellSize)),heights=wrapped.map((lines,i)=>Math.max(1,lines.length)*lineHeight+14+(cells[i].signer?45:0)),rh=Math.max(36,...heights);
    if(rh>600)throw Error('قسّم النص الطويل على أكثر من صف قبل إصدار الخطاب');
    ensure(rh+4);
    for(let ci=0;ci<cols;ci++){
     const cell=cells[ci],left=565-(ci+1)*cw,right=left+cw;
     box(left,y,cw,rh,ri===0);
     wrapped[ci].forEach((value,k)=>t(value,right-6,y+15+k*lineHeight,cellSize,ri===0));
     if(cell.signer){const sy=y+wrapped[ci].length*lineHeight+7; t('التوقيع',right-6,sy+8,8);line(left+6,sy+12,right-6,sy+12,true);signingPosition('cell-'+(ri+1)+'-'+(ci+1),left+6,sy+14,cw-12,28);}
    }
    y+=rh;
   }
   y+=15;
  }
  async function mark(src,a,b,w,h){if(typeof src!=='string'||!/^data:image\/(?:png|jpeg|webp);base64,/.test(src))return;let im=new Image();im.src=src;try{await im.decode();drawMark496(x,im,a,b,w,h);}catch{}}
  async function signatureBlock(){
   ensure(m.assignment?245:105);const top=y;
   t('مدير المدرسة',445,top+10,11,false,'center');t(m.director||'مدير المدرسة',445,top+29,11,true,'center');
   t('التوقيع:',525,top+45,10);line(345,top+48,495,top+48,true);
   signingPosition('manager',348,top+46,155,36);if(!d.letterUnsignedSource)await mark(p.signature,348,top+46,155,36);
   t('ختم المدرسة',145,top+10,11,false,'center');box(95,top+25,100,52);await mark(p.stamp35||p.stamp12,97,top+27,96,48);
   y=top+97;
   if(m.assignment){
    box(30,y,535,25,true);t('إقرار المعلم المكلف بالاطلاع والاستلام',555,y+17,11,true);y+=43;
    paragraph('أقرّ بالاطلاع على التكليف واستلامه، والالتزام بتنفيذ المهام خلال المدة المحددة.',{size:11,gap:3});
    const signed=!d.letterUnsignedSource&&Array.isArray(p.teacherMarks12)&&p.teacherMarks12[0]?.img;
    t('الاسم: '+(m.teacher||'............................'),560,y,11);const centralDate=m.centralSource&&d.letterUnsignedSource?{x:104,y:y-12,w:86,h:15}:null;if(centralDate){t('تاريخ التوقيع:',270,y,10);t('هـ',99,y,10);}else t('التاريخ: '+(signed&&m.ackDate?m.ackDate:'........................'),270,y,11);y+=25;
    t('التوقيع:',560,y,11);line(35,y+4,510,y+4,true);signingPosition('teacher',300,y-3,175,30,centralDate);await mark(signed,300,y-3,175,30);y+=32;
   }
  }
  start();paragraph('من: مدير مدرسة الحني الابتدائية',{size:11,bold:true,gap:4});paragraph('إلى: '+(m.recipient||'................................................................................'),{size:11,gap:6});
  if(!m.assignment)paragraph('الموضوع: '+(m.topic||'................................................................................'),{gap:8});
  paragraph('السلام عليكم ورحمة الله وبركاته، وبعد:',{gap:12});
  if(m.assignment){
   paragraph('نظرًا لـ '+(m.reason||'................................')+(m.details?'، '+m.details:'')+'، وحاجة العمل إلى استمرار انتظام سير العمل المدرسي، فقد تقرر تكليفكم بالقيام بأعمال مدير المدرسة، إضافةً إلى عملكم، خلال الفترة الموضحة أدناه.');
   ensure(75);box(30,y-14,535,31);box(30,y+17,535,31);box(450,y-14,115,31,true);box(184,y-14,112,31,true);box(450,y+17,115,31,true);
   t('من تاريخ',507,y+5,10,true,'center');t(m.from||'.... / .... / .... هـ',368,y+5,10,false,'center');t('إلى تاريخ',240,y+5,10,true,'center');t(m.to||'.... / .... / .... هـ',107,y+5,10,false,'center');t('سبب التكليف',507,y+36,10,true,'center');
   const reason=wrap(m.reason||'........................',400,10);if(reason.length>1){t(reason[0]+'…',440,y+36,10);}else t(reason[0],440,y+36,10);y+=72;
   paragraph('المعلم المكلف: '+(m.teacher||'................................'),{size:11,bold:true});
   paragraph('آمل مباشرة الأعمال الإدارية والإشراف على انتظام الدراسة ومتابعة المهام خلال مدة التكليف، وفق الصلاحيات المحددة، وإبلاغ مدير المدرسة بما يستجد من أمور تستلزم المتابعة.');
   paragraph('شاكرين لكم تعاونكم، ومتمنين لكم التوفيق.');
  }else{
   if(m.body)paragraph(m.body,{gap:8});else if(!table){for(let i=0;i<8;i++){ensure(30);line(35,y+8,560,y+8,true);y+=30;}}
   renderLetterTable();
   paragraph('وتقبلوا خالص التحية والتقدير.');
  }
  await signatureBlock();end();return images;
 })()
}
function apply(source){
 function swap(before,after){if(source.split(before).length!==2)throw Error('Hosted V5 letter integration anchor changed');source=source.replace(before,()=>after);}
 swap("function showDoc(kind,d){draft=doc(kind,d);go('preview')}","function showDoc(kind,d){if(kind==='letters'&&d.centralLetterNumberRequired&&(!d.transactionNumber||d.tableV1&&!d.centralLetterHash)){void(async()=>{try{await window.HaniConfirmCentralLetter?.(d.id);if(!d.transactionNumber||d.tableV1&&!d.centralLetterHash)throw Error('الخطاب محفوظ كمسودة. يلزم تأكيد الرقم المركزي قبل إصدار PDF.');showDoc(kind,d)}catch(e){alert(e.message)}})();return}draft=doc(kind,d);go('preview')}");
 swap("+' - '+hij(d.date),'رقم '+ar(d.number),`data-act=\"openDoc\" data-kind=\"letters\"","+' - '+hij(d.date),d.centralLetterNumberRequired&&!d.transactionNumber?'مسودة بانتظار الرقم المركزي':'رقم '+ar(d.transactionNumber||d.number),`data-act=\"openDoc\" data-kind=\"letters\"");
 swap("${field('الرقم','number',d.number,'number')}${field('التاريخ','date',d.date,'date')}","<p>الرقم: يُخصص مركزيًا عند الحفظ</p>${`<p>تاريخ الإصدار: ${hij(d.date)} هـ</p>`}");
 swap("let n=+v.number;if(!Number.isInteger(n)||n<1||db.letters.some(x=>x.number===n)||db.events.some(x=>x.number===n))throw Error('الرقم مستخدم أو غير صالح');if(draft.assignment&&v.from>v.to)throw Error('راجع فترة التكليف');let d={...draft,...v,number:n};db.serial=Math.max(db.serial,n+1);db.letters.push(d);if(!(await save()))return;back();showDoc('letters',d);if(d.assignment&&window.batch4952)await window.batch4952('letters',d);return;",
 "if(draft.assignment&&v.from>v.to)throw Error('راجع فترة التكليف');let previous=db.letters.find(x=>x.id===draft.id);if(previous&&(!previous.tableV1||previous.centralLetterHash))throw Error('هذه المسودة محفوظة بالفعل');let d={...draft,...v,number:null,centralLetterNumberRequired:true};delete d.transactionNumber;delete d.centralLetterHash;if(previous)db.letters[db.letters.indexOf(previous)]=d;else db.letters.push(d);if(!(await save())){db.letters=db.letters.filter(x=>x.id!==d.id);if(previous)db.letters.push(previous);return}back();if(window.HaniConfirmCentralLetter)try{await window.HaniConfirmCentralLetter(d.id)}catch(e){alert(e.message);return}showDoc('letters',d);if(d.assignment&&d.transactionNumber&&d.letterIdentityVersion!==1&&window.batch4952)await window.batch4952('letters',d);return;");
 swap("if(kind==='letters'){title=d.assignment?","if(kind==='letters'){if(d.centralLetterNumberRequired&&(!d.transactionNumber||d.tableV1&&!d.centralLetterHash))throw Error('لا يصدر خطاب دون الرقم المركزي');title=d.assignment?");
 swap("+' - '+d.date+' - '+d.number+'.pdf';return {title,path,pages:[{lines,signature:d.signature}]}}","+' - '+d.date+' - '+(d.transactionNumber||d.number)+'.pdf';return {title,path,pages:[{lines,signature:d.signature}]}}");
 swap("if(kind==='letters')p.header4955=['الرقم: '+ar(d.number),'التاريخ: '+hij(d.date)","if(kind==='letters')p.header4955=['الرقم: '+ar(d.transactionNumber||d.number),'التاريخ: '+hij(d.date)");

// Only new drafts use the approved identity. Historical letters and archived PDFs retain their previous output.
swap("assignment:a.go==='newAssignment',number:db.serial,date:today(),from:today(),to:today(),recipient:'من يهمه الأمر'","assignment:a.go==='newAssignment',letterIdentityVersion:1,number:null,date:window.HaniCentralLetterToday?.()||today(),from:window.HaniCentralLetterToday?.()||today(),to:window.HaniCentralLetterToday?.()||today(),recipient:''");
swap("field('عنوان الخطاب','title',d.title||(d.assignment?'تكليف معلم بمهام المدير':''))+field('إلى','recipient',d.recipient)","(d.assignment?'<input type=\"hidden\" name=\"title\" value=\"تكليف معلم بمهام المدير\">':field('الموضوع','title',d.title||'').replace('<input','<input maxlength=\"180\"'))+'<p>من: مدير مدرسة الحني الابتدائية</p>'+field('إلى','recipient',d.recipient).replace('<input','<input required maxlength=\"180\"')");
swap("field('من','from',d.from,'date')","field('من تاريخ','from',d.from,'date')");
swap("field('إلى','to',d.to,'date')","field('إلى تاريخ','to',d.to,'date')");
swap("p('من: مدير '+db.school);p('إلى: '+d.recipient);p('السلام عليكم ورحمة الله وبركاته، وبعد:');if(d.assignment){p('نظرًا لـ '+d.reason+' '+(d.details||'')+'، خلال الفترة من '+fmt(d.from)+' إلى '+fmt(d.to)+'، فقد تم تكليف المعلم '+name(d.teacher)+' بالقيام بمهام مدير المدرسة إضافة إلى عمله.');p('إقرار المعلم بالاستلام: '+name(d.teacher));p('رقم الهوية: '+ar(db.staff.find(x=>x.id===d.teacher)?.civilId||''));p('توقيع المعلم: ..........................')}else (d.body||'').split('\\n').forEach(p);",
"p('من: '+(d.letterIdentityVersion===1?'مدير مدرسة الحني الابتدائية':'مدير '+db.school));p('إلى: '+d.recipient);if(d.letterIdentityVersion===1&&!d.assignment)p('الموضوع: '+(d.title||''));p('السلام عليكم ورحمة الله وبركاته، وبعد:');if(d.assignment){if(d.letterIdentityVersion===1){p('نظرًا لـ '+d.reason+(d.details?'، '+d.details:'')+'، وحاجة العمل إلى استمرار انتظام سير العمل المدرسي، فقد تقرر تكليفكم بالقيام بأعمال مدير المدرسة، إضافةً إلى عملكم، خلال الفترة الموضحة أدناه.');p('المعلم المكلف: '+name(d.teacher));p('من تاريخ '+hij(d.from)+' هـ إلى تاريخ '+hij(d.to)+' هـ');p('آمل مباشرة الأعمال الإدارية والإشراف على انتظام الدراسة ومتابعة المهام خلال مدة التكليف، وفق الصلاحيات المحددة، وإبلاغ مدير المدرسة بما يستجد من أمور تستلزم المتابعة.');p('شاكرين لكم تعاونكم، ومتمنين لكم التوفيق.');p('إقرار المعلم المكلف بالاطلاع والاستلام');p('أقرّ بالاطلاع على التكليف واستلامه، والالتزام بتنفيذ المهام خلال المدة المحددة.')}else{p('نظرًا لـ '+d.reason+' '+(d.details||'')+'، خلال الفترة من '+fmt(d.from)+' إلى '+fmt(d.to)+'، فقد تم تكليف المعلم '+name(d.teacher)+' بالقيام بمهام مدير المدرسة إضافة إلى عمله.');p('إقرار المعلم بالاستلام: '+name(d.teacher));p('رقم الهوية: '+ar(db.staff.find(x=>x.id===d.teacher)?.civilId||''));p('توقيع المعلم: ..........................')}}else{(d.body||'').split('\\n').forEach(p);if(d.letterIdentityVersion===1)p('وتقبلوا خالص التحية والتقدير.')}");
swap("return {title,path,pages:[{lines,signature:d.signature}]}}","return {title,path,...(d.letterIdentityVersion===1?{letterIdentityVersion:1,id:String(d.id),teacherSourceId:d.assignment?String(d.teacher||\'\'):\'\'}:{}),pages:[{lines,signature:d.signature,...(d.letterIdentityVersion===1?{letterIdentity:{assignment:!!d.assignment,recipient:d.recipient||'',topic:d.title||'',body:d.body||'',...(d.tableV1?{tableV1:d.tableV1}:{}),teacher:d.assignment?name(d.teacher):'',reason:d.reason||'',details:d.details||'',from:d.from?hij(d.from)+' هـ':'',to:d.to?hij(d.to)+' هـ':'',director:db.director||'',school:db.school||'',draft:!d.transactionNumber,ackDate:d.signatures4951?.['0']?.date?hij(String(d.signatures4951['0'].date).slice(0,10))+' هـ':''}}:{})}]}}");
swap("for(let p of d.pages){if(p.official14)","for(let p of d.pages){if(p.letterIdentity){images.push(...await identityLetterPages(d,p,logo));continue;}if(p.official14)");
swap("async function pdf(d){",identityLetterPages.toString()+"\nasync function pdf(d){");
 // Prefer CPU-backed canvas for reliable rasterization on iPad/WebKit; retain the original 2480x3508 output.
 swap("x=c.getContext(\'2d\');x.scale(2,2);","x=c.getContext(\'2d\',{alpha:false,willReadFrequently:true});x.scale(2,2);");
 swap("let cx=cc.getContext(\"2d\");cx.fillStyle=\"white\"","let cx=cc.getContext(\"2d\",{alpha:false,willReadFrequently:true});cx.fillStyle=\"white\"");
 // Release large source canvases immediately after encoding, especially on iPad Safari.
 swap("images.push(cc.toDataURL(\"image/jpeg\",.99).split(\",\")[1]);continue;","cx.getImageData(0,0,1,1);images.push(cc.toDataURL(\"image/jpeg\",.99).split(\",\")[1]);cc.width=1;cc.height=1;continue;");
 swap("images.push(c.toDataURL('image/jpeg',.99).split(',')[1])}start();","images.push(c.toDataURL('image/jpeg',.99).split(',')[1]);c.width=1;c.height=1;}start();");
swap("d.querySelector('#edit35').onclick=()=>d.close();","if(out.pages[0]?.letterIdentity){let logo=new Image();logo.src='moe-logo4955.png';void logo.decode().then(()=>identityLetterPages(out,out.pages[0],logo)).then(images=>{if(!d.isConnected||!d.open)return;a.replaceChildren();for(const b of images){let im=new Image();im.alt='معاينة الخطاب';im.src='data:image/jpeg;base64,'+b;im.style.cssText='width:100%;height:auto;display:block';a.append(im)}d.querySelector('.marks35').replaceChildren()}).catch(()=>{})}d.querySelector('#edit35').onclick=()=>d.close();");

 return source;
}
module.exports={apply};
