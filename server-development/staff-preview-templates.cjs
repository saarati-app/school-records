'use strict';
// Blank previews use the same official Arabic PDF renderers as saved records.
// No synthetic data, signatures, approval, number allocation or persisted rows.
async function buildTemplate(kind){
 const {renderHtml,formHtml}=require('./accountability-pdf.cjs');
 if(kind==='accountability'){
  const sample={id:'—',version:'—',slots:[{account:'—'},{account:'—'}],accountability:{schema:1,teacher:'—',teacherName:'—',managerName:'—',civilId:'—',jobCadre:'—',rankLevel:'—',schoolName:'—',from:'2000-01-01',to:'2000-01-01'}};
  return renderHtml(formHtml(sample,{preview:true,blankTemplate:true}));
 }
 if(kind==='waiting')return renderHtml(require('./v5-staff-waiting-report.cjs').waitingHtml({rows:[],daily:false,blankTemplate:true}));
 if(kind==='student-daily')return require('./v5-student-register-pdf.cjs').renderStudentRegister({from:'2000-01-01',to:'2000-01-01',students:[],evidence:[],blankTemplate:true});
 throw Object.assign(Error('Unknown staff preview template'),{status:400});
}
// These three blank templates have no school or account data. Share only their
// immutable official sample bytes, not any generated school record.
const blankTemplates=new Map();
async function renderTemplate(kind){
 if(!['accountability','waiting','student-daily'].includes(kind))throw Object.assign(Error('Unknown staff preview template'),{status:400});
 let job=blankTemplates.get(kind);
 if(!job){job=buildTemplate(kind).catch(err=>{blankTemplates.delete(kind);throw err;});blankTemplates.set(kind,job);}
 return Buffer.from(await job);
}
module.exports={renderTemplate};
