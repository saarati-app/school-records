'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../v5-original/boot492.js'),'utf8');
test('hosted raw boot preloads all remote scripts concurrently but waits for storage and executes in dependency order',async()=>{
 const steps=[],originals=[{dataset:{src:'one.js'}},{dataset:{},textContent:'// inline original'},{dataset:{src:'two.js'}}];
 let resolveStorage;
 const opened=new Promise(r=>resolveStorage=r);
 const document={createElement(tag){return {tag,style:{},remove(){steps.push('cover:removed')}}},body:{append(){steps.push('cover:visible')}},head:{append(el){if(el.tag==='link'){assert.equal(el.rel,'preload');assert.equal(el.as,'script');steps.push('fetch:'+el.href)}else if(el.src){steps.push('execute:'+el.src);if(typeof el.onload==='function')queueMicrotask(el.onload)}else steps.push('execute:inline')}},querySelectorAll(selector){return selector.endsWith('[data-src]')?originals.filter(o=>o.dataset.src):originals}};
 const window={schoolStorage492:{state:{revision:1},start(){steps.push('storage:started');return opened},async foundationScope(){return 'test'}},SchoolFoundation:{context(){return {}},repository(){return {}}},HaniRawCentralSync:{start(){steps.push('sync:start')}},addEventListener(){},removeEventListener(){}};
 const work=vm.runInNewContext(source,{window,document,location:{pathname:'/api/signing/v5-original/index.html'}});
 assert.deepEqual(steps,['cover:visible','fetch:one.js','fetch:two.js','fetch:raw-central-sync-model.js','fetch:raw-central-sync.js','storage:started']);
 resolveStorage();await work;
 assert.deepEqual(steps.slice(6),['execute:one.js','execute:inline','execute:two.js','execute:raw-central-sync-model.js','execute:raw-central-sync.js','sync:start','cover:removed','execute:template-preview.js']);
});
