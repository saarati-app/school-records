'use strict';
// Explicit reviewed adapter registry, enabled only by the verified release
// switch together with every corresponding manager write guard.
function open(pool,{studentStore,staffLedger}={}){
 if(!studentStore||!staffLedger)throw Error('School authority requires shared verified stores.');
 return [
  require('./delegated-paper-attendance.cjs'),
  ...require('./clean-document-authority-http.cjs').adapters,
  require('./weekly-editorial-authority.cjs'),
  require('./student-attendance-authority.cjs').open(studentStore),
  require('./staff-absence-delegated.cjs').adapter(pool,staffLedger)
 ];
}
module.exports={open};