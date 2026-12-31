'use strict';
// Offline alternative for runners without a Chromium binary. Runs the page's
// own JS and HTTP requests, never replaces the receipt or delivery behavior.
const vm=require('node:vm'),fs=require('node:fs');
async function newPage(){
 class Element extends EventTarget{
  constructor(){super();this.dataset={};this.value='';this.disabled=false;this.files=[]}
  replaceChildren(){} append(){}
  async setInputFiles(x){this.files=Array.isArray(x)?[]:[new File([fs.readFileSync(x)],x)]}
  async click(){await this.onclick()}
  async getAttribute(k){return this.dataset[k.slice(5)]??null}
 }
 const nodes=new Map();
 const document={getElementById:id=>nodes.get(id),createElement:()=>new Element(),querySelector:q=>nodes.get(q.split('[')[0].slice(1))};
 const location=new URL('http://127.0.0.1:8443/staff-reconciliation.html');
 const window=new EventTarget();
 const ctx=vm.createContext({location,window,top:window,document,Event,Option:Element,URLSearchParams,btoa,setTimeout,
  fetch:(url,options={})=>fetch(new URL(url,location),{...options,headers:{...options.headers,Origin:location.origin}})});
 const wait=async f=>{for(let i=0;i<300;i++){if(f())return;await new Promise(r=>setTimeout(r,20))}throw Error(nodes.get('status').textContent||'Timeout')};
 return {
  setDefaultTimeout(){},on(){},
  async goto(url){
   const html=await (await fetch(url)).text();
   for(const [,id] of html.matchAll(/ id="([^"]+)"/g))nodes.set(id,new Element());
   for(const id of ['calendar','reportCalendar'])nodes.get(id).value='hijri';
   vm.runInContext(await (await fetch(new URL('/staff-reconciliation.js',url))).text(),ctx);
  },
  locator(q){
   const el=document.querySelector(q);
   el.waitFor=()=>wait(()=>el.dataset.ready==='yes');
   el.count=()=>Number(el.dataset.ready==='yes');
   return q.includes('data-ready')?new Proxy(el,{get:(obj,key)=>key==='textContent'?()=>obj.textContent:obj[key]}):el;
  },
  evaluate(fn,arg){return vm.runInContext('('+fn.toString()+')',ctx)(arg)},
  waitForFunction(fn){return wait(vm.runInContext('('+fn.toString()+')',ctx))}
 };
}
module.exports={launch:async()=>({newPage,close(){}})};
