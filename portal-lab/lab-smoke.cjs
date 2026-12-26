'use strict';
const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
(async()=>{
 const url='http://127.0.0.1:10000',code=process.env.LAB_ACCESS_CODE;for(let i=0;i<90;i++){try{if((await fetch(url+'/healthz')).ok)break}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.equal((await fetch(url+'/lab/t1/api/signing/me')).status,401);
 for(const engine of [chromium,webkit]){const b=await engine.launch({headless:true});try{const page=await b.newPage({viewport:{width:1180,height:820}});page.on('pageerror',e=>console.log('LAB_PAGE_ERROR',e.message));await page.goto(url+'/#code='+encodeURIComponent(code));await page.getByRole('heading',{name:'مختبر البوابات'}).waitFor();await page.getByRole('button',{name:'جميع البوابات'}).click();
 const identities={};for(const slot of ['manager','t1','t2','t3','t4','parent','supervisor']){let frame=page.locator(`[data-slot="${slot}"] iframe`);await frame.scrollIntoViewIfNeeded();const f=await frame.contentFrame();await f.locator('[data-view=home]').waitFor({timeout:50000});const res=await page.evaluate(async slot=>{const r=await fetch('/lab/'+slot+'/api/signing/me');return [r.status,await r.json()]},slot);assert.equal(res[0],200);identities[slot]=res[1];}
 console.log('LAB_ACTUAL_IDENTITIES',Object.values(identities).map(a=>[a.role,a.id]));assert.equal(new Set(Object.values(identities).map(a=>a.id)).size,7);assert.equal(identities.t1.role,'teacher');assert.equal(identities.t2.role,'teacher');assert.equal(identities.parent.role,'parent');assert.equal(identities.supervisor.role,'supervisor');assert.equal(identities.manager.role,'manager');
 // A forged header in another teacher pane cannot inherit the session of a different account.
 const cross=await page.evaluate(async a=>(await fetch('/lab/t2/api/signing/me',{headers:{'X-Hani-Expected-Account':a}})).status,identities.t1.id);assert.equal(cross,403);assert.equal(await page.evaluate(async()=> (await fetch('/api/signing/me')).status),404);
 const teacher=page.locator('[data-slot=t1] iframe').contentFrame();await teacher.locator('#bell').click();await teacher.locator('[data-view=notifications]').waitFor();const manager=page.locator('[data-slot=manager] iframe').contentFrame();await manager.locator('[data-view=home]').waitFor();
 await page.screenshot({path:'/tmp/lab-'+engine.name()+'.png',fullPage:false});console.log('LAB_SEVEN_PANES_AND_ROLE_SESSION_ISOLATION_PASS',engine.name());
 }finally{await b.close()}}
})().catch(e=>{console.error(e);process.exit(1)});
