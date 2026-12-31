'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,createHash}=require('node:crypto');
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
const dir=()=>path.join(os.homedir(),'.hani-hodoor-acceptance');
function folder(){
 const root=dir();
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 if(fs.lstatSync(root).isSymbolicLink())throw Error('Invalid local folder');
 return root;
}
function issue({attendance,permissions,from,to}){
 const root=folder(),ticket=randomBytes(32).toString('hex');
 const file=path.join(root,ticket+'.json');
 for(const name of fs.readdirSync(root)){
  if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
  const old=path.join(root,name);
  if(fs.statSync(old,{throwIfNoEntry:false})?.mtimeMs<Date.now()-180000)fs.rmSync(old,{force:true});
 }
 fs.writeFileSync(file,JSON.stringify({attendance,permissions,from,to,action:'import',digests:[attendance,permissions].map(file=>digest(fs.readFileSync(file)))}),{flag:'wx',mode:0o600});
 return {ok:true,ticket};
}
function take(ticket){
 if(typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))throw Error('Invalid ticket');
 const file=path.join(folder(),ticket+'.json'),stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.nlink!==1||stat.size>16384||Date.now()-stat.mtimeMs>180000)throw Error('Expired ticket');
 const req=JSON.parse(fs.readFileSync(file,'utf8'));
 fs.unlinkSync(file);
 return req;
}
module.exports={issue,take,folder,digest};
