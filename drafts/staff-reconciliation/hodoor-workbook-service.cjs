'use strict';
// Isolated server boundary: never trust a client-supplied digest, rows, or worksheet index.
// Authentication is supplied by the central session service before calling these methods.
const {decode}=require('./hodoor-xlsx.cjs'),{open}=require('./hodoor-store.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function openWorkbookService(pool){
 const store=open(pool);
 async function parsed(session,bytes,options){
  await store.authorize(session);
  if(!options||typeof options!=='object'||typeof options.worksheet!=='string')fail(400,'Select a worksheet');
  let workbook;try{workbook=await decode(bytes,{worksheet:options.worksheet})}catch{fail(400,'Invalid or unsupported workbook')}
  const {mapping,teacherMap,statusMap,dateFormat}=options;
  // Reconstruct an allowlisted request; no spread of untrusted client input.
  return {rows:workbook.rows,fileDigest:workbook.fileDigest,worksheetIndex:workbook.worksheetIndex,mapping,teacherMap,statusMap,dateFormat};
 }
 return {
  async sheets(session,bytes){await store.authorize(session);try{return await decode(bytes)}catch{fail(400,'Invalid or unsupported workbook')}},
  async preview(session,bytes,options){return store.preview(session,await parsed(session,bytes,options))},
  async commit(session,bytes,options){
   const input=await parsed(session,bytes,options);
   return store.commit(session,input,{requirePreview:true,reviewToken:options.reviewToken,acknowledgeConflicts:options.acknowledgeConflicts===true});
  },
  summary(session,from,to){return store.summary(session,from,to)},
  list(session,from,to){return store.list(session,from,to)}
 }
}
module.exports={openWorkbookService};
