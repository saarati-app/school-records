'use strict';
const {execFile}=require('node:child_process');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {folder,take,digest}=require('./drop.cjs');
const {validate}=require('../windows/host.cjs');
const endpoint='/api/signing/staff-reconciliation/hodoor/pair';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const local='127.0.0.1:8443';
function processPair(payload){
 return new Promise((resolve,reject)=>{
  const child=execFile(process.platform==='win32'?'python.exe':'python3',
    ['-I','-B',path.join(__dirname,'pair.py'),folder()],{timeout:24000,windowsHide:true,maxBuffer:4096},(error,stdout)=>{
     if(error)return reject(Error('Pair rejected'));
     try{resolve(JSON.parse(stdout))}catch{reject(Error('Receipt unavailable'))}
    });
  child.stdin.on('error',reject);
  child.stdin.end(JSON.stringify(payload));
 });
}
async function receive(req,res,actor,auth){
 if(req.method!=='POST'||req.url!==endpoint)fail(405,'POST required');
 if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==local||req.headers.origin!=='http://'+local||
    !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(403,'Local origin required');
 async function verify(){
  const profile=await auth.profile(actor);
  if(!actor.id||profile.id!==actor.id||profile.role!=='manager'||actor.id!=='acceptance-manager')fail(403,'Synthetic manager only');
 }
 await verify();
 let size=0;const chunks=[];
 for await(const b of req){size+=b.length;if(size>14000000)fail(413,'Pair too large');chunks.push(b)}
 let receipt;
 try{
  const body=JSON.parse(Buffer.concat(chunks).toString());
  let input;
  if(Object.keys(body).join()==='ticket'){
   const request=take(body.ticket);
   const [a,p]=validate(request,path.join(os.homedir(),'Downloads'));
   const files=[a,p].map(f=>fs.readFileSync(f));
   if(files.some((b,i)=>digest(b)!==request.digests[i]))throw Error('Download changed');
   input={from:request.from,to:request.to,attendance:files[0].toString('base64'),permissions:files[1].toString('base64')};
  }else{
   if(Object.keys(body).sort().join()!=='attendance,permissions')throw Error();
   input=body;
  }
  for(const b of [input.attendance,input.permissions]){
   if(typeof b!=='string'||!b.startsWith('UEsDB')||b.length>6990508||Buffer.byteLength(b,'base64')>5242880)throw Error();
  }
  receipt=await processPair(input);
  if(!/^[a-f0-9]{64}$/.test(receipt.id)||receipt.files!==2)throw Error();
 }catch{fail(422,'تعذر استلام التقريرين معًا. تحقق من النوع والفترة والبيانات الوهمية.')}
 await verify();
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.end(JSON.stringify(receipt));
}
module.exports={receive,endpoint};
