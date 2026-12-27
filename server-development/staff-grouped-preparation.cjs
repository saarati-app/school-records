'use strict';
// One existing shared preparation lane, manager-only current non-export staff
// aggregates. Selection contains exact source fence, never HTTP credentials.
function selection(kind,date,teacher,fence){return {family:'staff-grouped',route:'staff-ledger/archive.pdf',kind,...(kind==='day'?{date}:{teacher}),fence};}
function schedule(staff,store,auth,principal,scope,q,fence){
 if(principal?.role!=='manager'||!auth?.hasActiveSession||!scope||!fence)return false;
 const kind=q.get('kind'),date=q.get('date'),teacher=q.get('teacher'),spec=selection(kind,date,teacher,fence),queue=require('./private-pdf-preparation.cjs'),selected={...scope};
 const query=new URLSearchParams({kind,expectedAccount:principal.id,sessionRole:'manager',...(kind==='day'?{date}:{teacher})});
 const live=async()=>{const ok=await auth.hasActiveSession(principal.id,principal.school,'manager');if(!ok)queue.cancelAccount(principal.id);return ok;};
 return queue.scheduleDerived(principal,selected,spec,async signal=>require('./private-pdf-cache.cjs').runWaitingPreparation(principal,selected,async()=>{
  if(signal.aborted||!await live())return false;
  const bytes=await require('./staff-grouped-archive.cjs').grouped(staff,store,principal,query,selected,{preparation:true,expectedFence:fence,signal,preparationStillAllowed:live});
  if(signal.aborted||!await live()||await staff.waitingFence(principal,selected)!==fence)return false;
  await require('./private-pdf-raster.cjs').primePreparedFirstPage(principal,bytes,1440);return !signal.aborted;
 }));
}
module.exports={selection,schedule};