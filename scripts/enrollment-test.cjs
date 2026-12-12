'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const invite=crypto.randomBytes(32).toString('base64url');
const password=crypto.randomBytes(30).toString('base64url');
const email='fixture@example.invalid';
Object.assign(process.env,{SESSION_SECRET:crypto.randomBytes(48).toString('base64url'),ADMIN_EMAIL:email,ADMIN_TOTP_SECRET:'JBSWY3DPEHPK3PXP',ADMIN_ENROLL_UNTIL:String(Date.now()+600000),ADMIN_ENROLL_HASH:crypto.createHash('sha256').update(invite).digest('hex')});
const mem=new Map();
const store=require.resolve('../api/_lib/store');
require.cache[store]={exports:{ready:()=>true,kv:{get:async(k)=>mem.get(k),command:async([op,script,n,k,r,v])=>{
  assert.equal(op,'EVAL');
  if(n===1){const a=(mem.get(k)||0)+1;mem.set(k,a);return a;}
  if(mem.has(k))return 0;
  mem.set(k,'1');mem.set(r,v);return 1;
}}}};
const auth=require('../api/_lib/auth');
const totp=require('../api/_lib/totp');
const enroll=require('../api/_lib/admin/enroll');
process.env.ADMIN_PASSWORD_HASH=auth.hashPassword(password);
async function send(fields){
 let status; let data; const r={set statusCode(x){status=x;},setHeader(){},end(v){data=JSON.parse(v);}};
 await enroll.handler({method:'POST',headers:{origin:'https://example.invalid',host:'example.invalid'},body:{invite,email,password,...fields}},r);
 return {status,data};
}
(async()=>{
 assert.equal((await send({invite:'x'.repeat(43),action:'show'})).status,404);
 assert.equal((await send({password:'wrong',action:'show'})).status,401);
 const show=await send({action:'show'});assert.equal(show.status,200);assert(show.data.qr.startsWith('data:image/png;base64,'));assert.equal(show.data.key,process.env.ADMIN_TOTP_SECRET);
 assert.equal((await send({action:'confirm',code:'bad'})).status,400);
 const code=totp.hotp(totp.base32Decode(process.env.ADMIN_TOTP_SECRET),totp.currentStep(30),6);
 const pair=await Promise.all([send({action:'confirm',code}),send({action:'confirm',code})]);assert.deepEqual(pair.map(x=>x.status).sort(),[200,404]);
 const codes=pair.find(x=>x.status===200).data.codes;assert.equal(codes.length,10);assert.equal(new Set(codes).size,10);
 const hashes=await enroll.recoveries();assert(auth.verifyPassword(codes[0],hashes[0]));assert(![...mem.values()].join(' ').includes(codes[0]));
 assert.equal((await send({action:'show'})).status,404);process.env.ADMIN_ENROLL_UNTIL='1';assert.equal(enroll.active(),false);
 console.log('Enrollment checks passed: token and password gates, QR, invalid code, exactly one success, hashed recovery codes, expired/used link.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
