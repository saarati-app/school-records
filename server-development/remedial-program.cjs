'use strict';
// Evidence-grounded two-week workflow. Only stable IDs from approved question bank;
// no assumed mastery threshold, fabricated scores, attendance or completed sessions.
const M=require('./teacher-assessment-model.cjs');
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const tidy=(x,n=500)=>typeof x==='string'&&x.trim()&&x.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(x)?x.trim():null;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const titles={'true-false':'صح أو خطأ','multiple-choice':'اختيار من متعدد','fill-blank':'أكمل الفراغ','matching':'مطابقة','short-answer':'إجابة قصيرة'};
function makeProgram({source,result,response,form,measurementDate,scope,program}){
 const ids=program?.skillIds;
 if(!Array.isArray(ids)||!ids.length||ids.length>8||new Set(ids).size!==ids.length||!ids.every(x=>typeof x==='string')||result?.qualitative||result?.status!=='assessed')fail(400,'اختر نواتج تحريريّة من رصد فعلي مفصّل.');
 const skills=source.lessons.flatMap(l=>l.skills.map(s=>({...s,lessonId:l.id})));
 const observed=id=>{const x=response?.items?.find(y=>y.id===id);return tidy(x?.evidence,1000)||tidy(x?.response,1000);};const witness=x=>tidy(x.evidence,1000)||observed(x.id);const gaps=ids.map(id=>{const s=skills.find(x=>x.id===id),r=result.perSkill.find(x=>x.skillId===id);if(!s||!r?.complete||Number(r.earned)>=Number(r.possible)||!r.items?.length||!r.items.every(x=>x.status==='assessed'&&witness(x)))fail(409,'العلاج يتطلب نقص درجات موثقًا في بنود فعلية مكتملة؛ لا درجة كلية فقط.');return {skillId:id,text:s.text,criterion:s.criterion,earned:r.earned,possible:r.possible,items:r.items.filter(x=>Number(x.earned)<Number(x.possible)).map(x=>({id:x.id,earned:x.earned,possible:x.possible,evidence:witness(x)}))};});
 const durationWeeks=program.durationWeeks===undefined?2:program.durationWeeks;if(!Number.isInteger(durationWeeks)||durationWeeks<1||durationWeeks>4)fail(400,'اختر مدة من أسبوع إلى أربعة أسابيع.');const sessions=program.sessions;if(!Array.isArray(sessions)||sessions.length<2||sessions.length>8)fail(400,'اختر من جلستين إلى ثماني جلسات.');
 const planned=sessions.map((x,i)=>{if(!day(x.date)||x.date<measurementDate||!tidy(x.activity)||!tidy(x.objective)||!tidy(x.target)||i&&x.date<=sessions[i-1].date)fail(400,'راجع تواريخ الجلسات بالترتيب وهدف كل جلسة ونشاطها ومعيارها.');const n=new Date(x.date+'T00:00:00Z').getUTCDay();if(n===5||n===6)fail(400,'اختر يوم عمل لكل جلسة.');require('./academic-terms.cjs').checkDates(scope,x.date,x.date);return {id:'S'+(i+1),date:x.date,activity:tidy(x.activity),objective:tidy(x.objective),target:tidy(x.target)};});
 if(Date.parse(planned.at(-1).date)-Date.parse(planned[0].date)>(durationWeeks*7-1)*86400000)fail(400,'تواريخ الجلسات خارج المدة المختارة.');
 const pp=source.policy.modes['remedial-pre'],po=source.policy.modes['remedial-post'];if(!pp||!po)fail(409,'يجب إتاحة القياس العلاجي القبلي والبعدي في المصدر المراجع.');
 const total=program.total??String(Math.max(2,ids.length*2)),minutes=program.minutes??Math.min(pp.minutes||15,po.minutes||15);
 const request={semester:scope.semester,skillIds:ids,lessonIds:[...new Set(ids.map(id=>skills.find(x=>x.id===id).lessonId))],partialCoverageReviewed:true,excludedSkillReason:'خطة علاجية للنواتج ذات الشواهد الفعلية المحددة',variants:1,total:String(total),minutes:Number(minutes)};
 const pre=M.generate(source,{...request,mode:'remedial-pre'}),post=M.generate(source,{...request,mode:'remedial-post'});
 if(pre.blueprint.comparisonKey!==post.blueprint.comparisonKey||pre.blueprint.coverage.some(x=>ids.includes(x.skillId)&&x.items===0)||post.blueprint.coverage.some(x=>ids.includes(x.skillId)&&x.items===0))fail(409,'البنك لا يوفر قياسين متكافئين يغطيان جميع النواتج المختارة.');
 const used=new Set([...form.groups.flatMap(g=>g.items),...pre.variants[0].groups.flatMap(g=>g.items),...post.variants[0].groups.flatMap(g=>g.items)].map(x=>x.id));
 // Assign distinct worksheet items from reviewed bank, excluding measured and paired-test items.
 const pools=ids.map(id=>skills.find(x=>x.id===id).items.filter(x=>titles[x.type]&&!used.has(x.id)&&!x.rubric?.parts).sort((a,b)=>a.id.localeCompare(b.id)));
 for(let i=0;i<planned.length;i++){const pool=pools[i%pools.length],pick=pool.shift()||pools.find(p=>p.length)?.shift();if(!pick)fail(409,'لا تكفي أسئلة التدريب المستقلة عن القياسين لجميع أوراق العمل المختارة. أضف بنودًا مراجعة قبل حفظ الخطة.');planned[i].worksheetItemId=pick.id;}
 return {version:1,durationWeeks,skillIds:ids,gaps,sessions:planned,request,comparisonKey:pre.blueprint.comparisonKey,preItemIds:pre.variants[0].groups.flatMap(g=>g.items.map(i=>i.id)),postItemIds:post.variants[0].groups.flatMap(g=>g.items.map(i=>i.id))};
}
function worksheet(source,program,id){const session=program.sessions.find(x=>x.id===id),item=source.lessons.flatMap(l=>l.skills.flatMap(s=>s.items)).find(x=>x.id===session?.worksheetItemId);if(!item||!titles[item.type])fail(404,'ورقة التدريب غير متاحة.');return {groups:[{type:item.type,title:titles[item.type],items:[{...item,mark:'1'}]}],total:'1',minutes:Math.max(1,Math.ceil(item.estimatedMinutes||1)),session};}
module.exports={makeProgram,worksheet};
