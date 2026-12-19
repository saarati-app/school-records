'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const catalog=require('../hani-v6-catalog.json');
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
function list(){return catalog.map(({id,title,category,bytes})=>({id,title,category,bytes}));}
function source(id,positions){const item=catalog.find(x=>x.id===id);if(!item||!/^templates-v6\/\d{2}\.pdf$/.test(item.localPath))fail(404,'Unknown template');const raw=fs.readFileSync(path.join(__dirname,'..',item.localPath));const sha=crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');if(raw.length!==item.bytes||sha!==item.sha)fail(409,'Template integrity conflict');return {pdf:raw.toString('base64'),positions,templateId:id,templateSha:sha};}
module.exports={list,source};
