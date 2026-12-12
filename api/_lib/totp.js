'use strict';
/* TOTP — RFC 6238 (HMAC-SHA1, 6 أرقام, 30 ثانية). بدون أي مكتبة خارجية. */
const crypto = require('node:crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('bad base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}

function hotp(keyBuf, counter, digits) {
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 4294967296), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const mac = crypto.createHmac('sha1', keyBuf).update(buf).digest();
  const off = mac[mac.length - 1] & 0x0f;
  const code = ((mac[off] & 0x7f) << 24 | mac[off + 1] << 16 | mac[off + 2] << 8 | mac[off + 3]) % Math.pow(10, digits || 6);
  return String(code).padStart(digits || 6, '0');
}

function currentStep(stepSeconds, atMs) {
  return Math.floor((atMs || Date.now()) / 1000 / (stepSeconds || 30));
}

/* بيرجع { ok, step } — step لازم يتخزن لمنع إعادة استخدام نفس الكود */
function verify(secret, token, opts) {
  const o = opts || {};
  const step = o.step || 30;
  const win = o.window == null ? 1 : o.window;
  const digits = o.digits || 6;
  const clean = String(token || '').replace(/\s/g, '');
  if (!/^\d{6,8}$/.test(clean)) return { ok: false, step: 0 };
  let key;
  try { key = base32Decode(secret); } catch (e) { return { ok: false, step: 0 }; }
  const now = currentStep(step, o.at);
  for (let d = -win; d <= win; d++) {
    const s = now + d;
    const expected = hotp(key, s, digits);
    const a = Buffer.from(expected), b = Buffer.from(clean);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return { ok: true, step: s };
  }
  return { ok: false, step: 0 };
}

function otpauthURI(secret, label, issuer) {
  const l = encodeURIComponent(label || 'admin');
  const i = encodeURIComponent(issuer || 'Portfolio admin');
  return 'otpauth://totp/' + l + '?secret=' + secret + '&issuer=' + i + '&algorithm=SHA1&digits=6&period=30';
}

module.exports = { base32Decode, hotp, currentStep, verify, otpauthURI };
