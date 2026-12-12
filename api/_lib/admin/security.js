'use strict';
/* شاشة الأمان: الجلسات، سجل الدخول، وحالة القفل. والإجراءات: اقفل جلسة أو كل الأجهزة. */
const { requireSession } = require('../guard');
const { send, fail, body } = require('../http');
const { listSessions, destroyAll, destroySession } = require('../auth');
const { kv } = require('../store');
const log = require('../auditlog');
const rl = require('../ratelimit');
const backup = require('../backup');
const fmt = require('../fmt');

const { recoveryLeft: recoveryLeftOf } = require('./enroll');

function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }

module.exports = async function handler(req, res) {
  const s = await requireSession(req, res);
  if (!s) return;
  const email = s.sess.email;

  if (req.method === 'GET') {
    const [sessions, logins, failedToday, snaps, lock] = await Promise.all([
      listSessions(email), log.list(50), log.failedSince(startOfToday()), backup.listSnapshots().catch(() => []), rl.state(email, s.sess.ipShort)
    ]);
    const lastOk = logins.filter(function (l) { return l.ok; })[0] || null;
    const recoveryLeft = await recoveryLeftOf(email).catch(function () { return null; });
    return send(res, 200, {
      ok: true,
      twofa: { enabled: Boolean(process.env.ADMIN_TOTP_SECRET), method: 'تطبيق مصادقة (TOTP)', recoveryLeft: recoveryLeft },
      lastLogin: lastOk ? { at: fmt.when(lastOk.at), device: lastOk.device, place: lastOk.ipShort, ok: true } : null,
      failedToday: failedToday,
      lock: { locked: lock.locked, attempts: lock.attempts, max: lock.max },
      sessions: sessions.map((x) => ({ id: x.id, device: x.device, place: x.ipShort, ip: x.ipShort, at: fmt.when(x.lastSeen || x.createdAt), current: x.id === s.sid })),
      log: logins.map((l) => ({ at: fmt.when(l.at), device: l.device, place: l.ipShort, result: l.ok ? 'ok' : 'fail', reason: l.reason })),
      backups: snaps.slice(0, 10).map((b) => ({ id: b.id, at: b.at, size: b.size, files: b.files }))
    });
  }

  if (req.method !== 'POST') return fail(res, 405, 'GET أو POST.');
  const b = body(req);
  const action = String(b.action || '');

  if (action === 'revoke-all') {
    await destroyAll(email);
    await kv.del('cache:seo').catch(() => {});
    await log.add({ ok: true, email: email, device: 'اقفل كل الأجهزة', ipShort: s.sess.ipShort, reason: 'إجراء أمني' });
    return send(res, 200, { ok: true });
  }
  if (action === 'revoke') {
    const id = String(b.id || '');
    if (!id) return fail(res, 400, 'جلسة غير معروفة.');
    await destroySession(id, email);
    return send(res, 200, { ok: true });
  }
  return fail(res, 400, 'إجراء غير معروف.');
};
