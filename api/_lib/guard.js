'use strict';
/* حماية المسارات: جلسة صحيحة + نفس الأصل للطلبات اللي بتغيّر حاجة. */
const { readSession } = require('./auth');
const { fail, sameOrigin } = require('./http');

async function requireSession(req, res) {
  const mutating = ['POST', 'PATCH', 'PUT', 'DELETE'].indexOf(req.method) >= 0;
  if (mutating && !sameOrigin(req)) { fail(res, 403, 'طلب من أصل تاني.'); return null; }
  const s = await readSession(req);
  if (!s) { fail(res, 401, 'الجلسة انتهت. ادخل تاني.'); return null; }
  return s;
}

module.exports = { requireSession };
