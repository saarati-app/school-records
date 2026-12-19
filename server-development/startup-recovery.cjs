'use strict';
// Retry readiness reads only; never replay mutations or migrations.
const transient=new Set(['ECONNREFUSED','ECONNRESET','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH','EAI_AGAIN','57P01','57P02','57P03','08001','08006','53300']);
async function waitForDatabase(check,{attempts=1,delay=1000,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!Number.isInteger(attempts)||attempts<1||attempts>6)throw Error('Invalid startup retry count');
 for(let i=1;i<=attempts;i++){
  try{return await check()}catch(e){if(i===attempts||(!transient.has(e.code)&&!['Connection terminated due to connection timeout','timeout exceeded when trying to connect'].includes(e.message)))throw e;await sleep(delay*i);}
 }
}
module.exports={waitForDatabase};
