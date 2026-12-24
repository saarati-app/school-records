'use strict';
// Blank previews use the same official Arabic PDF renderers as saved records.
// No synthetic data, signatures, approval, number allocation or persisted rows.
async function renderTemplate(kind){
 const {renderHtml,formHtml}=require('./accountability-pdf.cjs');
 if(kind==='accountability'){
  const sample={id:'—',version:'—',slots:[{account:'—'},{account:'—'}],accountability:{schema:1,teacher:'—',teacherName:'—',managerName:'—',civilId:'—',jobCadre:'—',rankLevel:'—',schoolName:'—',from:'2000-01-01',to:'2000-01-01'}};
  return renderHtml(formHtml(sample,{preview:true,blankTemplate:true}));
 }
 if(kind==='waiting')return renderHtml(require('./v5-staff-waiting-report.cjs').waitingHtml({rows:[],daily:false,blankTemplate:true}));
 if(kind==='student-daily')return require('./v5-student-register-pdf.cjs').renderStudentRegister({from:'2000-01-01',to:'2000-01-01',students:[],evidence:[],blankTemplate:true});
 throw Object.assign(Error('Unknown staff preview template'),{status:400});
}
module.exports={renderTemplate};
