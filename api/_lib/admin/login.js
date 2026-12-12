'use strict';
/* الدخول: إيميل + كلمة سر + كود TOTP (أو كود استرجاع).
   كل فشل بيتسجل، والرسالة واحدة دايمًا عشان محدش يعرف أي عامل غلط. */
const { verifyPassword, isAdminEmail, setCookie, createSession } = require('../auth');
const { ready, kv } = require('../store');
const rl = require('../ratelimit');
const log = require('../auditlog');
const totp = require('../totp');
const { send, fail, body, ip, ipShort, device, sameOrigin } = require('../http');

const GENERIC = 'البيانات مش مظبوطة. جرّب تاني.';
const MIN_MS = 400;
const useTotp = `local last = tonumber(redis.call('GET',KEYS[1]) or '0')
if tonumber(ARGV[1]) <= last then return 0 end
redis.call('SET',KEYS[1],ARGV[1],'EX',300)
return 1`;

const enroll = require('./enroll');
async function checkRecovery(email, code) {
  const clean = String(code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length > 24) return false;
  const list = await enroll.recoveries();
  if (!clean) return false;
  for (const hash of list) {
    if (verifyPassword(clean, hash)) {
      const key = enroll.usedKey(hash);
      return await kv.command(['SET',key,'1','NX']) === 'OK';
    }
  }
  return false;
}

module.exports = async function handler(req, res) {
  const started = Date.now();
  if (req.method !== 'POST') return fail(res, 405, 'POST فقط.');
  if (!req.headers.origin || !sameOrigin(req)) return fail(res, 403, 'طلب من أصل تاني.');
  if (!ready()) return fail(res, 503, 'مخزن الجلسات مش مربوط. الخطوة دي على Vercel KV.');
  if (!process.env.ADMIN_PASSWORD_HASH || !process.env.ADMIN_TOTP_SECRET) {
    return fail(res, 503, 'إعدادات الدخول ناقصة على السيرفر (كلمة السر أو سر الـ2FA).');
  }

  if (process.env.REQUIRE_ADMIN_ENROLLMENT === '1' && !await enroll.done()) return fail(res, 503, 'إعداد الدخول لسه ما اكتملش.');
  const b = body(req);
  const email = String(b.email || '').trim().slice(0,254).toLowerCase();
  const password = String(b.password || '');
  const code = String(b.code || '').trim();
  const useRecovery = Boolean(b.recovery);
  const clientIp = ip(req);
  const shortIp = ipShort(clientIp);
  const dev = device(req.headers['user-agent']);

  const st = await rl.state(email, clientIp);
  if (st.locked) {
    await log.add({ ok: false, email: email, device: dev.label, ipShort: shortIp, reason: 'مقفول' });
    res.setHeader('retry-after', String(Math.max(1, Math.round(st.retryAfter))));
    return fail(res, 429, 'محاولات كتير. الحساب مقفول ' + Math.max(1, Math.round(st.retryAfter / 60)) + ' دقيقة.');
  }

  let ok = false;
  let reason = 'بيانات';

  if (password.length <= 128 && isAdminEmail(email) && verifyPassword(password, process.env.ADMIN_PASSWORD_HASH)) {
    if (useRecovery) {
      ok = await checkRecovery(email, code);
      reason = ok ? '' : 'كود استرجاع';
    } else {
      const v = totp.verify(process.env.ADMIN_TOTP_SECRET, code);
      if (!v.ok) { reason = 'كود'; }
      else {
        if (await kv.command(['EVAL',useTotp,1,'totp:last:' + email,v.step]) === 1) { ok = true; reason = ''; }
        else reason = 'كود مستعمل';
      }
    }
  }

  if (!ok) {
    const after = await rl.fail(email, clientIp);
    await log.add({ ok: false, email: email, device: dev.label, ipShort: shortIp, reason: reason });
    const wait = MIN_MS - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (after.locked) {
      res.setHeader('retry-after', String(15 * 60));
      return fail(res, 429, 'محاولات كتير. الحساب مقفول ١٥ دقيقة.');
    }
    return fail(res, 401, GENERIC);
  }

  await rl.reset(email);
  const sid = await createSession({ email: email, ip: clientIp, ipShort: shortIp, device: dev.label, ua: req.headers['user-agent'] });
  await log.add({ ok: true, email: email, device: dev.label, ipShort: shortIp });
  setCookie(res, sid);
  return send(res, 200, { ok: true });
};
