'use strict';
const fs=require('node:fs'),path=require('node:path');
const names=Object.freeze(['hani-offline.html','hani-offline-shell.js','hani-offline-queue.js','hani-offline-workspace.js','ink496.js','hani-native-records.js','hani-native-records-frame.html']);
function assets(root){const result=Object.create(null);for(const name of names)result['/'+name]={offlineStatic:true,type:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:fs.readFileSync(path.join(root,name))};const workspace=result['/hani-offline-workspace.js'];workspace.body=Buffer.concat([workspace.body,Buffer.from('\n;\n'),fs.readFileSync(path.join(root,'hani-hijri-date.js'))]);return result;}
module.exports={assets,names};
