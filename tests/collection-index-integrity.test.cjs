'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{PDFDocument,PDFName,PDFArray,PDFDict,PDFNumber}=require('pdf-lib');
const {renderCollection,collectionIndexHeader}=require('../server-development/admin-collection-pdf.cjs'),sha=b=>createHash('sha256').update(b).digest('hex');
test('exact authenticated collection header covers only renderer-owned internal index, ignores evidence links and rejects tampered TOC',{timeout:120000},async()=>{
 const source=await PDFDocument.create({updateMetadata:false}),p=source.addPage([595.28,841.89]);
 // An arbitrary source annotation is deliberately not part of the generated index.
 const external=source.context.register(source.context.obj({Type:'Annot',Subtype:'Link',Rect:[40,50,150,80],A:{S:'URI',URI:source.context.obj('example.invalid')}}));
 p.node.set(PDFName.of('Annots'),source.context.obj([external]));const original=Buffer.from(await source.save({updateFieldAppearances:false})),before=sha(original);
 const bytes=await renderCollection({kind:'general',schoolName:'مدرسة اختبار',scope:{academicYear:'1448',semester:1},title:'اجتماعات تجريبية',entries:Array.from({length:12},(_,i)=>({title:'اجتماع '+i,status:i===0?'معتمد':'لم ينفذ',...(i===0?{bytes:original}:{})}))});
 const header=await collectionIndexHeader(bytes),meta=JSON.parse(header),doc=await PDFDocument.load(bytes,{updateMetadata:false});
 assert.equal(meta.sha,sha(bytes));assert.equal(meta.pages,15);assert.equal(meta.indexPages,2);assert.equal(meta.links.length,12);assert.ok(header.length<4096);assert.equal(sha(original),before);
 assert.deepEqual(meta.links.map(l=>l.slice(0,2)),Array.from({length:12},(_,i)=>[2+Math.floor(i/10),4+i]));assert.ok(meta.rects.every(r=>r.length===4&&r.every(Number.isInteger)));
 assert.ok(!header.includes('URI')&&!header.includes('example.invalid'));assert.ok(doc.getPage(3).node.lookupMaybe(PDFName.of('Annots'),PDFArray)?.size()>0);
 const first=doc.context.lookup(doc.getPage(1).node.lookup(PDFName.of('Annots'),PDFArray).get(0),PDFDict);first.set(PDFName.of('A'),doc.context.obj({S:'URI',URI:'example.invalid'}));assert.equal(await collectionIndexHeader(Buffer.from(await doc.save({updateFieldAppearances:false}))),null);
 const altered=await PDFDocument.load(bytes,{updateMetadata:false});altered.catalog.set(PDFName.of('HaniCollectionIndexV1'),PDFNumber.of(3));assert.equal(await collectionIndexHeader(Buffer.from(await altered.save({updateFieldAppearances:false}))),null);
 assert.equal(await collectionIndexHeader(original),null);
 console.log('COLLECTION_INDEX_EXACT_DIGEST_TWO_PAGES_NO_EXTERNAL_EVIDENCE_LINKS_PASS');
});
test('client index parser binds only exact authorized collection response and rejects tampered digest, ticket, links and actions',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),app=fs.readFileSync(require('node:path').join(__dirname,'../clean-v5/app.js'),'utf8'),start=app.indexOf('const collectionIndexes=new WeakMap()'),end=app.indexOf('async function pdfBytes(',start);
 const parse=vm.runInNewContext(app.slice(start,end)+'\n({bindCollectionIndex,collectionIndexes})',{pdfContext:path=>({collectionIndex:path==='collection'}),rasterSessions:new WeakMap()});
 // Execute original function, not a reimplementation. Supply existing
 // same-response raster seed and independent numeric header on a fake response.
 const seed=new WeakMap(),parser=vm.runInNewContext(app.slice(start,end)+'\n({bindCollectionIndex,collectionIndexes})',{pdfContext:path=>({collectionIndex:path==='collection'}),rasterSessions:seed});
 const digest='a'.repeat(64),ticket='12345678-1234-1234-1234-123456789abc',bytes={manifest:true,digest},m={v:1,sha:digest,pages:4,indexPages:1,rects:[[1,1,90000,5000]],links:[[2,4,0]]};
 const res=(meta,extra={})=>({headers:{get:k=>k==='x-hani-collection-index'?JSON.stringify(meta):extra[k]||null}});seed.set(bytes,{digest,ticket,ready:true});
 parser.bindCollectionIndex(bytes,'collection',res(m),digest,ticket);assert.ok(parser.collectionIndexes.get(bytes));
 for(const bad of [{...m,sha:'b'.repeat(64)},{...m,links:[[2,2,0]]},{...m,links:[[3,4,0]]},{...m,links:[[2,4,0],[2,3,0]]},{...m,url:'https://example.invalid'},{...m,rects:[[99000,1,90000,1]]}]){parser.bindCollectionIndex(bytes,'collection',res(bad),digest,ticket);assert.equal(parser.collectionIndexes.has(bytes),false);}
 parser.bindCollectionIndex(bytes,'collection',res(m),digest,'wrong');assert.equal(parser.collectionIndexes.has(bytes),false);
 parser.bindCollectionIndex(bytes,'other',res(m),digest,ticket);assert.equal(parser.collectionIndexes.has(bytes),false);
 const full=new ArrayBuffer(128);parse.bindCollectionIndex(full,'collection',res(m),digest,null);assert.ok(parse.collectionIndexes.has(full));parse.bindCollectionIndex(full,'collection',res(m,{'x-hani-collection-digest':digest}),null,null);assert.ok(parse.collectionIndexes.has(full));parse.bindCollectionIndex(full,'collection',res(m),null,null);assert.equal(parse.collectionIndexes.has(full),false);
 console.log('CLIENT_COLLECTION_INDEX_EXACT_RESPONSE_FAIL_CLOSED_PASS');
});
