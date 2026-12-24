'use strict';
// Only disposable raw-sync browser fixtures. These reviewed synthetic ranges
// cover deterministic fixture dates; never seed a real school's calendar.
const {readFileSync}=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
async function reviewedRawTerms(pool,owner){
 assert.ok(['raw-sync-owner','roster-conflict-owner','picker-m'].includes(owner.id),'synthetic raw fixture actor required');
 await pool.query(readFileSync(path.join(__dirname,'../server-development/academic-terms.sql'),'utf8'));
 const terms=require('../server-development/academic-terms.cjs').open(pool);
 for(const [semester,from,to] of [[1,'2026-08-23','2027-01-07'],[2,'2027-01-17','2027-06-24']]){
  const saved=await terms.save(owner,{expectedAccount:owner.id,academicYear:'1448',semester,from,to,reviewed:true,expectedRevision:0});assert.equal(saved.revision,1);assert.equal(saved.semester,semester);
 }
 return terms;
}
const rawTermHeaders=semester=>({'X-Hani-Academic-Year':'1448','X-Hani-Semester':String(semester)});
module.exports={reviewedRawTerms,rawTermHeaders};
