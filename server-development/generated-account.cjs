'use strict';
const {randomBytes,scrypt}=require('node:crypto'),{promisify}=require('node:util'),derive=promisify(scrypt);
async function provision(c,school,role){
 if(!['teacher','parent'].includes(role))throw Error('Invalid generated role');
 const id=role+'-'+randomBytes(8).toString('hex'),password=randomBytes(10).toString('base64url');
 const salt=randomBytes(24).toString('hex'),hash=(await derive(password,salt,64)).toString('hex');
 await c.query('INSERT INTO hani_sign_accounts(id,school,role) VALUES($1,$2,$3)',[id,school,role]);
 await c.query('INSERT INTO hani_sign_credentials(account,salt,secret_hash) VALUES($1,$2,$3)',[id,salt,hash]);
 return {id,password};
}
module.exports={provision};
