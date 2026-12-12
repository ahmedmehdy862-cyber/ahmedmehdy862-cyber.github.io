#!/usr/bin/env node
'use strict';
/* اختبارات للحاجات اللي بنقول إنها بتشتغل. بتتشغل: node scripts/selftest.cjs
   بتستخدم مخزن في الذاكرة بدل Vercel KV، فمحتاجة نت. */
const path = require('path');
const crypto = require('crypto');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}

/* ---------- الإعدادات لازم تتظبط قبل تحميل المكتبات ---------- */
const crypto0 = require('crypto');
const EMAIL0 = 'owner@example.com';
process.env.SESSION_SECRET = crypto0.randomBytes(32).toString('base64url');
process.env.ADMIN_EMAIL = EMAIL0;
process.env.ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
process.env.NODE_ENV = 'production';

/* ---------- مخزن في الذاكرة بدل KV ---------- */
const mem = new Map();
const stub = {
  ready: () => true,
  StoreNotConfigured: class extends Error {},
  kv: {
    command: async (args) => {
      const [op,k,v,arg,step] = args;
      if (op === 'SET' && arg === 'NX') { if (mem.has(k)) return null; mem.set(k,v); return 'OK'; }
      if (op === 'EVAL' && v === 1) { if (Number(mem.get(arg)||0)>=step) return 0; mem.set(arg,String(step)); return 1; }
      throw new Error('Unexpected command');
    },
    get: async (k) => (mem.has(k) ? mem.get(k) : null),
    set: async (k, v) => { mem.set(k, String(v)); },
    del: async (k) => { mem.delete(k); },
    incr: async (k) => { const n = Number(mem.get(k) || 0) + 1; mem.set(k, String(n)); return n; },
    expire: async () => {},
    ttl: async (k) => (mem.has(k) ? 900 : -2),
    lpush: async (k, v) => { const a = JSON.parse(mem.get(k) || '[]'); a.unshift(v); mem.set(k, JSON.stringify(a)); },
    ltrim: async (k, a, b) => { const arr = JSON.parse(mem.get(k) || '[]').slice(a, b + 1); mem.set(k, JSON.stringify(arr)); },
    lrange: async (k) => JSON.parse(mem.get(k) || '[]'),
    lrem: async () => {},
    mget: async function () {
      const out = [];
      for (let i = 0; i < arguments.length; i++) out.push(mem.has(arguments[i]) ? mem.get(arguments[i]) : null);
      return out;
    },
    getJson: async function (k) { const v = mem.get(k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } },
    setJson: async function (k, o) { mem.set(k, JSON.stringify(o)); }
  }
};
const storePath = require.resolve('../api/_lib/store.js');
require.cache[storePath] = { id: storePath, filename: storePath, loaded: true, exports: stub, children: [], paths: [] };

const totp = require('../api/_lib/totp.js');
const auth = require('../api/_lib/auth.js');
const login = require('../api/_lib/admin/login.js');
process.env.ADMIN_PASSWORD_HASH = auth.hashPassword('Str0ng-Pass!23');
process.env.ADMIN_RECOVERY_HASHES = JSON.stringify([auth.hashPassword('RECOVERYCODE1')]);

/* ---------- 1) TOTP على متجهات RFC 6238 ---------- */
console.log('\nTOTP (RFC 6238)');
const rfcKey = totp.base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'); /* "12345678901234567890" */
ok('كود TOTP عند 59 ثانية = 94287082', totp.hotp(rfcKey, 1, 8) === '94287082', totp.hotp(rfcKey, 1, 8));
ok('كود TOTP عند 1111111109 = 07081804', totp.hotp(rfcKey, Math.floor(1111111109 / 30), 8) === '07081804', totp.hotp(rfcKey, Math.floor(1111111109 / 30), 8));
const nowStep = totp.currentStep(30);
const good = totp.hotp(totp.base32Decode(process.env.ADMIN_TOTP_SECRET), nowStep, 6);
ok('verify بيقبل الكود الحالي', totp.verify(process.env.ADMIN_TOTP_SECRET, good).ok === true);
ok('verify بيرفض كود غلط', totp.verify(process.env.ADMIN_TOTP_SECRET, '000001').ok === (good === '000001'));

/* ---------- 2) كلمة السر ---------- */
console.log('\nكلمة السر (scrypt)');
const hash = process.env.ADMIN_PASSWORD_HASH;
ok('هاش صحيح يقبل كلمة السر الصح', auth.verifyPassword('Str0ng-Pass!23', hash) === true);
ok('هاش بيرفض كلمة السر الغلط', auth.verifyPassword('wrong', hash) === false);
ok('هاش بيرفض نص فاضي', auth.verifyPassword('', hash) === false);

