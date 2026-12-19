'use strict';
// Scriptable on the manager's trusted device. No persistent credentials.
function originOf(value){
 const v=String(value).trim().replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(v))throw Error('HTTPS domain required');
 return v;
}
function archiveEntry(r){
 if(!r||! /^[a-zA-Z0-9_-]{1,128}$/.test(r.record)||!Number.isSafeInteger(r.version)||r.version<1||r.filename!==r.record+'-v'+r.version+'.pdf'||! /^[a-f0-9]{64}$/.test(r.byte_digest)||!Number.isSafeInteger(Number(r.bytes))||Number(r.bytes)<1||Number(r.bytes)>50*1024*1024)throw Error('Invalid archive metadata');
 const d=new Date(r.created_at);if(!Number.isFinite(d.getTime()))throw Error('Invalid date');
 const year=String(new Date(d.getTime()+3*3600000).getUTCFullYear());
 return {year,name:r.filename,path:'/api/signing/records/'+encodeURIComponent(r.record)+'/pdf?version='+r.version,bytes:Number(r.bytes)};
}
async function run(){
 const setup=new Alert();setup.title='أرشفة سجلات المدرسة';setup.message='على جهاز المدير الموثوق فقط. تُحفظ ملفات PDF في iCloud الخاص بهذا الجهاز. لا تحفظ كلمة المرور.';
 setup.addTextField('https://example.org','');setup.addTextField('حساب المدير','');setup.addSecureTextField('كلمة المرور','');setup.addAction('تصدير');setup.addCancelAction('إلغاء');
 if(await setup.presentAlert()!==0)return;
 const origin=originOf(setup.textFieldValue(0)),account=setup.textFieldValue(1);let password=setup.textFieldValue(2),session='';
 async function request(path,body,binary=false){
  const q=new Request(origin+path);q.timeoutInterval=60;q.onRedirect=()=>null;
  q.headers={...(session?{Authorization:'Bearer '+session}:{}),...(body?{'Content-Type':'application/json'}:{})};
  if(body){q.method='POST';q.body=JSON.stringify(body)}
  const result=binary?await q.load():await q.loadJSON();
  if(q.response.statusCode!==200)throw Error('Request failed');
  return {result,response:q.response};
 }
 try{
  const login=await request('/api/signing/login',{account,password});password='';
  const headers=login.response.headers||{},key=Object.keys(headers).find(k=>k.toLowerCase()==='set-cookie');
  session=String(headers[key]||'').match(/(?:^|;\s*)hani_session=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
  if(!session)throw Error('Session missing');
  const me=(await request('/api/signing/me')).result;if(me.role!=='manager'||me.id!==account)throw Error('Manager only');
  const rows=(await request('/api/signing/archive')).result;if(!Array.isArray(rows))throw Error('Invalid archive');
  const fm=FileManager.iCloud(),root=fm.joinPath(fm.documentsDirectory(),'مدرسة ابتدائية'),records=fm.joinPath(root,'سجلاتي');
  for(const dir of [root,fm.joinPath(root,'تحديثات (مرجع)'),records,fm.joinPath(records,'أرشيف')])if(!fm.fileExists(dir))fm.createDirectory(dir,true);
  let saved=0,existing=0;
  for(const row of rows){
   const e=archiveEntry(row),folder=fm.joinPath(records,e.year);if(!fm.fileExists(folder))fm.createDirectory(folder,true);
   const destination=fm.joinPath(folder,e.name),data=(await request(e.path,undefined,true)).result,encoded=data.toBase64String();
   if(data.getBytes().length!==e.bytes||!encoded.startsWith('JVBERi0'))throw Error('Invalid PDF');
   if(fm.fileExists(destination)){await fm.downloadFileFromiCloud(destination);if(fm.read(destination).toBase64String()!==encoded)throw Error('Archive conflict; existing file preserved');existing++;continue}
   const tmp=destination+'.partial-'+UUID.string();try{fm.write(tmp,data);if(fm.read(tmp).toBase64String()!==encoded)throw Error('Write failed');if(fm.fileExists(destination))throw Error('Archive conflict');fm.move(tmp,destination);saved++}finally{if(fm.fileExists(tmp))fm.remove(tmp)}
  }
  const done=new Alert();done.title='انتهى التصدير المحلي';done.message='جديد: '+saved+' — موجود: '+existing+'؛ تحقق من اكتمال مزامنة iCloud في تطبيق الملفات.';done.addAction('تم');await done.presentAlert();
 }finally{password='';if(session){try{await request('/api/signing/logout',{})}catch{}session=''}}
}
if(typeof module!=='undefined'&&module.exports)module.exports={originOf,archiveEntry};
else run().catch(async()=>{const a=new Alert();a.title='تعذر إكمال الأرشفة';a.message='تحقق من الاتصال والحساب أو تعارض ملف موجود. لم تحذف النسخ السابقة.';a.addAction('تم');await a.presentAlert()}).finally(()=>Script.complete());
