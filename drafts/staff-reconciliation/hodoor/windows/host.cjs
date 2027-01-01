'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {issue}=require('../server/drop.cjs');
const {day}=require('../server/reconcile.cjs');
function checkedFile(name,folder,now){
 if(typeof name!=='string'||!path.isAbsolute(name)||path.dirname(name)!==folder||
 !/^[^:\\/]+\.xlsx$/i.test(path.basename(name))||fs.realpathSync(name)!==name)throw Error('Unexpected path');
 const file=fs.lstatSync(name);
 if(!file.isFile()||file.nlink!==1||!file.size||file.size>5242880||file.birthtimeMs<now-180000||file.birthtimeMs>now+5000)throw Error('Unexpected download');
 return name;
}
function validate(req,folder,now=Date.now()){
 if(req.action!=='import'||req.attendance===req.permissions||day(req.from)!==req.from||day(req.to)!==req.to||req.from>req.to||Date.parse(req.to)-Date.parse(req.from)>366*86400000)throw Error('Invalid batch');
 return [checkedFile(req.attendance,folder,now),checkedFile(req.permissions,folder,now)];
}
function handle(req){
 const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,'native-settings.json'),'utf8'));
 if(process.platform!=='win32'||process.argv[2]!=='chrome-extension://'+cfg.id+'/')throw Error('Unexpected sender');
 if(cfg.mode==='approved-coded'){
  const approved=require('./local-approved.cjs');
  if(req.action==='ready')return approved.ready(cfg.origin);
  if(req.action==='bindings'&&Object.keys(req).length===1)return approved.localBindings(cfg.origin);
  if(req.action==='manual-receipt'&&Object.keys(req).sort().join()==='action,receipt')return approved.readReceipt(req.receipt,cfg.origin);
  validate(req,path.join(os.homedir(),'Downloads'));
  return approved.ingest(req,cfg.origin);
 }
 if(cfg.mode!==undefined&&cfg.mode!=='synthetic')throw Error('Unknown native host mode');
 if(req.action==='ready')return {ready:true};
 validate(req,path.join(os.homedir(),'Downloads'));
 return issue(req);
}
function reply(value){
 const body=Buffer.from(JSON.stringify(value)),header=Buffer.alloc(4);
 header.writeUInt32LE(body.length);process.stdout.write(Buffer.concat([header,body]),()=>process.exit(0));
}
if(require.main===module){
 let b=Buffer.alloc(0);
 process.stdin.on('data',chunk=>{
  b=Buffer.concat([b,chunk]);if(b.length<4)return;
  const n=b.readUInt32LE();if(n>16384||b.length>n+4)return process.exit(1);
  if(b.length===n+4){process.stdin.pause();try{reply(handle(JSON.parse(b.subarray(4))))}catch{reply({ok:false})}}
 });
}
module.exports={validate};
