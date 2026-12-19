'use strict';
// An identical, identified lesson can cover combined classes. A partial
// overlap or an overlapping different subject would require two assignments.
function findConflict(proposed,revisions){
 for(const revision of revisions)for(const existing of revision.periods)for(const next of proposed){
  if(!next.teacher||next.teacher!==existing.teacher||next.start>=existing.end||existing.start>=next.end)continue;
  const subject=typeof next.subject==='string'?next.subject.trim():'';
  if(subject&&typeof existing.subject==='string'&&subject===existing.subject.trim()&&
    next.period===existing.period&&next.start===existing.start&&next.end===existing.end)continue;
  return {grade:revision.grade,section:revision.section,effective:revision.effective,period:next.period};
 }
 return null;
}
module.exports={findConflict};
