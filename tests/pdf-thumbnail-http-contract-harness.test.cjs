'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {deflateSync}=require('node:zlib');
const {verifyThumbnailHttp,rasterSize}=require('./fixtures/pdf-thumbnail-http-contract.cjs');

// In-memory, original two-color PNG response doubles; no project endpoint called.
function crc32(bytes){
  let n=0xffffffff;
  for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}
  return (n^0xffffffff)>>>0;
}
function chunk(tag,data){
 const type=Buffer.from(tag),size=Buffer.alloc(4),crc=Buffer.alloc(4);
 size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));
 return Buffer.concat([size,type,data,crc]);
}
function png(rgb,width=2,height=2){
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=2;
 const row=Buffer.concat([Buffer.from([0]),...Array.from({length:width},()=>Buffer.from(rgb))]);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.concat(Array.from({length:height},()=>row)))),chunk('IEND',Buffer.alloc(0))]);
}
const red=png([255,0,0]),green=png([0,165,0]);
const config={record:'synthetic-record',allowedActor:'manager',deniedActors:['anonymous','teacher','foreign-manager','revoked-supervisor'],versions:[1,2],missingVersion:99,limits:{maxBytes:1024,maxWidth:8,maxHeight:8}};
function adapter(fault){
 return async ({path,actor})=>{
  const q=new URL(path,'http://synthetic.invalid').searchParams;
  const v=q.getAll('version');
  const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
  const fail=(status)=>new Response('{}',{status,headers:{...headers,'content-type':'application/json'}});
  if(actor!=='manager'&&fault!=='roleLeak')return fail(403);
  if(v.length!==1||!['1','2','99'].includes(v[0]))return fail(400);
  if(v[0]==='99')return fail(404);
  const image=fault==='wrongVersion'?red:(v[0]==='1'?red:green);
  if(fault==='cacheLeak')headers['cache-control']='public, max-age=60';
  if(fault==='etag')headers.etag='"synthetic"';
  if(fault==='oversize')return new Response(png([255,0,0],9,2),{headers:{...headers,'content-type':'image/png'}});
  if(fault==='pdf')return new Response(Buffer.from('%PDF-1.4'),{headers:{...headers,'content-type':'application/pdf'}});
  return new Response(image,{headers:{...headers,'content-type':'image/png'}});
 };
}
test('contract harness accepts a compliant synthetic response matrix',async()=>{
 const r=await verifyThumbnailHttp({...config,request:adapter()});
 assert.equal(r.verifiedImages,2);assert.equal(r.invalidVersionCases,8);assert.equal(r.deniedActors,4);
 assert.deepEqual([r.first.width,r.first.height],[2,2]);
});
for(const fault of ['wrongVersion','cacheLeak','etag','oversize','pdf','roleLeak']){
 test('contract harness rejects '+fault,async()=>{
  await assert.rejects(verifyThumbnailHttp({...config,request:adapter(fault)}));
 });
}
test('raster parser rejects fake JPEG and non-PNG bytes',()=>{
 assert.throws(()=>rasterSize(Buffer.from('not an image'),'image/png'));
 assert.throws(()=>rasterSize(Buffer.from([0xff,0xd8,0xff,0xd9,0]),'image/jpeg'));
});
