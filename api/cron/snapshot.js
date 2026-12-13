'use strict';
/* كرون يومي: بياخد أرقام Vercel (وSearch Console لما المفتاح يبقى موجود)
   ليوم كامل ويحفظها عندنا في Redis، عشان التاريخ يفضل عندنا بعد ما
   Vercel على خطة Hobby يمسح اللي أقدم من ٣١ يوم. محمي بـCRON_SECRET. */
const metrics = require('../_lib/dashboard-metrics');
const snapshots = require('../_lib/snapshots');

const DAY = 86400000;
const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);

module.exports = async function handler(req, res) {
  const secret = process.env.CRON_SECRET || '';
  const auth = String(req.headers.authorization || '');
  const send = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); return res.end(JSON.stringify(body)); };
  if (!secret || auth !== 'Bearer ' + secret) return send(401, { ok: false, message: 'غير مصرح.' });

  let url;
  try { url = new URL(req.url || '/', 'http://local'); } catch (e) { url = new URL('http://local/'); }
  const q = url.searchParams;
  const now = Date.now();

  const targets = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(q.get('day') || ''))) targets.push(q.get('day'));
  const backfill = Math.min(Math.max(Number(q.get('backfill')) || 0, 0), 31);
  if (backfill) for (let i = backfill; i >= 1; i--) targets.push(dayStr(now - i * DAY));
  if (!targets.length) targets.push(dayStr(now - DAY));   /* الافتراضي: امبارح */

  const START = snapshots.TRACKING_START || '1970-01-01';
  /* يوم واحد: نجيب أرقامه، نحفظهم، ونمسح أي فشل قديم. لو فشل بنسجل السبب
     عشان اليوم يبان في اللوحة ويعاد تلقائيًا، مش يتحول صفر. */
  const capture = async (day) => {
    try {
      const snap = await metrics.daySnapshot(day);
      if (!snap.connected) {
        const reason = snap.reason || 'unavailable';
        await snapshots.noteFail('vercel', day, reason);
        return { day, ok: false, reason };
      }
      await snapshots.put('vercel', day, Object.assign({ capturedAt: new Date().toISOString() }, snap));
      return { day, ok: true, visitors: snap.visitors, pageviews: snap.pageviews };
    } catch (e) {
      await snapshots.noteFail('vercel', day, 'error');
      return { day, ok: false, reason: 'error' };
    }
  };

  const deadline = now + 8000;   /* هامش تحت مهلة الدالة */
  const results = [];
  for (const day of targets) {
    if (day < START) continue;
    results.push(await capture(day));
  }

  /* أي يوم من بعد بداية التتبع ولسه مش مخزّن (فشل قبل كده مثلًا) بيتعاد تلقائيًا
     في الليلة اللي بعدها، في حدود آخر ٣١ يوم اللي Vercel بيسمح بيهم. */
  const stored = new Set(await snapshots.days('vercel').catch(() => []));
  const yesterday = dayStr(now - DAY);
  const floor = dayStr(now - 30 * DAY);
  const from = START > floor ? START : floor;
  const wanted = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(yesterday + 'T00:00:00Z'); t += DAY) {
    const d = dayStr(t);
    if (!stored.has(d)) wanted.push(d);
  }
  const retried = [];
  for (const day of wanted) {
    if (retried.length >= 5 || Date.now() > deadline) break;
    retried.push(await capture(day));
  }

  /* Search Console: بياناتها بتتأخر يومين-تلاتة، فبناخد يوم قبل امبارح */
  let gsc = null;
  try {
    const gDay = dayStr(now - 3 * DAY);
    const g = await metrics.searchDay(gDay);
    if (g.connected) { await snapshots.put('gsc', gDay, Object.assign({ capturedAt: new Date().toISOString() }, g)); gsc = { day: gDay, ok: true, clicks: g.clicks }; }
    else gsc = { day: gDay, ok: false, reason: g.reason };
  } catch (e) { gsc = { ok: false, reason: 'error' }; }

  return send(200, { ok: true, saved: results.filter((r) => r.ok).length, retriedSaved: retried.filter((r) => r.ok).length, results, retried, gsc });
};
