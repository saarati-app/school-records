'use strict';
const fs=require('node:fs'),path=require('node:path');
const roles={manager:'الإدارة المدرسية',teacher:'بوابة المعلم',parent:'بوابة ولي الأمر',supervisor:'بوابة المشرف'};
const FILES=['index.html','app.js','record-cover.js','dates.js','popup.js','app.css','worker.js','landing.html','absence.js','absence.css','documents.js','documents.css','school.js','school-calendar.js','timetable-view.js','school.css','tasks.js','tasks.css','extras.js','portfolio-art.mjs','portfolio-annual.js','extras.css','qr.js','offline.js','authority-ui.js','authority-ui.css','authority-review-ui.js','authority-review-ui.css'];
function assets(root,env=process.env){
 const result=Object.create(null),prefix='/clean-v5/',sha=env.HANI_PILOT_RELEASE_SHA,number=env.HANI_PILOT_RELEASE_NUMBER,at=env.HANI_PILOT_DEPLOYED_AT;
 const valid=/^[a-f0-9]{40}$/.test(sha||'')&&/^[1-9][0-9]{0,5}$/.test(String(number||''))&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(at||'')&&Number.isFinite(Date.parse(at));const release=valid?sha:null,generation=/^[a-f0-9]{40}$/.test(env.HANI_CLEAN_GENERATION||'')?env.HANI_CLEAN_GENERATION:release;
 const base=path.join(root,'clean-v5');
 if(!fs.existsSync(base))return result;
 for(const name of FILES){const file=path.join(base,name);if(!fs.existsSync(file)){if(['index.html','app.js','record-cover.js','dates.js','app.css','worker.js'].includes(name))throw Error('Missing clean shell asset: '+name);continue;}if(fs.realpathSync(file)!==path.join(fs.realpathSync(root),'clean-v5',name))throw Error('Unexpected clean shell asset path: '+name);let body=fs.readFileSync(file);
  if(name==='index.html'&&release){const html=body.toString('utf8').replace('<html lang="ar" dir="rtl">','<html lang="ar" dir="rtl" data-release="'+release+'" data-release-number="'+number+'" data-generation="'+generation+'">').replace('/clean-v5/app.css','/clean-v5/app.css?release='+release).replace('/clean-v5/app.js','/clean-v5/app.js?release='+release);body=Buffer.from(html);}
  if(release&&name.endsWith('.js')&&name!=='dates.js')body=Buffer.from(body.toString('utf8').replaceAll("from './dates.js'","from './dates.js?release="+release+"'").replaceAll("from './popup.js'","from './popup.js?release="+release+"'").replaceAll("from './timetable-view.js'","from './timetable-view.js?release="+release+"'").replaceAll("from './authority-ui.js'","from './authority-ui.js?release="+release+"'").replaceAll("from './authority-review-ui.js'","from './authority-review-ui.js?release="+release+"'").replaceAll("from './record-cover.js'","from './record-cover.js?release="+release+"'").replaceAll("from './portfolio-annual.js'","from './portfolio-annual.js?release="+release+"'").replaceAll("from './portfolio-art.mjs'","from './portfolio-art.mjs?release="+release+"'"));
  const type=name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8';
  result[prefix+name]={type,body,cleanShell:true,cleanRelease:release,cleanStatic:name!=='landing.html'&&name!=='worker.js'};
 }
 for(const [role,label] of Object.entries(roles)){const start_url=prefix+'index.html?role='+role;result[prefix+'manifest-'+role+'.webmanifest']={type:'application/manifest+json',cleanShell:true,body:Buffer.from(JSON.stringify({id:start_url,start_url,scope:prefix,name:'منظومتي المدرسية — '+label,short_name:label,lang:'ar',dir:'rtl',display:'standalone',background_color:'#f4f7f4',theme_color:'#155447',icons:[{src:'/hani-push-icon-192.png',sizes:'192x192',type:'image/png'},{src:'/hani-push-icon.png',sizes:'512x512',type:'image/png'}]}))};}
 if(release)result[prefix+'release.json']={cleanShell:true,type:'application/json; charset=utf-8',body:Buffer.from(JSON.stringify({sha,number,deployedAt:at,generation}))};
 return result;
}
module.exports={assets};
