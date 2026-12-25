'use strict';
// A derivative of the exact approved, immutable source PDF, not a second template.
// Render once per runtime/template; no school or user data is stored in this cache.
const {spawn}=require('node:child_process');
const {sourceBytes}=require('./clean-documents.cjs');
const pending=new Map();
const SCALE=540,MAX_OUTPUT=2*1024*1024,MAX_ACTIVE=2;
let running=0;const wait=[];
const err=(status,message)=>Object.assign(Error(message),{status});
function slot(){if(running<MAX_ACTIVE){running++;return Promise.resolve();}return new Promise((resolve,reject)=>{if(wait.length>=20)return reject(err(503,'معاينات القوالب مشغولة مؤقتًا'));wait.push(resolve)});}
function leave(){const next=wait.shift();if(next)next();else running--;}
async function raster(bytes){await slot();try{return await new Promise((resolve,reject)=>{
 const child=spawn('pdftoppm',['-f','1','-l','1','-singlefile','-scale-to',String(SCALE),'-png','-'],{stdio:['pipe','pipe','ignore']});let size=0,parts=[],done=false;
 const finish=(e,b)=>{if(done)return;done=true;clearTimeout(timer);if(e){child.kill('SIGKILL');reject(e);}else resolve(b);};const timer=setTimeout(()=>finish(err(503,'تعذرت مصغرة القالب مؤقتًا')),10000);
 child.on('error',()=>finish(err(503,'محرك معاينة القوالب غير متاح')));child.stdin.on('error',()=>{});child.stdout.on('data',b=>{size+=b.length;if(size>MAX_OUTPUT)finish(err(422,'مصغرة القالب كبيرة'));else parts.push(b)});
 child.on('close',code=>{const b=Buffer.concat(parts);if(code!==0||b.length<24||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.readUInt32BE(16)<1||b.readUInt32BE(20)<1||Math.max(b.readUInt32BE(16),b.readUInt32BE(20))>SCALE)finish(err(422,'تعذر عرض القالب'));else finish(null,b);});child.stdin.end(bytes);
 });}finally{leave();}}
function render(id){if(!Number.isSafeInteger(id))throw err(404,'القالب غير معتمد');const bytes=sourceBytes(id);if(!pending.has(id)){const p=raster(bytes).catch(e=>{pending.delete(id);throw e});pending.set(id,p);}return pending.get(id);}
module.exports={render};
