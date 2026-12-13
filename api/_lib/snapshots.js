'use strict';
/* لقطات يومية محفوظة عندنا في نفس Redis بتاع الموقع.
   الهدف: تاريخ أطول من اللي Vercel بيديه على خطة Hobby (٣١ يوم)،
   وكل يوم بيتسجل مرة واحدة ومعروف تاريخه. */
const { kv } = require('./store');

const VKEY = (day) => 'snap:vercel:' + day;
const VINDEX = 'snap:vercel:index';
const GKEY = (day) => 'snap:gsc:' + day;
const GINDEX = 'snap:gsc:index';

function isDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

async function put(kind, day, payload) {
  if (!isDay(day)) throw new Error('Invalid day');
  const key = kind === 'gsc' ? GKEY(day) : VKEY(day);
  const index = kind === 'gsc' ? GINDEX : VINDEX;
  await kv.setJson(key, payload);
  await kv.command(['SADD', index, day]);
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

module.exports = { put, get, days, range, isDay, VINDEX, GINDEX };
