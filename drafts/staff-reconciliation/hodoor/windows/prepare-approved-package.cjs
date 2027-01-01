'use strict';
// Builds only source files into a new directory; does not install an extension,
// write Windows registry, open a site, contact a server, or access any roster.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {origin}=require('./local-approved.cjs');
const root=path.join(__dirname,'..');
const files=[
 'extension/worker.js','extension/period.js','extension/options.js','extension/options.html',
 'windows/host.cjs','windows/local-approved.cjs','windows/Register-EdgeReview.ps1','windows/Install-HodoorShortcut.ps1','windows/Provision-HodoorRoster.ps1',
 ...['coded-pair-transport.cjs','receipt-import.cjs','reconcile.cjs','storage.cjs','coded-batch.cjs','deployment-scope.cjs','binding.cjs','drop.cjs','python-runtime.cjs','pair.py','xlsx-preview.py','windows-protected-key.py','requirements-local.txt'].map(x=>'server/'+x)
];
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function build(destination,output){
 const approved=origin(destination);
 if(approved==='https://hather-ui.moe.gov.sa')throw Error('Official source is not the destination');
 const target=path.resolve(output);
 if(fs.existsSync(target)||fs.realpathSync(path.dirname(target))!==path.dirname(target))throw Error('Choose a new explicit local output directory');
 fs.mkdirSync(target,{mode:0o700});
 try{
  for(const f of files){
   const input=path.join(root,f),out=path.join(target,f);
   if(!fs.lstatSync(input).isFile()||fs.realpathSync(input)!==input)throw Error('Invalid package source');
   fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});fs.copyFileSync(input,out,fs.constants.COPYFILE_EXCL);
  }
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'extension/manifest.json'),'utf8'));
  manifest.version='0.5.3';manifest.description='تحديث حضوري · معالجة محلية وإرسال البيانات المرمزة فقط';
  manifest.host_permissions=['https://hather-ui.moe.gov.sa/*',approved+'/*'];
  fs.writeFileSync(path.join(target,'extension/manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  fs.writeFileSync(path.join(target,'approved-package.json'),JSON.stringify({mode:'approved-coded',origin:approved,version:manifest.version},null,2)+'\n',{flag:'wx'});
  const selected=[...files,'extension/manifest.json','approved-package.json'].sort();
  const hashes=Object.fromEntries(selected.map(f=>[f,sha(path.join(target,f))]));
  fs.writeFileSync(path.join(target,'PACKAGE-SHA256.json'),JSON.stringify(hashes,null,2)+'\n',{flag:'wx'});
  return {files:selected.length+1,version:manifest.version,origin:approved,manifestSha:sha(path.join(target,'PACKAGE-SHA256.json'))};
 }catch(e){
  // Only files just created inside the exact fresh directory; leave any
  // unexpected objects for review rather than deleting unrelated content.
  throw Object.assign(Error('Incomplete candidate package; do not install'),{cause:e});
 }
}
if(require.main===module){if(process.argv.length!==4)throw Error('Usage: prepare-approved-package <approved HTTPS origin> <new output directory>');console.log(JSON.stringify(build(process.argv[2],process.argv[3])))}
module.exports={build,files};
