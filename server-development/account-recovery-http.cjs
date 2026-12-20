'use strict';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function open(service,changeName,reserve){
 const addresses=new Map(); let windowStart=0,total=0,active=0;
 function checkOrigin(req,local){
  const tls=req.socket.encrypted;
  if(!tls&&!local)fail(403,'HTTPS required');
  const expected=(tls?'https://':'http://')+req.headers.host;
  if(req.headers.origin!==expected||(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))fail(403,'Forbidden origin');
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))fail(415,'JSON required');
 }
 function charge(req,res,action){
  const now=Date.now(),window=Math.floor(now/60000);
  if(window!==windowStart){windowStart=window;total=0;addresses.clear()}
  // A direct peer, not a client-supplied forwarded address. The global cap
  // also bounds in-memory address storage and work per process.
  const key=action+':'+req.socket.remoteAddress,count=addresses.get(key)||0;
  if(count>=8||total>=60||active>=4){res.setHeader('Retry-After','60');fail(429,'حاول مرة أخرى بعد دقيقة');}
  addresses.set(key,count+1);total++;active++;
 }
 return async ({req,res,action,cookie,auth,ownerDashboard,body,local})=>{
  checkOrigin(req,local);charge(req,res,action);
  try{
   if(!await reserve(action)){res.setHeader('Retry-After','60');fail(429,'حاول مرة أخرى بعد دقيقة');}
   if(action==='enroll'||action==='username'){
    const actor=await auth.verify(cookie);
    if(await ownerDashboard?.needsActivation?.(actor))fail(428,'يجب تغيير كلمة المرور المؤقتة قبل الدخول');
    if(action==='username'){if(!changeName)fail(404,'Not found');return await changeName(actor,await body(req,2048));}
    return await service.enroll(actor,await body(req,2048));
   }
   return await service.recover(await body(req,2048));
  }finally{active--}
 };
}
module.exports={open};

