'use strict';
const path=require('node:path'),fs=require('node:fs');
// Windows installation uses one official isolated interpreter, without
// changing PATH or picking up the Microsoft Store alias.
function interpreter(){
 if(process.platform!=='win32')return 'python3';
 if(!process.env.LOCALAPPDATA)throw Error('Local runtime location unavailable');
 const exe=path.join(process.env.LOCALAPPDATA,'Hani-Hodoor-Review','Runtime','python.exe');
 const info=fs.lstatSync(exe,{throwIfNoEntry:false});
 if(!info?.isFile()||info.isSymbolicLink()||path.normalize(fs.realpathSync(exe)).toLowerCase()!==path.normalize(exe).toLowerCase())throw Error('Verified local Hodoor runtime unavailable');
 return exe;
}
module.exports={interpreter};
