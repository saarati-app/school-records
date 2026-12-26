'use strict';
// Compress only immutable public code assets. Never compress credentialed API
// responses, HTML containing session information, generated documents or IDs.
const {gzip}=require('node:zlib');
const {promisify}=require('node:util');
const gzipAsync=promisify(gzip), encoded=new WeakMap();
function publicCodeAsset(path,asset,body){
 return !!asset&&typeof asset==='object'&&Buffer.isBuffer(body)&&body===asset.body&&body.length>=1024&&body.length<=8*1024*1024&&
  (/^\/clean-v5\/[a-zA-Z0-9_./-]+\.(?:js|mjs|css)$/.test(path)||
   /^\/hani-pdf-engine\/[a-zA-Z0-9_./-]+\.(?:js|mjs|wasm)$/.test(path));
}
function acceptsGzip(value){
 let explicit=null,wild=null;
 for(const part of String(value||'').split(',')){const [coding,...params]=part.trim().toLowerCase().split(';').map(x=>x.trim());if(coding!=='gzip'&&coding!=='*')continue;const q=params.find(x=>/^q\s*=/.test(x)),weight=q===undefined?1:Number(q.split('=')[1].trim()),accepted=Number.isFinite(weight)&&weight>0&&weight<=1;if(coding==='gzip')explicit=accepted;else wild=accepted;}
 return explicit??wild??false;
}
async function publicStaticBody(req,res,path,asset,body){
 if(!publicCodeAsset(path,asset,body))return body;
 const vary=String(res.getHeader('Vary')||'').split(',').map(x=>x.trim()).filter(Boolean);if(!vary.some(x=>x.toLowerCase()==='accept-encoding'||x==='*'))vary.push('Accept-Encoding');res.setHeader('Vary',vary.join(', '));
 if(!acceptsGzip(req.headers['accept-encoding']))return body;
 let promise=encoded.get(asset);if(!promise){promise=gzipAsync(body,{level:5}).catch(()=>null);encoded.set(asset,promise);}
 const result=await promise;if(!result||result.length>=body.length)return body;
 res.setHeader('Content-Encoding','gzip');res.setHeader('Content-Length',String(result.length));return result;
}
module.exports={publicStaticBody,acceptsGzip};
