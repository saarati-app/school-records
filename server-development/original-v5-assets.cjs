'use strict';
// Frozen original V5 UI only. Use the existing exclusive owner gate; never
// import the prior cloud credentials or enable a service worker that caches
// authenticated responses. No database operation or developed UI is involved.
const fs=require('node:fs'),path=require('node:path');
const prefix='/api/signing/v5-original/';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
function originalV5Assets(root=path.join(__dirname,'..','v5-original')){
  const out=Object.create(null);
  const include=(rel)=>{
    const file=path.join(root,rel),type=types[path.extname(rel)];
    if(!type||fs.realpathSync(file)!==path.join(fs.realpathSync(root),rel))throw Error('Unexpected original V5 asset');
    out[prefix+rel]={type,body:fs.readFileSync(file)};
  };
  for(const item of fs.readdirSync(root,{withFileTypes:true})){
    if(!item.isFile()||!types[path.extname(item.name)]||/^(?:workspace\d+\.html|sw\.js|portal-config\.js)$/.test(item.name))continue;
    include(item.name);
  }
  for(const rel of fs.readdirSync(path.join(root,'templates4985'))){
    if(/^(?:identity|template)-\d{2}\.pdf$/.test(rel))include('templates4985/'+rel);
  }
  // Narrow, owner-protected allowlist of unsigned static template previews in
  // the sibling repository directory. No archive bytes or request-derived paths.
  const previewRoot=path.join(path.dirname(root),'template-previews');
  const previewNames=[3,4,...Array.from({length:25},(_,i)=>12+i)].map(n=>'identity-'+String(n).padStart(2,'0')+'.jpg').concat(['accountability.jpg','waiting.jpg']);
  for(const name of previewNames){
    const file=path.join(previewRoot,name),real=fs.realpathSync(file);
    if(real!==path.join(fs.realpathSync(previewRoot),name))throw Error('Unexpected original preview asset');
    const body=fs.readFileSync(real);
    if(body.length>1024*1024||body[0]!==0xff||body[1]!==0xd8||body[2]!==0xff)throw Error('Invalid original preview asset');
    out[prefix+'template-previews/'+name]={type:'image/jpeg',body};
  }
  out[prefix+'portal-config.js']={type:types['.js'],body:Buffer.from('window.SCHOOL_CLOUD={};\n')};
  return out;
}
module.exports={originalV5Assets,prefix};
