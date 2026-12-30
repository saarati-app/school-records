'use strict';
// Async offline review tool, not a web upload endpoint or server-side proxy.
// Usage: node curriculum-import.cjs catalogue.json review.json output.json
// Input review is a trusted operator-controlled file, never teacher-supplied.
// The reviewed term evidence MUST independently identify the academic term.
const fs=require('node:fs/promises'),crypto=require('node:crypto'),{PDFDocument}=require('pdf-lib'),{catalog,urlOk,officialEvidence}=require('./curriculum-library.cjs');
async function verify(r,review,{fetcher=fetch}={}){
 if(!urlOk(r.fileUrl)||!review||review.fileUrl!==r.fileUrl||![1,2].includes(review.semester)||!officialEvidence(review.termEvidence)||review.termConfirmed!==true||review.bytesAuthorized!==true)throw Error('Review must attest exact official term and byte access');
 const res=await fetcher(r.fileUrl,{redirect:'error',signal:AbortSignal.timeout(90000),headers:{accept:'application/pdf'}});
 if(!res.ok||!/^application\/(pdf|octet-stream)(?:;|$)/i.test(res.headers.get('content-type')||''))throw Error('Official source did not return a permitted PDF');
 const max=100000000,declared=Number(res.headers.get('content-length')||0);if(declared>max)throw Error('Book too large');
 let size=0;const chunks=[];for await(const c of res.body){size+=c.byteLength;if(size>max)throw Error('Book too large');chunks.push(c);}const data=Buffer.concat(chunks,size);
 if(data.subarray(0,5).toString()!=='%PDF-')throw Error('Not a PDF');
 const pdf=await PDFDocument.load(data,{ignoreEncryption:false,throwOnInvalidObject:true});const pages=pdf.getPageCount();if(!pages||pages>2000)throw Error('Page count out of range');
 return {...r,semester:review.semester,termEvidence:review.termEvidence,sha256:crypto.createHash('sha256').update(data).digest('hex'),bytes:size,pages,bytesVerified:true,reviewedAt:new Date().toISOString()};
}
async function main(){const [input,reviews,out]=process.argv.slice(2);if(!input||!reviews||!out||input===out)throw Error('Use distinct input/review/output paths');const draft=JSON.parse(await fs.readFile(input,'utf8')),review=JSON.parse(await fs.readFile(reviews,'utf8'));catalog(draft);const map=new Map(review.map(x=>[x.fileUrl,x]));if(map.size!==review.length||review.some(x=>!draft.records.some(r=>r.fileUrl===x.fileUrl)))throw Error('Unknown or duplicate review');const rows=[];for(const r of draft.records){if(!map.has(r.fileUrl)){rows.push(r);continue;}rows.push(await verify(r,map.get(r.fileUrl)));}const result={...draft,status:'reviewed-manifest',records:rows};catalog(result);await fs.writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});module.exports={verify};
