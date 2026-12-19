'use strict';
const problem=(status,message)=>{throw Object.assign(Error(message),{status})};
const templates=Object.freeze({
 effort:{roles:['student','teacher'],text:'تقديرًا لجهودكم المتميزة وإسهامكم في البيئة المدرسية.'},
 excellence:{roles:['student','teacher'],text:'تقديرًا لتميزكم ومثابرتكم وما قدمتموه من عمل يستحق الإشادة.'},
 activity:{roles:['student'],text:'تقديرًا لمشاركتكم الفاعلة في الأنشطة المدرسية.'},
 initiative:{roles:['teacher'],text:'تقديرًا لمبادرتكم المهنية وإسهامكم في تطوير العمل المدرسي.'}
});
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function clean(s,max){if(typeof s!=='string'||s.length>max||!s.trim()||/[\p{Cc}\p{Cf}]/u.test(s))problem(400,'النص غير صالح أو يتجاوز الحد المسموح');return s.trim()}
function plan(actor,account,input){
 if(actor?.role!=='manager'||actor.active!==true||!validId(actor.id)||!actor.school)problem(403,'المدير النشط فقط');
 if(!account||account.school!==actor.school||account.active!==true||!validId(account.id)||!['teacher','student'].includes(account.role))problem(404,'المستفيد غير متاح في المدرسة');
 if(!input||input.recipient!==account.id||!validDay(input.date)||typeof input.template!=='string')problem(400,'بيانات الشهادة غير صالحة');
 const name=clean(account.displayName,150);
 const template=Object.hasOwn(templates,input.template)?templates[input.template]:null;
 let text;
 if(input.template==='custom')text=clean(input.text,400);
 else{
  if(!template||!template.roles.includes(account.role)||input.text!==undefined)problem(400,'القالب غير متاح لهذه الفئة');
  text=template.text;
 }
 return {name,recipient:account.id,recipientRole:account.role,date:input.date,template:input.template,text,slots:[{id:'issuer',account:actor.id,role:'manager'}]};
}
module.exports={plan,templates};
