'use strict';
const {spawn} = require('node:child_process');
const {promises:fs} = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const TEMPLATE = path.join(__dirname,'school-exam-template.docx');
const TEMPLATE_SHA = 'e7346f13147293b61167ea59c612c1a287dcfe2cbcd4754cb9de73fa554d7b3e';
const RENDERER = path.join(__dirname,'render-pair.py');
const allowedModes = new Set(['monthly1','monthly2','final-first','final-alternate','final-second','diagnostic','remedial-pre','remedial-post','nafis','skill','worksheet']);
const allowedTypes = new Set(['true-false','multiple-choice','fill-blank','matching','short-answer','performance']);
let running=0;
function deadlineChild(exe,args,cwd,timeout=45000){
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,args,{cwd,stdio:['ignore','pipe','pipe'],shell:false,detached:process.platform!=='win32',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
    let stdout='', stderr='', expired=false;
    function killGroup(){try { process.kill(process.platform==='win32'?child.pid:-child.pid,'SIGKILL'); } catch {try{child.kill('SIGKILL')}catch{}}}
    const timer=setTimeout(()=>{expired=true;killGroup()},timeout);
    child.stdout.on('data',b=>{stdout=(stdout+b).slice(-4000)});
    child.stderr.on('data',b=>{stderr=(stderr+b).slice(-4000)});
    child.on('error',e=>{clearTimeout(timer);reject(new Error('Exam renderer could not start: '+e.message))});
    child.on('close',code=>{clearTimeout(timer);if(code!==0||expired)reject(new Error(expired?'Exam rendering deadline exceeded':'Exam rendering refused: '+stderr.trim().split('\n').at(-1)));else resolve(stdout)});
  });
}
function validateModel(model){
  if(!model||typeof model!=='object'||Array.isArray(model))throw new Error('Invalid render model');
  if(!allowedModes.has(model.mode))throw new Error('Unsupported assessment mode');
  if(!Array.isArray(model.groups)||!model.groups.length||model.groups.length>30)throw new Error('Invalid group count');
  let items=0;
  for(const group of model.groups){
    if(!group||typeof group.title!=='string'||!group.title.trim()||group.title.length>240||!Array.isArray(group.items)||!group.items.length)throw new Error('Invalid group');
    items+=group.items.length;
    for(const item of group.items){
      if(!item||!allowedTypes.has(item.type)||typeof item.prompt!=='string'||!item.prompt.trim()||item.prompt.length>900||typeof item.answer!=='string'||!item.answer.trim()||item.answer.length>900)throw new Error('Invalid assessment item');
    }
  }
  if(items>150)throw new Error('Too many assessment items');
}
/** Return one pair from a validated, already authorized immutable model.
 * This function does not authorize the caller; service must perform role checks
 * before invoking and before returning either artefact. Never log model or key.
 */
async function renderPair(model){
  validateModel(model);
  const serialized=JSON.stringify(model);
  if(Buffer.byteLength(serialized)>256*1024)throw new Error('Render model too large');
  if(running>=2)throw new Error('Exam renderer busy; retry');
  running++;
  let tmp;
  try {
    const bytes=await fs.readFile(TEMPLATE);
    if(crypto.createHash('sha256').update(bytes).digest('hex')!==TEMPLATE_SHA)throw new Error('Approved template hash mismatch');
    tmp=await fs.mkdtemp(path.join(os.tmpdir(),'hani-assessment-pair-'));
    await fs.chmod(tmp,0o700);
    await fs.writeFile(path.join(tmp,'model.json'),serialized,{mode:0o600});
    const py=process.env.HANI_ASSESSMENT_PYTHON||'python3';
    const office=process.env.HANI_ASSESSMENT_SOFFICE||'soffice';
    await deadlineChild(py,[RENDERER,'--template',TEMPLATE,'--work',tmp,'--soffice',office],tmp);
    const result={};
    for(const [key,name,magic] of [
      ['studentPdf','student.pdf','%PDF-'],['keyPdf','key.pdf','%PDF-'],
      ['studentDocx','student.docx','PK'],['keyDocx','key.docx','PK']]){
      const data=await fs.readFile(path.join(tmp,name));
      if(data.length<1000||data.length>25*1024*1024||!data.subarray(0,magic.length).equals(Buffer.from(magic)))throw new Error('Invalid rendered artefact');
      result[key]=data;
    }
    return result;
  } finally {
    running--;
    if(tmp)await fs.rm(tmp,{recursive:true,force:true});
  }
}
module.exports={renderPair,TEMPLATE_SHA,validateModel};
