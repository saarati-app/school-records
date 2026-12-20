'use strict';
(()=>{
 const $=id=>document.getElementById(id),prefix='/api/signing/';
 let actor,epoch=0;
 async function request(path,payload){
  const options=payload===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)};
  const res=await fetch(prefix+path,{cache:'no-store',credentials:'same-origin',...options});
  const data=await res.json();
  if(!res.ok)throw Error(res.status===429?'حاول مرة أخرى بعد دقيقة':res.status===428?'غيّر كلمة المرور المؤقتة أولًا':res.status===401?'تحقق من كلمة المرور أو سجّل الدخول مجددًا':[400,409].includes(res.status)&&typeof data.error==='string'?data.error:'تعذر إتمام العملية.');
  return data;
 }
 async function session(){try{actor=await request('me');$('enrollment').hidden=false;$('nameSettings').hidden=false;$('redemption').hidden=true}catch{actor=null;$('enrollment').hidden=true;$('nameSettings').hidden=true;$('redemption').hidden=false}}
 window.addEventListener('pagehide',()=>{epoch++;actor=null;$('codes').textContent='';$('codes').hidden=true;$('status').textContent='';$('enroll').reset();$('recover').reset();$('username').reset()});
 window.addEventListener('pageshow',()=>void session());
 for(const action of ['enroll','recover','username']){
  const form=$(action),button=form.querySelector('button');
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(button.disabled)return;
   $('status').textContent='';$('codes').textContent='';$('codes').hidden=true;
   if(action==='recover'&&$('newPassword').value!==$('confirmPassword').value){$('status').textContent='كلمتا المرور غير متطابقتين.';return}
   const expected=actor?.id,generation=epoch;
   if(action!=='recover'&&!expected)return;
   const payload=action==='enroll'?{expectedAccount:expected,currentPassword:$('current').value}:action==='username'?{expectedAccount:expected,loginName:$('loginName').value,currentPassword:$('namePassword').value}:{code:$('code').value.trim(),newPassword:$('newPassword').value};
   button.disabled=true;form.reset();
   try{
    const result=await request('account-recovery/'+action,payload);
    if(generation!==epoch)return;
    if(action==='enroll'){
     if((await request('me')).id!==expected||generation!==epoch)return;
     $('codes').textContent=result.codes.join('\n');$('codes').hidden=false;
    }else if(action==='username'){
     $('status').textContent='تم تغيير اسم المستخدم إلى '+result.loginName+'. ارجع إلى البوابة وسجّل الدخول بالاسم الجديد.';
     actor=null;$('enrollment').hidden=true;$('nameSettings').hidden=true;
    }else{
     $('status').textContent='تم تعيين كلمة المرور. اسم المستخدم: '+result.account+'؛ ارجع إلى البوابة لتسجيل الدخول.';
    }
   }catch(error){if(generation===epoch)$('status').textContent=error.message}
   finally{button.disabled=false}
  });
 }
})();

