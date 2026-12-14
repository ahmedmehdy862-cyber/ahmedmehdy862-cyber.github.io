'use strict';
/* اختبارات أرقام اللوحة: قراءة Vercel، Search Console، وتغطية الأيام
   (بداية التتبع، الأصفار قبلها، الأيام الناقصة، والأيام اللي فشلت لقطتها). */
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');

/* مخزن وهمي في الذاكرة بدل Redis */
const mem = { str: new Map(), set: new Map(), hash: new Map() };
const h = (k) => { if (!mem.hash.has(k)) mem.hash.set(k, new Map()); return mem.hash.get(k); };
const fakeKv = {
  async get(k) { return mem.str.has(k) ? mem.str.get(k) : null; },
  async set(k, v) { mem.str.set(k, v); return 'OK'; },
  async getJson(k) { const v = mem.str.get(k); if (!v) return null; try { return JSON.parse(v); } catch (e) { return null; } },
  async setJson(k, o) { mem.str.set(k, JSON.stringify(o)); return 'OK'; },
  async mget() { return fakeKv.command(['mget'].concat(Array.prototype.slice.call(arguments))); },
  async command(args) {
    const cmd = String(args[0]).toUpperCase();
    if (cmd === 'SADD') { if (!mem.set.has(args[1])) mem.set.set(args[1], new Set()); mem.set.get(args[1]).add(args[2]); return 1; }
    if (cmd === 'SMEMBERS') { return Array.from(mem.set.get(args[1]) || []); }
    if (cmd === 'MGET') { return args.slice(1).map((k) => (mem.str.has(k) ? mem.str.get(k) : null)); }
    if (cmd === 'HSET') { h(args[1]).set(args[2], args[3]); return 1; }
    if (cmd === 'HGET') { const m = h(args[1]); return m.has(args[2]) ? m.get(args[2]) : null; }
    if (cmd === 'HDEL') { return h(args[1]).delete(args[2]) ? 1 : 0; }
    if (cmd === 'HGETALL') { const out = []; h(args[1]).forEach((v, k) => { out.push(k, v); }); return out; }
    return null;
  }
};
const slot = require.resolve('../api/_lib/store');
require.cache[slot] = { id: slot, loaded: true, exports: { kv: fakeKv, ready: () => true } };

const m = require('../api/_lib/dashboard-metrics');
const snapshots = require('../api/_lib/snapshots');
const connect = (q) => new Response(JSON.stringify(q), { status: 200, headers: { 'content-type': 'application/json' } });
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const DAY = 86400000;
const today = Date.parse(iso(Date.now()) + 'T00:00:00Z');

