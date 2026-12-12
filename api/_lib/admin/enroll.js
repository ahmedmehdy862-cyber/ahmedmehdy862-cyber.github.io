'use strict';
const { createHash } = require('node:crypto');
const { isAdminEmail, safeEqual, verifyPassword, hashPassword } = require('../auth');
const { kv } = require('../store');
const { otpauthURI, verify } = require('../totp');
const { body, fail, ip, send, sameOrigin } = require('../http');
const QRCode = require('qrcode');
const { randomBytes } = require('node:crypto');
const namespace = createHash('sha256').update(String(process.env.SESSION_SECRET || '')).digest('hex').slice(0,24);
const marker = 'portfolio:admin:enrollment:v1:' + namespace;
const recoveryKey = 'portfolio:admin:recovery:v1:' + namespace;
function usedKey(hash) { return recoveryKey + ':used:' + createHash('sha256').update(hash).digest('hex'); }
async function recoveries() {
  const s = await kv.get(recoveryKey);
  return JSON.parse(s || process.env.ADMIN_RECOVERY_HASHES || '[]');
}
async function recoveryLeft() {
  const hashes = await recoveries();
  if (!hashes.length) return 0;
  const used = await kv.mget(...hashes.map(usedKey));
  return used.filter(x => !x).length;
}
const finish = `if redis.call('EXISTS', KEYS[1]) > 0 then return 0 end
redis.call('SET',KEYS[1],'1')
redis.call('SET',KEYS[2],ARGV[1])
return 1`;
const rate = `local n=redis.call('INCR',KEYS[1]);if n==1 then redis.call('EXPIRE',KEYS[1],600) end;return n`;
function active() {
  return Boolean(process.env.ADMIN_ENROLL_HASH && process.env.ADMIN_TOTP_SECRET && Number(process.env.ADMIN_ENROLL_UNTIL || 0) > Date.now());
}
async function done() { return (await kv.get(marker)) === '1'; }
async function handler(req,res) {
  const nope=()=>fail(res,404,'رابط الإعداد مش متاح.');
  try {
    if (!active() || await done()) return nope();
    if (req.method !== 'POST' || !req.headers.origin || !sameOrigin(req)) return nope();
    const b=body(req);
    if (typeof b.invite !== 'string' || !/^[\w-]{43}$/.test(b.invite)) return nope();
    const digest=createHash('sha256').update(b.invite).digest('hex');
    if (!safeEqual(digest,process.env.ADMIN_ENROLL_HASH)) return nope();
    const fingerprint=createHash('sha256').update(ip(req)).digest('hex');
    if ((await kv.command(['EVAL',rate,1,'enroll:rate:'+fingerprint])) > 8) return fail(res,429,'محاولات كتير. جرّب بعد ١٠ دقايق.');
    if (typeof b.email !== 'string' || b.email.length > 254 || !isAdminEmail(b.email) || typeof b.password !== 'string' || b.password.length > 128 || !verifyPassword(b.password, process.env.ADMIN_PASSWORD_HASH)) return fail(res,401,'بيانات الدخول مش صحيحة.');
    if (b.action === 'show') {
      const key=process.env.ADMIN_TOTP_SECRET;
      const qr=await QRCode.toDataURL(otpauthURI(key,b.email,'Portfolio admin'),{errorCorrectionLevel:'M',width:240,margin:3});
      return send(res,200,{qr,key});
    }
    if (b.action !== 'confirm' || typeof b.code !== 'string' || !/^\d{6}$/.test(b.code) || !verify(process.env.ADMIN_TOTP_SECRET,b.code).ok) return fail(res,400,'الكود مش صحيح. جرّب الكود الحالي.');
    const codes=Array.from({length:10},()=>randomBytes(8).toString('hex').toUpperCase());
    const hashes=codes.map(c=>hashPassword(c));
    if ((await kv.command(['EVAL',finish,2,marker,recoveryKey,JSON.stringify(hashes)])) !== 1) return nope();
    return send(res,200,{ok:true,codes});
  } catch { return fail(res,503,'الإعداد مش متاح دلوقتي.'); }
}
module.exports={handler,active,done,recoveries,usedKey,recoveryLeft};
