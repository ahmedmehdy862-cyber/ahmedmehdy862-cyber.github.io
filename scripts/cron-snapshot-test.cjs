'use strict';
/* اختبار كرون اللقطات: بيحفظ اليوم الافتراضي، بيعيد محاولة الأيام الناقصة،
   وبيسجل فشل اليوم بدل ما يسيبه صفر. */
const assert = require('node:assert/strict');

const mem = { str: new Map(), set: new Map(), hash: new Map() };
const hashOf = (k) => { if (!mem.hash.has(k)) mem.hash.set(k, new Map()); return mem.hash.get(k); };
const fakeKv = {
  async get(k) { return mem.str.has(k) ? mem.str.get(k) : null; },
  async set(k, v) { mem.str.set(k, v); return 'OK'; },
  async getJson(k) { const v = mem.str.get(k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } },
  async setJson(k, o) { mem.str.set(k, JSON.stringify(o)); return 'OK'; },
  async mget() { return fakeKv.command(['mget'].concat(Array.prototype.slice.call(arguments))); },
  async command(args) {
    const cmd = String(args[0]).toUpperCase();
    if (cmd === 'SADD') { if (!mem.set.has(args[1])) mem.set.set(args[1], new Set()); mem.set.get(args[1]).add(args[2]); return 1; }
    if (cmd === 'SMEMBERS') return Array.from(mem.set.get(args[1]) || []);
    if (cmd === 'MGET') return args.slice(1).map((k) => (mem.str.has(k) ? mem.str.get(k) : null));
    if (cmd === 'HSET') { hashOf(args[1]).set(args[2], args[3]); return 1; }
    if (cmd === 'HGET') { const m = hashOf(args[1]); return m.has(args[2]) ? m.get(args[2]) : null; }
    if (cmd === 'HDEL') return hashOf(args[1]).delete(args[2]) ? 1 : 0;
    if (cmd === 'HGETALL') { const out = []; hashOf(args[1]).forEach((v, k) => out.push(k, v)); return out; }
    return null;
  }
};
const storeSlot = require.resolve('../api/_lib/store');
require.cache[storeSlot] = { id: storeSlot, loaded: true, exports: { kv: fakeKv, ready: () => true } };

/* بديل لوحدة الأرقام: كل يوم متاح ما عدا يوم واحد بيفشل */
const metricsSlot = require.resolve('../api/_lib/dashboard-metrics');
const failDay = new Date(Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z') - 3 * 86400000).toISOString().slice(0, 10);
const calls = [];
require.cache[metricsSlot] = {
  id: metricsSlot, loaded: true, exports: {
    async daySnapshot(day) {
      calls.push(day);
      if (day === failDay) return { connected: false, reason: 'unavailable' };
      return { connected: true, day, visitors: 1, pageviews: 2, pages: [], sources: [] };
    },
    async searchDay() { return { connected: false, reason: 'missing' }; }
  }
};

const snapshots = require('../api/_lib/snapshots');
const handler = require('../api/cron/snapshot');

const fakeRes = () => {
  const r = { statusCode: 0, headers: {}, body: '' };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.end = (b) => { r.body = b || ''; };
  return r;
};
const req = (url, auth) => ({ method: 'GET', url, headers: auth ? { authorization: auth } : {} });

(async () => {
  process.env.CRON_SECRET = 'fixture-cron-secret';
  const today = new Date().toISOString().slice(0, 10);
  const dayAgo = (n) => new Date(Date.parse(today + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
  snapshots.TRACKING_START = dayAgo(5);
  await snapshots.put('vercel', dayAgo(2), { connected: true, day: dayAgo(2), visitors: 1, pageviews: 1 });

  let res = fakeRes();
  await handler(req('/api/cron/snapshot'), res);
  assert.equal(res.statusCode, 401, 'من غير السر بيرفض');

  res = fakeRes();
  await handler(req('/api/cron/snapshot', 'Bearer fixture-cron-secret'), res);
  assert.equal(res.statusCode, 200);
  const out = JSON.parse(res.body);
  assert.equal(out.ok, true);
  assert.equal(out.results.length, 1, 'الهدف الافتراضي: امبارح');
  assert.equal(out.results[0].day, dayAgo(1));
  assert.equal(out.results[0].ok, true);
  const retriedDays = out.retried.map((r) => r.day).sort();
  assert.deepEqual(retriedDays, [dayAgo(5), dayAgo(4), failDay].sort(), 'الأيام الناقصة من بعد بداية التتبع بتتعاد');
  const failedAttempt = out.retried.find((r) => r.day === failDay);
  assert.equal(failedAttempt.ok, false);
  assert.equal(failedAttempt.reason, 'unavailable');

  const stored = await snapshots.days('vercel');
  assert(stored.includes(dayAgo(1)) && stored.includes(dayAgo(4)) && stored.includes(dayAgo(5)), 'الأيام اللي نجحت اتخزنت');
  assert(!stored.includes(failDay), 'اليوم الفاشل مش متخزن');

  const failures = await snapshots.failures('vercel');
  assert.equal(failures.length, 1);
  assert.equal(failures[0].day, failDay);
  assert.equal(failures[0].reason, 'unavailable');
  assert.equal(failures[0].tries, 1, 'أول محاولة فاشلة');

  /* تاني ليلة: بيعيد اليوم اللي فشل بس، والعدّاد بيزيد */
  res = fakeRes();
  await handler(req('/api/cron/snapshot', 'Bearer fixture-cron-secret'), res);
  const out2 = JSON.parse(res.body);
  assert.deepEqual(out2.retried.map((r) => r.day), [failDay], 'بس اليوم اللي لسه ناقص');
  const failures2 = await snapshots.failures('vercel');
  assert.equal(failures2[0].tries, 2, 'المحاولة التانية متسجلة');

  /* يوم قبل بداية التتبع ميتحاولش */
  assert(!calls.includes(dayAgo(6)) && !calls.includes(dayAgo(7)), 'قبل بداية التتبع مفيش محاولات');

  console.log('Cron snapshot checks passed: default day, catch-up retries, failure record, no work before tracking start.');
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