(async () => {
  /* ---------- Vercel traffic ---------- */
  assert.deepEqual(await m.traffic(), { connected: false, reason: 'missing' });
  assert.deepEqual(await m.search(), { connected: false, reason: 'missing' });

  process.env.VERCEL_ANALYTICS_TOKEN = 'fixture-api-token';
  process.env.VERCEL_ANALYTICS_PROJECT_ID = 'fixture-project';
  global.fetch = async (x, i) => {
    const u = new URL(x);
    assert.equal(u.hostname, 'api.vercel.com');
    assert.equal(i.headers.Authorization, 'Bearer fixture-api-token');
    if (u.pathname.endsWith('/count')) return connect({ data: { pageviews: 7, visitors: 3 } });
    if (u.searchParams.get('by') === 'requestPath') return connect({ data: [{ requestPath: '/en', pageviews: 2 }, { requestPath: '/', pageviews: 5 }] });
    return connect({ data: [] });
  };
  const tr = await m.traffic();
  assert.equal(tr.connected, true);
  assert.equal(tr.visitors, 3);
  assert.equal(tr.pageviews, 7);
  assert.deepEqual(tr.pages, [{ path: '/', pageviews: 5, visitors: null }, { path: '/en', pageviews: 2, visitors: null }]);
  assert.equal(tr.window.days, 30);
  assert.deepEqual(tr.series, []);

  /* نافذة تانية عشان الكاش ما يرجّعش النتيجة الناجحة */
  global.fetch = async () => new Response('', { status: 401 });
  assert.deepEqual(await m.traffic({ days: 7 }), { connected: false, reason: 'unavailable' });

  /* ---------- Search Console ---------- */
  process.env.GSC_SITE_URL = 'https://example.com/';
  process.env.GSC_SERVICE_ACCOUNT_JSON = JSON.stringify({ type: 'service_account', client_email: 'fixture@test.iam.gserviceaccount.com', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ format: 'pem', type: 'pkcs8' }) });
  global.fetch = async (x, i) => {
    const u = new URL(x);
    if (u.hostname === 'oauth2.googleapis.com') {
      const payload = JSON.parse(Buffer.from(i.body.get('assertion').split('.')[1], 'base64url'));
      assert.equal(payload.scope, 'https://www.googleapis.com/auth/webmasters.readonly');
      return connect({ access_token: 'test' });
    }
    assert.equal(i.headers.Authorization, 'Bearer test');
    assert.equal(JSON.parse(i.body).dataState, 'final');
    assert(u.pathname.includes('https%3A%2F%2Fexample.com%2F'));
    return connect({ rows: [{ clicks: 5, impressions: 20, ctr: .25, position: 9.1 }] });
  };
  const s = await m.search();
  assert(s.connected && s.clicks === 5 && s.impressions === 20 && s.ctr === .25 && s.position === 9.1);

  /* ---------- تغطية الأيام ---------- */
  /* بداية التتبع قبل ٥٠ يوم، والفترة ٩٠ يوم، ونافذة Vercel آخر ٣١ يوم */
  const START = iso(today - 50 * DAY);
  snapshots.TRACKING_START = START;
  const storedOld = iso(today - 45 * DAY);   /* محفوظ، أقدم من نافذة Vercel */
  const lostDay = iso(today - 40 * DAY);     /* ضاع: أقدم من النافذة ومش محفوظ */
  const quietDay = iso(today - 20 * DAY);    /* جوانا النافذة ومفيش زيارات: صفر */
  const liveA = iso(today - 1 * DAY);
  const liveB = iso(today);

  /* كل يوم من بداية التتبع لحد نافذة Vercel عنده لقطة، ما عدا اليوم الضايع */
  for (let t = today - 50 * DAY; t <= today - 31 * DAY; t += DAY) {
    const d = iso(t);
    if (d === lostDay) continue;
    await snapshots.put('vercel', d, { connected: true, day: d, visitors: 1, pageviews: 2, pages: [{ path: '/', pageviews: 2, visitors: 1 }], sources: [] });
  }
  await snapshots.put('vercel', iso(today - 60 * DAY), { connected: true, day: iso(today - 60 * DAY), visitors: 50, pageviews: 60, pages: [], sources: [] });
  await snapshots.noteFail('vercel', lostDay, 'unavailable');
  await snapshots.noteFail('vercel', lostDay, 'unavailable');
  await snapshots.noteFail('vercel', iso(today - 70 * DAY), 'unavailable');   /* قبل بداية التتبع: ميتعرضش */

  global.fetch = async (x) => {
    const u = new URL(x);
    const by = u.searchParams.get('by');
    if (by === 'day') return connect({ data: [liveA, liveB].map((d) => ({ timestamp: d + 'T00:00:00Z', visitors: 2, pageviews: 3 })) });
    if (by === 'requestPath') return connect({ data: [{ requestPath: '/', pageviews: 3, visitors: 2 }] });
    if (by === 'referrerHostname') return connect({ data: [{ referrerHostname: 'google.com', visitors: 1, pageviews: 1 }] });
    return connect({ data: {} });
  };

  const r = await m.trafficRange({ days: 90 });
  assert.equal(r.connected, true);
  assert.equal(r.coverage.trackingStart, START);
  assert.equal(r.coverage.preStart, 39, 'الأيام قبل بداية التتبع بتتحسب أصفار');
  assert.deepEqual(r.coverage.missing, [lostDay], 'الناقص هو اليوم اللي ضاع قبل نافذة Vercel بس');
  assert.deepEqual(r.coverage.missingPermanent, [lostDay]);
  assert.deepEqual(r.coverage.missingRetryable, [], 'يوم جوانا النافذة ومن غير زيارات صفر مش ناقص');
  assert.equal(r.coverage.stored, 19);
  assert.equal(r.coverage.live, 31, 'كل أيام النافذة اللايف اتحسبت، حتى اللي من غير زيارات');
  assert.equal(r.coverage.failed.length, 1, 'الفشل قبل بداية التتبع ميتعرضش');
  assert.equal(r.coverage.failed[0].day, lostDay);
  assert.equal(r.coverage.failed[0].reason, 'unavailable');
  assert.equal(r.coverage.failed[0].tries, 2, 'عدد المحاولات بيتراكم');
  assert.equal(r.coverage.oldestStored, START, 'أقدم يوم متسجل من بعد بداية التتبع');
  /* ٤ زوار محفوظين + ٢ + ٢ لايف؛ الأيام قبل البداية صفر ومش داخلة في المجموع */
  assert.equal(r.visitors, 23, '١٩ يوم محفوظ + ٢ + ٢ لايف');
  assert.equal(r.pageviews, 44);
  const quiet = r.series.find((p) => p.t === quietDay);
  assert(quiet && quiet.visitors === 0 && quiet.pageviews === 0, 'يوم من غير زيارات بيتعرض صفر');
  assert(!r.series.some((p) => p.t === lostDay), 'اليوم الضايع بيفضل فجوة مش صفر كدب');
  assert.equal(r.series.filter((p) => p.t < START).length, 39);
  assert(r.series.filter((p) => p.t < START).every((p) => p.visitors === 0));

  /* لقطة متخزنة فاشلة (connected=false) بره النافذة بتتحسب ناقصة مش صفر */
  await snapshots.put('vercel', storedOld, { connected: false, reason: 'unavailable' });
  const r2 = await m.trafficRange({ days: 90 });
  assert(r2.coverage.missing.includes(storedOld));

  /* الحفظ الناجح بيمسح الفشل المسجل */
  await snapshots.clearFail('vercel', lostDay);
  assert.equal((await snapshots.failures('vercel')).filter((f) => f.day === lostDay).length, 0);
  const r3 = await m.trafficRange({ days: 90 });
  assert.equal(r3.coverage.failed.length, 0);

  console.log('Traffic, Search Console and day-coverage checks passed.');
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
