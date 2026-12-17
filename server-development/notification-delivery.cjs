'use strict';
// Transport-independent retry policy. No provider, background sender or external transmission.
const maxAttempts=5;
function nextAttempt(attempts,now=Date.now()){if(!Number.isSafeInteger(attempts)||attempts<1||attempts>maxAttempts||!Number.isFinite(now))throw Error('Invalid retry state');return attempts===maxAttempts?null:now+Math.min(3600000,30000*2**(attempts-1))}
function deliveryJob(message){if(!message||message.status!=='approved'||!message.decided_by||typeof message.id!=='string'||! /^[a-f0-9-]{36}$/.test(message.id)||typeof message.recipient!=='string'||!message.recipient)throw Error('Approved message required');return {id:'message:'+message.id,recipient:message.recipient,notice:'لديك إشعار جديد في بوابة المدرسة',attempts:0,status:'pending'}}
function settle(job,result,now=Date.now()){if(!job||job.status!=='pending'||!Number.isSafeInteger(job.attempts)||job.attempts<0||job.attempts>=maxAttempts)throw Error('Invalid job');if(result?.accepted===true&&typeof result.receipt==='string'&&result.receipt.length>0&&result.receipt.length<=200)return {...job,attempts:job.attempts+1,status:'accepted',receipt:result.receipt,nextAt:null};const attempts=job.attempts+1,nextAt=nextAttempt(attempts,now);return {...job,attempts,status:nextAt===null?'failed':'pending',nextAt}}
module.exports={deliveryJob,settle,nextAttempt};
