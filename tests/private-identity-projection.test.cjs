'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),p=require('../server-development/private-identity-projection.cjs');
test('legacy snapshot projection has no private IDs or aliases even in nested retired/recovery records; stable bindings survive',()=>{
 const fake='1000000000',src={revision:3,payload:{staff:[{id:'staff-A',account:'account-A',name:'معلم اختبار',civilId:fake,roles:['معلم'],civilIdPresent:true}],rawRetiredStaff2026:[{profile:{id:'staff-old',national_id:fake,name:'قديم'}}],students:[{id:'student-A',studentNationalId:fake,grade:1}],rawSyncRecovery2026:[{rows:[{id:'r',رقم_الهوية:fake,identityCardNumber:fake}]}],semStore12:{1:{staff:[{id:'s2',civil_id_number:fake}]}}}};
 src.when=new Date('2026-12-24T00:00:00Z');const a=p.publicLegacyResult(src),b=p.cleanLegacyWrite(src);
 assert.equal(JSON.stringify(a).includes(fake),false);assert.equal(JSON.stringify(b).includes(fake),false);
 assert.equal(a.when.toISOString(),src.when.toISOString());assert.equal(a.payload.staff[0].id,'staff-A');assert.equal(a.payload.staff[0].account,'account-A');assert.equal(a.payload.students[0].id,'student-A');assert.equal(a.payload.staff[0].name,'معلم اختبار');assert.ok(JSON.stringify(src).includes(fake));
 assert.equal(p.isPrivateIdentityKey('studentId'),false);assert.equal(p.isPrivateIdentityKey('teacherId'),false);assert.ok(p.isPrivateIdentityKey('رقم الهوية الوطنية'));
});
