// Confidential teacher PDF handover; no inline preview or general archive copy.
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
const btn=(txt,fn,cls='btn')=>{const b=el('button',txt,cls);b.type='button';b.onclick=fn;return b;};
const MAX=10*1024*1024;
async function fileData(file){if(!file||file.size>MAX||!/\.pdf$/i.test(file.name))throw Error('اختر PDF حتى عشرة ميغابايت.');return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error('تعذر قراءة الملف.'));r.onload=()=>resolve({name:file.name,type:'application/pdf',data:String(r.result).split(',')[1]});r.readAsDataURL(file);});}
export async function mountQuestionFiles(root,ctx,record){
 if(ctx.authority||!['manager','teacher'].includes(ctx.me.role)||record.cleanDocument?.fields?.examKind!=='assignment'||!record.approval||!record.cleanDocument.fields.tasks?.some(t=>t.code.startsWith('question:')))return;
 const box=el('section',undefined,'panel exam-question-files'),status=el('p','','muted');status.setAttribute('role','status');root.append(box);if(ctx.me.role==='teacher'&&ctx.teacherAssessmentEnabled)box.append(btn('إعداد النماذج من التكليف',()=>ctx.navigate('teacher-assessment',{assignmentId:record.id}),'btn primary'));
 const base='exam-question-files/'+encodeURIComponent(record.id),alive=()=>box.isConnected&&!ctx.signal?.aborted;
 let busy=false;
 const change=async(fn)=>{if(busy||!alive())return;busy=true;ctx.setBusy?.(true);try{await fn();if(alive())await paint();}catch(e){if(alive())status.textContent=e.message||'تعذر حفظ التسليم.';}finally{busy=false;ctx.setBusy?.(false);}};
 async function download(path,name,message){const data=await ctx.api(path,{response:'blob'});if(!alive())return;const url=URL.createObjectURL(data),a=el('a');a.href=url;a.download=name;box.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent=message;}
 async function paint(){
  const m=await ctx.api(base);if(!alive())return;
  if(m.record!==record.id||m.recordVersion!==record.version||!Array.isArray(m.tasks))throw Error('تغير التكليف؛ أعد فتحه.');
  box.replaceChildren(el('h3','تسليم ملفات الأسئلة ونماذج الإجابة (سري)'),el('p','يتاح الملف فقط لمعلم إعداد الأسئلة المكلف ومدير المدرسة. لا يُعرض في السجل العام أو بوابات الآخرين.','muted'),status);
  if(ctx.me.role==='teacher'&&ctx.teacherAssessmentEnabled)box.append(btn('إعداد النماذج من التكليف',()=>ctx.navigate('teacher-assessment',{assignmentId:record.id}),'btn primary'));for(const task of m.tasks){
   const row=el('article',undefined,'card');row.append(el('strong',task.text));
   row.append(btn('تنزيل قالب الأسئلة ونموذج الإجابة الفارغ',()=>change(()=>download(base+'/template?code='+encodeURIComponent(task.code),'قالب-الأسئلة-ونموذج-الإجابة.pdf','تم تجهيز القالب الفارغ.'))));
   const f=task.file,state=f?{pending:'بانتظار مراجعة المدير',accepted:'اعتمد المدير الاستلام',rejected:'أعيد للتعديل'}[f.decision]:'لم يسلم بعد';row.append(el('p',state,'muted'));
   if(f){row.append(el('small',f.name+' · نسخة '+f.revision));if(f.reviewNote)row.append(el('p','ملاحظة المدير: '+f.reviewNote));
    row.append(btn('تنزيل PDF السري',()=>change(()=>download(base+'/file?code='+encodeURIComponent(task.code)+'&revision='+f.revision,f.name,'تم تجهيز تنزيل النسخة '+f.revision+'؛ افتحها وراجعها.'))),btn('تنزيل بيان التسليم الإلكتروني',()=>change(()=>download(base+'/receipt?code='+encodeURIComponent(task.code)+'&revision='+f.revision,'بيان-تسليم-الأسئلة.pdf','تم تجهيز بيان التسليم الفعلي.'))));
   }
   if(ctx.me.role==='teacher'&&(!f||f.decision==='rejected')){
    const input=el('input');input.type='file';input.accept='.pdf,application/pdf';input.setAttribute('aria-label','ملف الأسئلة ونموذج الإجابة — '+task.text);
    const send=btn('تسليم PDF',()=>change(async()=>{const data=await fileData(input.files[0]);if(!alive())return;await ctx.api(base+'/upload',{method:'POST',body:{expectedAccount:ctx.me.id,recordVersion:record.version,code:task.code,expectedRevision:f?.revision||0,file:data}});status.textContent='تم إرسال ملف الأسئلة ونموذج الإجابة إلى المدير.';}),'btn primary');row.append(input,send);
   }
   if(ctx.me.role==='manager'&&f?.decision==='pending'){
    const review=el('textarea');review.maxLength=500;review.placeholder='الملاحظة (إلزامية عند إعادة الملف)';review.setAttribute('aria-label','ملاحظة مراجعة الملف — '+task.text);
    const checked=el('input');checked.type='checkbox';const label=el('label');label.append(checked,document.createTextNode(' راجعت نسخة PDF المحددة ونموذج الإجابة.'));row.append(review,label);
    function decide(decision){return change(async()=>{if(!checked.checked)throw Error('راجع النسخة أولًا وأكّد ذلك.');if(decision==='rejected'&&!review.value.trim())throw Error('اذكر سبب الإعادة.');await ctx.api(base+'/review',{method:'POST',body:{expectedAccount:ctx.me.id,recordVersion:record.version,code:task.code,revision:f.revision,sha256:f.sha256,decision,note:review.value.trim()}});status.textContent='تم حفظ قرار المراجعة.';});}
    row.append(btn('اعتماد الاستلام',()=>decide('accepted'),'btn primary'),btn('إعادة للمعلم',()=>decide('rejected')));
   }
   box.append(row);
  }
 }
 try{await paint();}catch(e){if(alive())box.replaceChildren(el('p',e.message||'تعذر تحميل ملفات الأسئلة.','exam-error'));}
}
