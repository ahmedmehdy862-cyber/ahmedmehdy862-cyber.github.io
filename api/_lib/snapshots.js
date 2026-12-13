'use strict';
/* لقطات يومية محفوظة عندنا في نفس Redis بتاع الموقع.
   الهدف: تاريخ أطول من اللي Vercel بيديه على خطة Hobby (٣١ يوم)،
   وكل يوم بيتسجل مرة واحدة ومعروف تاريخه. */
const { kv } = require('./store');

const VKEY = (day) => 'snap:vercel:' + day;
const VINDEX = 'snap:vercel:index';
const GKEY = (day) => 'snap:gsc:' + day;
const GINDEX = 'snap:gsc:index';
/* أول يوم بنتتبعه فعليًا: أول يوم عندنا فيه بيانات حقيقية محفوظة (الرجوع للخلف
   غطّى من ١ ديسمبر). الأيام اللي قبله مش "ناقصة": مفيش قياس ليها أصلًا،
   فبتتعرض صفر ومبتتحسبش في قايمة الناقص. */
const TRACKING_START = '2026-12-01';
/* الأيام اللي لقطتها فشلت: هاش day → { reason, at, tries }، عشان تبان في
   اللوحة بدل ما تتحسب صفر، والكرون يعيد محاولتها في الليلة اللي بعدها. */
const FKEY = (kind) => 'snap:' + kind + ':failed';

function isDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

/* نسجّل فشل يوم واحد ونزوّد عدّاد المحاولات بدل ما نكتب صفر */
async function noteFail(kind, day, reason) {
  if (!isDay(day)) return null;
  let tries = 0;
  try {
    const prev = await kv.command(['HGET', FKEY(kind), day]);
    if (prev) { const o = JSON.parse(prev); tries = Number(o && o.tries) || 0; }
  } catch (e) { tries = 0; }
  const payload = JSON.stringify({ reason: String(reason || 'unknown').slice(0, 40), at: new Date().toISOString(), tries: tries + 1 });
  await kv.command(['HSET', FKEY(kind), day, payload]).catch(() => {});
  return payload;
}

async function clearFail(kind, day) {
  if (!isDay(day)) return;
  await kv.command(['HDEL', FKEY(kind), day]).catch(() => {});
}

/* بيرجع [{ day, reason, at, tries }] مرتبة باليوم */
async function failures(kind) {
  try {
    const raw = await kv.command(['HGETALL', FKEY(kind)]);
    const out = [];
    if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i += 2) {
        const day = raw[i];
        if (!isDay(day)) continue;
        let o = {};
        try { o = JSON.parse(raw[i + 1]) || {}; } catch (e) { o = {}; }
        out.push({ day, reason: String(o.reason || 'unknown'), at: o.at || null, tries: Number(o.tries) || 0 });
      }
    } else if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach((day) => {
        if (!isDay(day)) return;
        let o = {};
        try { o = JSON.parse(raw[day]) || {}; } catch (e) { o = {}; }
        out.push({ day, reason: String(o.reason || 'unknown'), at: o.at || null, tries: Number(o.tries) || 0 });
      });
    }
    return out.sort((a, b) => (a.day < b.day ? -1 : 1));
  } catch (e) { return []; }
}

async function put(kind, day, payload) {
  if (!isDay(day)) throw new Error('Invalid day');
  const key = kind === 'gsc' ? GKEY(day) : VKEY(day);
  const index = kind === 'gsc' ? GINDEX : VINDEX;
  await kv.setJson(key, payload);
  await kv.command(['SADD', index, day]);
  if (kind !== 'gsc') await clearFail(kind, day);
  return payload;
}

async function get(kind, day) {
  if (!isDay(day)) return null;
  return kv.getJson(kind === 'gsc' ? GKEY(day) : VKEY(day)).catch(() => null);
}

async function days(kind) {
  try {
    const raw = await kv.command(['SMEMBERS', kind === 'gsc' ? GINDEX : VINDEX]);
    const list = Array.isArray(raw) ? raw : [];
    return list.filter(isDay).sort();
  } catch (e) { return []; }
}

/* بيرجع { rows: {day: payload}, missing: [days] } لنطاق أيام محدد */
async function range(kind, from, to) {
  const out = { rows: {}, missing: [] };
  const list = [];
  const start = Date.parse(from + 'T00:00:00Z');
  const end = Date.parse(to + 'T00:00:00Z');
  for (let t = start; t <= end; t += 86400000) list.push(new Date(t).toISOString().slice(0, 10));
  if (!list.length) return out;
  let raws = [];
  try {
    raws = await kv.mget.apply(null, list.map((d) => (kind === 'gsc' ? GKEY(d) : VKEY(d))));
  } catch (e) { raws = []; }
  list.forEach((d, i) => {
    let v = raws[i];
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
    if (v && typeof v === 'object') out.rows[d] = v; else out.missing.push(d);
  });
  return out;
}

module.exports = { put, get, days, range, isDay, noteFail, clearFail, failures, TRACKING_START, VINDEX, GINDEX };
