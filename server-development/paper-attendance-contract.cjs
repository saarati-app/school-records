'use strict';
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const digits=s=>s.replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/[۰-۹]/g,x=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x)));
function minute(value){
 if(typeof value!=='string')fail(400,'أدخل الوقت بصيغة ساعة:دقيقة');
 const s=digits(value.trim());
 if(!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(s))fail(400,'أدخل الوقت بصيغة ساعة:دقيقة');
 return s;
}
function optionalText(value,max,label,{multiline=false}={}){
 if(value===undefined||value===null)return '';
 if(typeof value!=='string'||value.length>max)fail(400,label+' غير صالح');
 const s=value.trim();
 if((multiline?/[\p{Cf}\p{Cc}]/u.test(s.replace(/\r?\n/g,'')):/[\p{Cc}\p{Cf}]/u.test(s)))fail(400,label+' غير صالح');
 return s;
}
function seed({teacher,date,displayName,recipient,notes,schoolName,directorName}={}){
 if(!id(teacher)||!day(date)||typeof displayName!=='string'||!displayName.trim()||displayName.length>150||/[\p{Cc}\p{Cf}]/u.test(displayName))fail(400,'بيانات المعلم التجريبي أو التاريخ غير صالحة');
 const to=optionalText(recipient,160,'الجهة المستلمة'),note=optionalText(notes,400,'الملاحظات',{multiline:true});
 return {schema:1,teacher,date,displayName:displayName.trim(),...(schoolName?{schoolName:optionalText(schoolName,150,'اسم المدرسة')}:{ }),...(directorName?{directorName:optionalText(directorName,150,'اسم المدير')}:{ }),...(to?{recipient:to}:{}),...(note?{notes:note}:{})};
}
function slots(manager,record){
 if(!id(manager)||!id(record.teacher)||manager===record.teacher)fail(400,'يلزم حساب معلم منفصل عن المدير');
 return [{id:'arrival',role:'teacher',account:record.teacher},{id:'departure',role:'teacher',account:record.teacher},{id:'manager',role:'manager',account:manager}];
}
function signTime(record,slot,actor,input){
 if(slot==='manager'){
  if(actor.role!=='manager'||!record.arrival||!record.departure)fail(409,'ليوقّع المعلم على الدخول والخروج أولًا');
  return {...record};
 }
 if(actor.role!=='teacher'||actor.id!==record.teacher||!['arrival','departure'].includes(slot))fail(403,'يجب أن يوقّع المعلم المعني بنفسه');
 const value=minute(input);
 if(slot==='arrival')return {...record,arrival:value};
 if(!record.arrival||value<=record.arrival)fail(400,'وقت الخروج يجب أن يكون بعد وقت الدخول في اليوم نفسه');
 return {...record,departure:value};
}
module.exports={seed,slots,signTime,minute};
