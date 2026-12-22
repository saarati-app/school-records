'use strict';
// Transform only the authenticated hosted V5 copy; preserve checked-in historical HTML byte-for-byte.
function apply(source){
 function swap(before,after){if(source.split(before).length!==2)throw Error('Hosted V5 letter integration anchor changed');source=source.replace(before,()=>after);}
 swap("function showDoc(kind,d){draft=doc(kind,d);go('preview')}","function showDoc(kind,d){if(kind==='letters'&&d.centralLetterNumberRequired&&!d.transactionNumber){void(async()=>{try{await window.HaniConfirmCentralLetter?.(d.id);if(!d.transactionNumber)throw Error('الخطاب محفوظ كمسودة. يلزم تأكيد الرقم المركزي قبل إصدار PDF.');showDoc(kind,d)}catch(e){alert(e.message)}})();return}draft=doc(kind,d);go('preview')}");
 swap("+' - '+hij(d.date),'رقم '+ar(d.number),`data-act=\"openDoc\" data-kind=\"letters\"","+' - '+hij(d.date),d.centralLetterNumberRequired&&!d.transactionNumber?'مسودة بانتظار الرقم المركزي':'رقم '+ar(d.transactionNumber||d.number),`data-act=\"openDoc\" data-kind=\"letters\"");
 swap("${field('الرقم','number',d.number,'number')}${field('التاريخ','date',d.date,'date')}","<p>الرقم: يُخصص مركزيًا عند الحفظ</p>${`<p>تاريخ الإصدار: ${hij(d.date)} هـ</p>`}");
 swap("let n=+v.number;if(!Number.isInteger(n)||n<1||db.letters.some(x=>x.number===n)||db.events.some(x=>x.number===n))throw Error('الرقم مستخدم أو غير صالح');if(draft.assignment&&v.from>v.to)throw Error('راجع فترة التكليف');let d={...draft,...v,number:n};db.serial=Math.max(db.serial,n+1);db.letters.push(d);if(!(await save()))return;back();showDoc('letters',d);if(d.assignment&&window.batch4952)await window.batch4952('letters',d);return;",
 "if(draft.assignment&&v.from>v.to)throw Error('راجع فترة التكليف');if(db.letters.some(x=>x.id===draft.id))throw Error('هذه المسودة محفوظة بالفعل');let d={...draft,...v,number:null,centralLetterNumberRequired:true};delete d.transactionNumber;db.letters.push(d);if(!(await save())){db.letters=db.letters.filter(x=>x.id!==d.id);return}back();if(window.HaniConfirmCentralLetter)try{await window.HaniConfirmCentralLetter(d.id)}catch(e){alert(e.message);return}showDoc('letters',d);if(d.assignment&&d.transactionNumber&&window.batch4952)await window.batch4952('letters',d);return;");
 swap("if(kind==='letters'){title=d.assignment?","if(kind==='letters'){if(d.centralLetterNumberRequired&&!d.transactionNumber)throw Error('لا يصدر خطاب دون الرقم المركزي');title=d.assignment?");
 swap("+' - '+d.date+' - '+d.number+'.pdf';return {title,path,pages:[{lines,signature:d.signature}]}}","+' - '+d.date+' - '+(d.transactionNumber||d.number)+'.pdf';return {title,path,pages:[{lines,signature:d.signature}]}}");
 swap("if(kind==='letters')p.header4955=['الرقم: '+ar(d.number),'التاريخ: '+hij(d.date)","if(kind==='letters')p.header4955=['الرقم: '+ar(d.transactionNumber||d.number),'التاريخ: '+hij(d.date)");
 swap("assignment:a.go==='newAssignment',number:db.serial,date:today()", "assignment:a.go==='newAssignment',number:null,date:window.HaniCentralLetterToday?.()||today()");
 return source;
}
module.exports={apply};
