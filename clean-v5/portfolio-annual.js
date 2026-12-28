// Personal annual review. No official issuance or original attachment display.
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
const ar=v=>String(v).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const termLabel=t=>t===1?'الفصل الأول':t===2?'الفصل الثاني':'الفصل غير محدد';
const btn=(label,fn,cls='btn')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;};
function provenance(row){return row.provenance.map(termLabel).join(' · ')+(row.copies>1?' · '+ar(row.copies)+' نسخة متطابقة، شاهد واحد':'');}
function groups(review){return review.catalog.flatMap((section,i)=>section.slice(1).map((label,j)=>({category:i+1,subcategory:j+1,heading:section[0],label,rows:review.evidence.filter(r=>r.category===i+1&&r.subcategory===j+1)}))).filter(g=>g.rows.length);}
export function addAnnualPortfolioAction(actions,ctx){
 if(!actions||!['teacher','manager'].includes(ctx.me.role)||ctx.authority)return;
 const action=btn('',async()=>{if(actions.querySelector('[data-annual-open]'))return;action.disabled=true;action.dataset.annualOpen='true';let d;
  try{
   const review=await ctx.api('annual-portfolio');if(ctx.signal?.aborted)return;
   if(!review||review.role!==ctx.me.role||review.officialIssuance!==false||review.attachmentPreview!==false)throw Error('تعذر فتح مراجعة الملف السنوي الآمنة');
   d=el('dialog',undefined,'extra-organizer-dialog portfolio-upload');d.setAttribute('aria-label','مراجعة ملف الإنجاز السنوي');d.dataset.annualReview='true';
   const lead=el('h2','مراجعة ملف الإنجاز السنوي'),subtitle=el('p',review.ownerName+' · '+review.schoolName+' · '+ar(review.academicYear)+' هـ','muted'),notice=el('p',review.bothReviewed?'تم اعتماد نطاق الفصلين. راجع الشواهد المناسبة للأداء الوظيفي.':'الفصل الثاني لم تُعتمد حدوده بعد؛ هذه مراجعة أولية لا إصدار نهائي.','muted');
   const status=el('p',undefined,'muted');status.setAttribute('role','status');
   const privacy=el('p','المراجعة تعرض بيانات الشواهد فقط، دون المستندات الأصلية أو الهوية المدنية. الإصدار الرسمي غير متاح من هذه الشاشة.','muted');
   const terms=el('div',undefined,'row');for(const t of review.terms)terms.append(el('span',termLabel(t.semester)+': '+(t.reviewed?'نطاق معتمد':'بانتظار اعتماد النطاق')));
   const stats=el('p',ar(review.counts.unique)+' شاهدًا فريدًا، '+ar(review.counts.duplicates)+' نسخة متطابقة، '+ar(review.counts.unknown)+' شاهدًا بفصل غير محدد'+(review.counts.excluded?'، '+ar(review.counts.excluded)+' خارج النطاق المراجع.':''),'muted');
   const body=el('div',undefined,'portfolio-ledger'),selection=new Set(review.evidence.filter(r=>r.provenance.some(t=>t===1||t===2)).map(r=>r.key));
   const count=el('p',undefined,'muted');function paintCount(){count.textContent=ar(selection.size)+' شاهدًا مختارًا من '+ar(review.evidence.length);}
   let reporting=false;
   const close=btn('إغلاق',()=>d.close()),back=btn('تعديل الاختيار',()=>showSelection());back.hidden=true;
   const showSelection=()=>{body.replaceChildren();for(const group of groups(review)){
    const details=el('details',undefined,'portfolio-category');const summary=el('summary',group.heading+' — '+group.label,'portfolio-category-head');details.append(summary);for(const r of group.rows){
     const row=el('label',undefined,'row portfolio-evidence-row'),check=document.createElement('input');check.type='checkbox';check.checked=selection.has(r.key);check.setAttribute('aria-label','اختيار '+r.title);check.addEventListener('change',()=>{if(check.checked)selection.add(r.key);else selection.delete(r.key);paintCount()});
     const caption=el('span',undefined,'portfolio-evidence-title');caption.append(el('strong',r.title),el('small',provenance(r),'muted'));row.append(check,caption);details.append(row);
    }body.append(details);
   }if(!review.evidence.length)body.append(el('p','لا توجد شواهد محفوظة في النطاق السنوي المراجع.','muted'));back.hidden=true;show.hidden=false;status.textContent='';paintCount();};
   const show=btn('معاينة الاختيار',async()=>{if(reporting)return;reporting=true;show.disabled=true;status.textContent='جارٍ التحقق من الشواهد…';try{
    const latest=await ctx.api('annual-portfolio');if(ctx.signal?.aborted||!d.open)return;
    if(latest.revision!==review.revision){status.textContent='تغيرت الشواهد أو نطاق الفصل؛ أغلق المراجعة وأعد فتحها. لم يُحفظ شيء.';return;}
    if(!selection.size){status.textContent='اختر شاهدًا واحدًا على الأقل.';return;}
    body.replaceChildren(el('h3','معاينة الاختيار — ليست إصدارًا رسميًا'));
    for(const group of groups(review)){const chosen=group.rows.filter(r=>selection.has(r.key));if(!chosen.length)continue;const article=el('article',undefined,'card');article.append(el('h4',group.heading+' — '+group.label));for(const r of chosen){const item=el('p',r.title);item.append(el('small',' — '+provenance(r),'muted'));article.append(item);}body.append(article);}
    show.hidden=true;back.hidden=false;status.textContent='هذه معاينة مؤقتة للشواهد المختارة، ولم يجرِ إصدار أو حفظ ملف رسمي.';
   }catch(e){status.textContent=e.message||'تعذر التحقق من الاختيار';}finally{reporting=false;show.disabled=false;}},'btn primary');
   d.append(lead,subtitle,notice,terms,stats,privacy,count,body,status,show,back,close);
   d.addEventListener('close',()=>{d.remove();action.disabled=false;delete action.dataset.annualOpen;},{once:true});ctx.signal?.addEventListener('abort',()=>{if(d.open)d.close();else d.remove();},{once:true});
   actions.parentElement.append(d);showSelection();d.showModal();
  }catch(e){if(d?.open)d.close();else d?.remove();if(!ctx.signal?.aborted)ctx.notice(e.message||'تعذر فتح المراجعة السنوية','error');}
  finally{if(!d?.open){action.disabled=false;delete action.dataset.annualOpen;}}
 },'card portfolio-command');
 action.dataset.portfolioAction='annual-review';action.setAttribute('aria-label','إصدار ملف الإنجاز السنوي — مراجعة');
 action.append(el('span','سنوي','portfolio-command-icon'),el('strong','إصدار ملف الإنجاز السنوي'),el('small','جمع شواهد الفصلين ومراجعتها قبل الإصدار'));
 actions.append(action);
}