/* ---------- 3) الدخول، القفل، الجلسة ---------- */
const EMAIL = EMAIL0;
const sec = process.env.ADMIN_TOTP_SECRET;

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: '', ended: false };
  res.setHeader = (k, v) => { res.headers[String(k).toLowerCase()] = v; };
  res.end = (b) => { res.body = b; res.ended = true; };
  return res;
}
function fakeReq(body, cookie) {
  return { method: 'POST', headers: {origin:'https://example.invalid',host:'example.invalid', 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1', 'x-forwarded-for': '197.44.12.9', cookie: cookie || '' }, body: body, socket: {} };
}

(async () => {
  console.log('\nالدخول والقفل');
  const codeNow = () => totp.hotp(totp.base32Decode(sec), totp.currentStep(30), 6);

  let res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'wrong', code: codeNow() }), res);
  ok('كلمة سر غلط → 401', res.statusCode === 401, res.body);

  for (let i = 2; i <= 5; i++) { res = fakeRes(); await login(fakeReq({ email: EMAIL, password: 'wrong', code: codeNow() }), res); }
  ok('المحاولة الخامسة → 429 (قفل)', res.statusCode === 429, 'status=' + res.statusCode);
  ok('429 بيرجّع Retry-After', Boolean(res.headers['retry-after']), String(res.headers['retry-after']));

  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: codeNow() }), res);
  ok('وهو مقفول، حتى كلمة السر الصح → 429', res.statusCode === 429, 'status=' + res.statusCode);

  mem.delete('lock:acct:' + EMAIL); mem.delete('rl:acct:' + EMAIL); mem.delete('rl:ip:197.44.12.9');

  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: '000000' }), res);
  ok('كود 2FA غلط → 401', res.statusCode === 401, 'status=' + res.statusCode);

  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: codeNow() }), res);
  ok('كلمة سر + كود صح → 200', res.statusCode === 200, res.body);
  const setCookie = res.headers['set-cookie'] || '';
  ok('الكوكي HttpOnly + Secure + SameSite=Strict', /HttpOnly/.test(setCookie) && /Secure/.test(setCookie) && /SameSite=Strict/.test(setCookie), setCookie);
  ok('الكوكي مش بيحمل أي توكن GitHub', !/github|token|ghp_/i.test(setCookie));
  const cookie = setCookie.split(';')[0];

  console.log('\nالجلسة');
  const reqWithCookie = { method: 'GET', headers: { cookie: cookie, 'user-agent': 'x' }, body: {} };
  let sess = await auth.readSession(reqWithCookie);
  ok('كوكي صحيح → جلسة مقروءة', Boolean(sess && sess.sess));
  ok('مدة الجلسة ٨ ساعات', auth.SESSION_TTL === 8 * 3600);
  ok('الخمول ٣٠ دقيقة', auth.IDLE_TTL === 30 * 60);

  const tampered = { method: 'GET', headers: { cookie: cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) }, body: {} };
  ok('كوكي متلاعب فيه → مرفوض', (await auth.readSession(tampered)) === null);

  const sid = sess.sid;
  const rec = JSON.parse(mem.get('sess:' + sid));
  rec.lastSeen = Date.now() - 31 * 60 * 1000;
  mem.set('sess:' + sid, JSON.stringify(rec));
  ok('جلسة سايبة ٣١ دقيقة → بتتقفل', (await auth.readSession(reqWithCookie)) === null);

  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: codeNow() }), res);
  ok('نفس كود 2FA المستعمل قبل كده → مرفوض (منع التكرار)', res.statusCode === 401, 'status=' + res.statusCode);

  console.log('\nاقفل كل الأجهزة');
  mem.set('totp:last:' + EMAIL, '0'); /* كأن دقيقة عدت */
  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: codeNow() }), res);
  ok('دخول تاني شغال', res.statusCode === 200, res.body);
  const c2 = (res.headers['set-cookie'] || '').split(';')[0];
  ok('الجلسة التانية شغالة', Boolean(await auth.readSession({ method: 'GET', headers: { cookie: c2 }, body: {} })));
  await auth.destroyAll(EMAIL);
  ok('بعد «اقفل كل الأجهزة» الجلسة بقت مرفوضة', (await auth.readSession({ method: 'GET', headers: { cookie: c2 }, body: {} })) === null);

  console.log('\nكود الاسترجاع');
  mem.delete('lock:acct:' + EMAIL); mem.delete('rl:acct:' + EMAIL);
  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: 'RECOVERYCODE1', recovery: true }), res);
  ok('كود استرجاع صحيح → 200', res.statusCode === 200, res.body);
  const c3 = (res.headers['set-cookie'] || '').split(';')[0];
  await auth.destroyAll(EMAIL);
  res = fakeRes();
  await login(fakeReq({ email: EMAIL, password: 'Str0ng-Pass!23', code: 'RECOVERYCODE1', recovery: true }), res);
  ok('نفس كود الاسترجاع تاني → مرفوض', res.statusCode === 401, 'status=' + res.statusCode);
  ok('الجلسة القديمة اتقفلت', (await auth.readSession({ method: 'GET', headers: { cookie: c3 }, body: {} })) === null);

  console.log('\nالنتيجة: ' + pass + ' ناجح · ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
