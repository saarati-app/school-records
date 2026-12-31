'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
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
 if(req.action==='ready')return {ready:true};
 const [a,p]=validate(req,path.join(os.homedir(),'Downloads'));
 const result=execFileSync(cfg.pwsh,['-NonInteractive','-NoLogo','-NoProfile','-File',path.join(__dirname,'HodoorLocal.ps1'),'-NativeImport','-Attendance',a,'-Permissions',p,'-FromDay',req.from,'-ToDay',req.to],{timeout:60000,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 return {ok:['saved','duplicate'].includes(result),duplicate:result==='duplicate'};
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
