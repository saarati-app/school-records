'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
process.chdir(__dirname);
const worker=require('../../extension/worker.js');
const controller=require('../shortcut-controller.cjs');
const read=p=>fs.readFileSync(p,'utf8');
const origin=process.env.REVIEW_ORIGIN||'https://localhost:8443';
if(new URL(origin).origin!==origin||!origin.startsWith('https://')||origin.includes('moe.gov.sa'))throw Error('Isolated review origin only');
const official='https://hather-ui.moe.gov.sa';
const intake='/clean-v5/hodoor-intake.html';
const fixtures=['attendance','permissions'].map(k=>fs.readFileSync('../fixture/Downloads/'+k+'.xlsx'));
const fixtureHashes=fixtures.map(b=>crypto.createHash('sha256').update(b).digest('hex'));
const src=read('../shortcut-controller.cjs');
const segment=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const js=['(()=>{"use strict";',read('../decoder.js'),
 require('../../extension/period.js').toString(),'const choosePeriod=reportPeriod;',
 ...['approvedPeriod','reportAction','queueAction','codedPreflight','receiveCoded'].map(k=>worker[k].toString()),
 segment('function realDay','function build'),segment('const reports=','async function collect'),
 controller.period.toString(),controller.collect.toString(),
 'const config='+JSON.stringify({fixtureRange:process.env.TEST_DAY?{from:process.env.TEST_DAY,to:process.env.TEST_DAY}:{from:'2026-12-28',to:'2026-12-31'},origin,official,intake,routes:controller.ROUTES,fixtureHashes,fixtures:fixtures.map(b=>b.toString('base64'))})+';',
 'const ROUTES=config.routes;',read('orion.js'), '})();'].join('\n');
const manifest={manifest_version:3,name:'تحديث حضوري · اختبار الآيباد',version:'0.3.0',description:'فحص التقريرين الوهميين فقط على Orion. لا تستخدم بيانات المدرسة.',permissions:['storage'],content_scripts:[{matches:[official+'/*',origin.split(':').slice(0,2).join(':')+intake],js:['review.js'],run_at:'document_idle',all_frames:false}]};
fs.mkdirSync('out',{recursive:true});
fs.writeFileSync('out/manifest.json',JSON.stringify(manifest,null,2));
fs.writeFileSync('out/review.js',js);
execFileSync(process.execPath,['--check','out/review.js']);
execFileSync('zip',['-X','-j','Hodoor-Orion-TEST-0.3.0.zip','out/manifest.json','out/review.js']);
