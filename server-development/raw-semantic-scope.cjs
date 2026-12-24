'use strict';
// Locate an immutable native reference in the original semantic storage bucket.
// The active root is only a view of one semester, not the entire archive.
const {nativeRef}=require('./document-numbers.cjs');
const fail=message=>{throw Object.assign(Error(message),{status:409});};
function rawScopeMatches(payload,creator,recordId,kinds=['meetings','letters','duties'],transactionNumber){
 if(!payload||typeof payload!=='object'||typeof creator!=='string'||!creator||typeof recordId!=='string')return null;
 const current=Number(payload.sem12)===2?2:1;
 // Also inspect any redundant active-semester bucket. A duplicate exact ID
 // is ambiguous even if bytes are identical; never silently prefer one copy.
 const scopes=[{root:payload,semester:current},...[1,2].flatMap(semester=>{const root=payload.semStore12?.[semester];return root&&typeof root==='object'&&!Array.isArray(root)?[{root,semester}]:[]})];
 const matches=[];
 for(const {root,semester} of scopes)for(const kind of kinds){
  if(!['meetings','letters','duties'].includes(kind)||!Array.isArray(root[kind]))continue;
  for(const row of root[kind])if(row?.id!=null&&nativeRef({id:creator},kind,String(row.id))===recordId)matches.push({root,row,kind,semester,academicYear:payload.year});
 }
 if(matches.length>1)fail('Native record identity duplicated across semesters');
 const match=matches[0];if(!match)return null;
 const expected=transactionNumber==null||transactionNumber===''?null:String(transactionNumber);
 const raw=match.row.transactionNumber==null||match.row.transactionNumber===''?null:String(match.row.transactionNumber);
 if(expected&&raw&&raw!==expected)fail('Native transaction number conflict');
 return match;
}
module.exports={rawScopeMatches};
