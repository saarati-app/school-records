'use strict';
const fs=require('node:fs'),path=require('node:path');
const roles={manager:'الإدارة المدرسية',teacher:'بوابة المعلم',parent:'بوابة ولي الأمر',supervisor:'بوابة المشرف'};
const FONT_FILES=['fonts/NotoNaskhArabic-Regular.ttf','fonts/NotoNaskhArabic-Bold.ttf','fonts/OFL.txt'];
const FILES=['typography.css','typography-ready.js',...FONT_FILES,'index.html','app.js','record-cover.js','dates.js','popup.js','app.css','worker.js','landing.html','absence.js','absence.css','documents.js','documents.css','school.js','school-calendar.js','timetable-view.js','school.css','tasks.js','tasks.css','extras.js','certificates.js','certificates.css','certificates-design.mjs','exam-control.js','results-analysis.js','teacher-assessment.js','book-ocr.mjs','teacher-assessment.css','curriculum-library.js','curriculum-library.css','exam-question-files.js','exam-control.css','portfolio-art.mjs','portfolio-annual.js','document-scan.js','extras.css','qr.js','offline.js','authority-ui.js','authority-ui.css','authority-review-ui.js','authority-review-ui.css'];
for(const name of [...Array.from({length:12},(_,i)=>'clock-'+(i+1)),'dayNight-lit','dayNight-dark','orange','apple','book','pencil','door','eye','camel','fish','duck','sun','plant-root','plant-stem','plant-leaf','plant-seed','face-eyes','face-nose','face-mouth','weather-sun','weather-rain','weather-wind','weather-snow','weather-cloud'])FILES.push('assessment-picture-'+name+'.jpg');
function assets(root,env=process.env){
 const result=Object.create(null),prefix='/clean-v5/',sha=env.HANI_PILOT_RELEASE_SHA,number=env.HANI_PILOT_RELEASE_NUMBER,at=env.HANI_PILOT_DEPLOYED_AT;
 const valid=/^[a-f0-9]{40}$/.test(sha||'')&&/^[1-9][0-9]{0,5}$/.test(String(number||''))&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(at||'')&&Number.isFinite(Date.parse(at));const release=valid?sha:null,generation=/^[a-f0-9]{40}$/.test(env.HANI_CLEAN_GENERATION||'')?env.HANI_CLEAN_GENERATION:release;
 const base=path.join(root,'clean-v5');
 if(!fs.existsSync(base))return result;
 for(const name of FILES){const file=path.join(base,name);if(!fs.existsSync(file)){if(['index.html','app.js','record-cover.js','dates.js','app.css','worker.js','typography.css','typography-ready.js',...FONT_FILES].includes(name))throw Error('Missing clean shell asset: '+name);continue;}if(fs.realpathSync(file)!==path.join(fs.realpathSync(root),'clean-v5',name))throw Error('Unexpected clean shell asset path: '+name);let body=fs.readFileSync(file);
  if(name==='index.html'&&release){const html=body.toString('utf8').replace('<html lang="ar" dir="rtl">','<html lang="ar" dir="rtl" data-release="'+release+'" data-release-number="'+number+'" data-generation="'+generation+'">').replace('/clean-v5/app.css','/clean-v5/app.css?release='+release).replace('/clean-v5/app.js','/clean-v5/app.js?release='+release).replace('./typography-ready.js','./typography-ready.js?release='+release);body=Buffer.from(html);}
  if(name==='app.css'&&release)body=Buffer.from(body.toString('utf8').replace('./typography.css','./typography.css?release='+release));
  if(name==='landing.html'&&release)body=Buffer.from(body.toString('utf8').replace('/clean-v5/typography.css','/clean-v5/typography.css?release='+release).replace('./typography-ready.js','./typography-ready.js?release='+release));
  const codedUI=env.HANI_HODOOR_CODED_UI==='ENABLE_VERIFIED_CODED_UI_V1'&&env.HANI_HODOOR_CODED_MODE==='APPROVED_CODED_V1';
  if(codedUI||env.HANI_STAFF_RECONCILIATION_SYNTHETIC==='ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW'){
   const moduleRoot=path.join(root,'drafts','staff-reconciliation','hodoor','portal');
   if(name==='index.html')body=Buffer.from(body.toString().replace('<html ','<html data-hodoor-preview="1" '+(codedUI?'data-hodoor-mode="approved-coded" ':'')));
   if(name==='app.css')body=Buffer.concat([body,Buffer.from('\n'),fs.readFileSync(path.join(moduleRoot,'hodoor-report.css'))]);
   if(name==='tasks.js')result[prefix+'hodoor-report.js']={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(moduleRoot,'hodoor-report.js')),cleanShell:true,cleanRelease:release,cleanStatic:true};
  }
  if(release&&name.endsWith('.js')&&name!=='dates.js')body=Buffer.from(body.toString('utf8').replaceAll("from './book-ocr.mjs'","from './book-ocr.mjs?release="+release+"'").replaceAll("from './results-analysis.js'","from './results-analysis.js?release="+release+"'").replaceAll("from './exam-control.js'","from './exam-control.js?release="+release+"'").replaceAll("from './exam-question-files.js'","from './exam-question-files.js?release="+release+"'").replaceAll("from './dates.js'","from './dates.js?release="+release+"'").replaceAll("from './popup.js'","from './popup.js?release="+release+"'").replaceAll("from './qr.js'","from './qr.js?release="+release+"'").replaceAll("from './timetable-view.js'","from './timetable-view.js?release="+release+"'").replaceAll("from './authority-ui.js'","from './authority-ui.js?release="+release+"'").replaceAll("from './authority-review-ui.js'","from './authority-review-ui.js?release="+release+"'").replaceAll("from './record-cover.js'","from './record-cover.js?release="+release+"'").replaceAll("from './document-scan.js'","from './document-scan.js?release="+release+"'").replaceAll("from './portfolio-annual.js'","from './portfolio-annual.js?release="+release+"'").replaceAll("from './portfolio-art.mjs'","from './portfolio-art.mjs?release="+release+"'").replaceAll("from './certificates-design.mjs'","from './certificates-design.mjs?release="+release+"'"));
  const type=name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':name.endsWith('.jpg')?'image/jpeg':name.endsWith('.ttf')?'font/ttf':name.endsWith('.txt')?'text/plain; charset=utf-8':'text/javascript; charset=utf-8';
  result[prefix+name]={type,body,cleanShell:true,cleanRelease:release,cleanStatic:name!=='landing.html'&&name!=='worker.js'};
 }
 // The coded intake is a clean V5 static asset. Never reopen the retired
 // /staff-reconciliation.html path or relax the clean generation checks.
 if(env.HANI_HODOOR_CODED_UI==='ENABLE_VERIFIED_CODED_UI_V1'&&env.HANI_HODOOR_CODED_MODE==='APPROVED_CODED_V1'){
  if(!generation||!release)throw Error('Coded intake requires an exact clean release');
  const intake=path.join(root,'drafts','staff-reconciliation');
  const html=fs.readFileSync(path.join(intake,'staff-reconciliation.html'),'utf8')
   .replace('<html ','<html data-release="'+release+'" data-generation="'+generation+'" ')
   .replace('src="/staff-reconciliation.js"','src="/clean-v5/hodoor-intake.js?release='+release+'"')
   .replace('<body>','<body data-hani-font="pending">')
   .replace('<style>','<link rel="preload" href="/clean-v5/fonts/NotoNaskhArabic-Regular.ttf" as="font" type="font/ttf" crossorigin><link rel="preload" href="/clean-v5/fonts/NotoNaskhArabic-Bold.ttf" as="font" type="font/ttf" crossorigin><link rel="stylesheet" href="/clean-v5/typography.css?release='+release+'"><style>')
   .replace('</head>','<script defer src="/clean-v5/typography-ready.js?release='+release+'"></script></head>');
  if(!html.includes('data-generation="'+generation+'"')||!html.includes('/clean-v5/hodoor-intake.js?release='+release))throw Error('Coded intake source changed');
  result[prefix+'hodoor-intake.html']={type:'text/html; charset=utf-8',body:Buffer.from(html),cleanShell:true,cleanRelease:release,cleanStatic:true};
  result[prefix+'hodoor-intake.js']={type:'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(intake,'staff-reconciliation.js')),cleanShell:true,cleanRelease:release,cleanStatic:true};
 }
 if(fs.existsSync(path.join(base,'certificates.js')))result[prefix+'certificate-logo.png']={type:'image/png',body:fs.readFileSync(path.join(root,'moe-logo4955.png')),cleanShell:true,cleanRelease:release,cleanStatic:true};
 for(const [role,label] of Object.entries(roles)){const start_url=prefix+'index.html?role='+role;result[prefix+'manifest-'+role+'.webmanifest']={type:'application/manifest+json',cleanShell:true,body:Buffer.from(JSON.stringify({id:start_url,start_url,scope:prefix,name:'منظومتي المدرسية — '+label,short_name:label,lang:'ar',dir:'rtl',display:'standalone',background_color:'#f4f7f4',theme_color:'#155447',icons:[{src:'/hani-push-icon-192.png',sizes:'192x192',type:'image/png'},{src:'/hani-push-icon.png',sizes:'512x512',type:'image/png'}]}))};}
 if(release)result[prefix+'release.json']={cleanShell:true,type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify({sha,number,deployedAt:at,generation}))};
 return result;
}
function fontAssets(root){const a=assets(root,{});return Object.fromEntries(['typography.css',...FONT_FILES].map(n=>['/clean-v5/'+n,a['/clean-v5/'+n]]).filter(([,asset])=>asset));}
function staticReleaseMatches(asset,pathname,params){const requested=params.getAll('release'),bound=asset.cleanRelease;return !asset.cleanStatic||pathname==='/clean-v5/index.html'||!requested.length||(requested.length===1&&!!bound&&requested[0]===bound);}
module.exports={assets,fontAssets,staticReleaseMatches};
