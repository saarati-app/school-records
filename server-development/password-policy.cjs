'use strict';
// No composition rules; prevent obvious guesses, preserve existing lockout and hashing.
function validatePassword(value,account=''){
 const reject=message=>{throw Object.assign(Error(message),{status:400})};
 if(typeof value!=='string'||Array.from(value).length<8||value.length>128)reject('كلمة المرور من ٨ إلى ١٢٨ حرفًا');
 const normalized=value.toLowerCase().trim();
 if(!normalized||normalized===String(account).toLowerCase()||/^(.)\1+$/.test(normalized)||new Set(['12345678','123456789','1234567890','password','password1','qwerty123','qwertyuiop','abcdefgh','11111111','00000000']).has(normalized))reject('اختر كلمة مرور غير شائعة');
}
module.exports={validatePassword};
