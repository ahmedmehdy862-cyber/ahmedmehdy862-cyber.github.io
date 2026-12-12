'use strict';
/* الجلسات: كوكي موقّع + سجل في المخزن، عشان أي جلسة تتقفل فورًا.
   مفيش توكن GitHub ولا أي سر بيوصل للمتصفح — المتصفح بيشوف كوكي جلسة بس. */
const crypto = require('node:crypto');
const { kv, ready } = require('./store');

const SESSION_TTL = 8 * 3600;      /* أقصى عمر للجلسة: 8 ساعات */
const IDLE_TTL = 30 * 60;          /* خمول 30 دقيقة يقفلها */
const COOKIE = process.env.NODE_ENV === 'production' ? '__Host-am_session' : 'am_session';
const SECRET = process.env.SESSION_SECRET || '';
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').toLowerCase();

function scryptParams(stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 6 || p[0] !== 'scrypt') return null;
  return { N: Number(p[1]), r: Number(p[2]), p: Number(p[3]), salt: Buffer.from(p[4], 'base64'), hash: Buffer.from(p[5], 'base64') };
}

function hashPassword(password, N, r, p) {
  const n = N || 16384, rr = r || 8, pp = p || 1;
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, { N: n, r: rr, p: pp, maxmem: 128 * 1024 * 1024 });
  return ['scrypt', n, rr, pp, salt.toString('base64'), hash.toString('base64')].join('$');
}

function verifyPassword(password, stored) {
  const p = scryptParams(stored);
  if (!p) return false;
  const test = crypto.scryptSync(String(password || ''), p.salt, p.hash.length, { N: p.N, r: p.r, p: p.p, maxmem: 128 * 1024 * 1024 });
  return test.length === p.hash.length && crypto.timingSafeEqual(test, p.hash);
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  if (x.length !== y.length) return false;
  return crypto.timingSafeEqual(x, y);
}

function isAdminEmail(email) { return Boolean(ADMIN_EMAIL) && safeEqual(String(email || '').toLowerCase(), ADMIN_EMAIL); }

function sign(sid) {
  if (!SECRET) throw new Error('SESSION_SECRET ناقص');
  return crypto.createHmac('sha256', SECRET).update(sid).digest('base64url');
}

function cookieValue(sid) { return sid + '.' + sign(sid); }

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function setCookie(res, sid) {
  const v = cookieValue(sid);
  res.setHeader('set-cookie', COOKIE + '=' + encodeURIComponent(v) + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + SESSION_TTL);
}

function clearCookie(res) {
  res.setHeader('set-cookie', COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
}

async function sessver(email) {
  const v = await kv.get('sessver:' + email);
  return Number(v || 0);
}

async function createSession(info) {
  if (!ready()) throw new Error('STORE_NOT_CONFIGURED');
  const sid = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const sess = {
    email: info.email,
    sv: await sessver(info.email),
    createdAt: now,
    lastSeen: now,
    ip: info.ip,
    ipShort: info.ipShort,
    device: info.device,
    ua: String(info.ua || '').slice(0, 300)
  };
  await kv.setJson('sess:' + sid, sess, SESSION_TTL);
  const ids = (await kv.getJson('sess:ids:' + info.email)) || [];
  ids.push(sid);
  await kv.setJson('sess:ids:' + info.email, ids.slice(-20), SESSION_TTL);
  return sid;
}

async function readSession(req) {
  if (!ready() || !SECRET) return null;
  const raw = parseCookies(req.headers.cookie)[COOKIE];
  if (!raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const sid = raw.slice(0, dot), sig = raw.slice(dot + 1);
  if (!safeEqual(sig, sign(sid))) return null;

  const sess = await kv.getJson('sess:' + sid);
  if (!sess) return null;

  const now = Date.now();
  if (now - sess.createdAt > SESSION_TTL * 1000 || now - sess.lastSeen > IDLE_TTL * 1000) {
    await kv.del('sess:' + sid);
    return null;
  }
  if (sess.sv !== (await sessver(sess.email))) {   /* اتقفلت كل الأجهزة */
    await kv.del('sess:' + sid);
    return null;
  }
  if (now - sess.lastSeen > 60 * 1000) {          /* تحديث خفيف بدل كتابة كل طلب */
    sess.lastSeen = now;
    await kv.setJson('sess:' + sid, sess, SESSION_TTL);
  }
  return { sid: sid, sess: sess };
}

async function destroySession(sid, email) {
  await kv.del('sess:' + sid);
  if (email) {
    const ids = (await kv.getJson('sess:ids:' + email)) || [];
    await kv.setJson('sess:ids:' + email, ids.filter((x) => x !== sid), SESSION_TTL);
  }
}

async function destroyAll(email) {
  await kv.set('sessver:' + email, String(Date.now()));
  const ids = (await kv.getJson('sess:ids:' + email)) || [];
  for (const sid of ids) await kv.del('sess:' + sid);
  await kv.setJson('sess:ids:' + email, [], SESSION_TTL);
}

async function listSessions(email) {
  const ids = (await kv.getJson('sess:ids:' + email)) || [];
  if (!ids.length) return [];
  const raws = await kv.mget.apply(null, ids.map((id) => 'sess:' + id));
  const out = [];
  (raws || []).forEach((raw, i) => {
    if (!raw) return;
    let s;
    try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    out.push({ id: ids[i], device: s.device, ipShort: s.ipShort, createdAt: s.createdAt, lastSeen: s.lastSeen });
  });
  return out;
}

module.exports = {
  COOKIE, SESSION_TTL, IDLE_TTL, ADMIN_EMAIL,
  hashPassword, verifyPassword, safeEqual, isAdminEmail,
  setCookie, clearCookie, createSession, readSession, destroySession, destroyAll, listSessions, sessver
};
