'use strict';
// Projection of sensitive legacy document fields. Never alter the persisted snapshot or its digest.
function publicRecord(record){
 const r=structuredClone(record);
 function sanitize(i){if(!i||typeof i!=='object')return;delete i.civilId;delete i.nationalId;delete i.identityNumber;delete i.idNumber;delete i.printProfile;delete i.source;delete i.accountability?.civilId;delete i.accountability?.nationalId;delete i.accountability?.identityNumber;delete i.accountability?.idNumber;delete i.paperAttendance?.civilId;delete i.paperAttendance?.nationalId;delete i.paperAttendance?.identityNumber;delete i.paperAttendance?.idNumber;for(const h of i.history||[])sanitize(h.snapshot);}
 sanitize(r);return r;
}
module.exports={publicRecord};
