'use strict';
/* أرقام زيارات الموقع لفترة محددة — كل رقم جاي من Vercel Web Analytics نفسه.
   النافذة القصوى ٣١ يوم لأن خطة Hobby بتسمح بكده، وأي طلب أوسع بيترفض من الـAPI. */
const { requireSession } = require('../guard');
const { send, fail } = require('../http');
const metrics = require('../dashboard-metrics');

module.exports = async function handler(req, res) {
  const s = await requireSession(req, res);
  if (!s) return;
  if (req.method !== 'GET') return fail(res, 405, 'GET بس.');

  let url;
  try { url = new URL(req.url || '/', 'http://local'); } catch (e) { url = new URL('http://local/'); }
  const q = url.searchParams;
  const data = await metrics.trafficRange({
    days: q.get('days'),
    since: q.get('since'),
    until: q.get('until'),
    group: q.get('group')
  });
  return send(res, 200, Object.assign({ ok: true }, data));
};
