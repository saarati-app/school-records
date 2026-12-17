'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {target,mount}=require('../hani-central-link.js');
const cfg={enabled:true,environment:'acceptance',origin:'https://acceptance.example.test'};
test('disabled by default',()=>{for(const c of [undefined,{}, {...cfg,enabled:false},{...cfg,environment:'production'}])assert.equal(target(c),null)});
test('acceptance portal and approved routes',()=>{assert.equal(target(cfg),'https://acceptance.example.test/hani-portal.html');assert.equal(target(cfg,'hani-attendance-ui.html'),'https://acceptance.example.test/hani-attendance-ui.html')});
for(const origin of ['http://acceptance.example.test','https://user:pass@example.test','https://example.test/path','https://example.test/?token=x','https://example.test/#x','https://school.github.io','not a url'])test('reject origin '+origin,()=>assert.equal(target({...cfg,origin}),null));
test('reject unapproved routes',()=>{for(const page of ['../admin','https://evil.test','api/signing/me','hani-portal.html?x=1'])assert.equal(target(cfg,page),null)});
test('mount only enabled safe link',()=>{const host={hidden:true,replaceChildren(a){this.child=a}},doc={getElementById:()=>host,createElement:()=>({})};assert.equal(mount(doc,{}),false);assert.equal(host.hidden,true);assert.equal(mount(doc,cfg),true);assert.equal(host.child.href,target(cfg));assert.equal(host.child.rel,'noopener noreferrer');assert.equal(host.hidden,false)});
