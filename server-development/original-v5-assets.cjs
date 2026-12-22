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
  out[prefix+'portal-config.js']={type:types['.js'],body:Buffer.from('window.SCHOOL_CLOUD={};\n')};
  return out;
}
module.exports={originalV5Assets,prefix};
