'use strict';
(()=>{
 const makeDate=()=>{const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}),p=Object.fromEntries(fmt.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
 window.HaniCentralLetterToday=makeDate;
 const req=(suffix,options)=>fetch('/api/signing/'+suffix,{credentials:'same-origin',cache:'no-store',...options});
 window.HaniConfirmCentralLetter=async id=>{
  const d=db.letters?.find(x=>String(x.id)===String(id));
  if(!d||!d.centralLetterNumberRequired)throw Error('المسودة غير موجودة.');
  if(d.transactionNumber)return;
  if(!navigator.onLine)throw Error('الخطاب محفوظ كمسودة؛ يلزم الاتصال لاعتماد رقم الإصدار.');
  const session=await req('me');if(!session.ok)throw Error('سجّل الدخول لاعتماد الخطاب.');
  const owner=(await session.json()).id;
  if(d.centralLetterOwner&&d.centralLetterOwner!==owner)throw Error('هذه المسودة مرتبطة بحساب آخر.');
  d.centralLetterOwner=owner;await writeSchool49(db);
  const letter=Object.fromEntries(['id','assignment','title','recipient','body','teacher','reason','details','from','to'].filter(k=>d[k]!==undefined).map(k=>[k,d[k]]));
  const r=await req('legacy-stage/letter',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedAccount:owner,letter})});
  if(!r.ok)throw Error('الخطاب محفوظ كمسودة؛ لم يؤكد المركز الرقم بعد.');
  const n=await r.json(),after=await req('me');
  if(!after.ok||(await after.json()).id!==owner||n.id!==String(id)||typeof n.number!=='string'||!/^\d+$/.test(n.number)||!/^\d{4}-\d{2}-\d{2}$/.test(n.date))throw Error('تعذر التحقق من الرقم المركزي لهذا الحساب.');
  d.transactionNumber=n.number;d.date=n.date;
  try{await writeSchool49(db);}catch(e){delete d.transactionNumber;throw e;}
 };
})();
