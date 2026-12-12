'use strict';
const { send, fail, body, allow } = require('../http');
const { requireSession } = require('../guard');
const comments = require('../comments');
module.exports = async function handler(req, res) {
  if (!await requireSession(req, res)) return;
  try {
    if (req.method === 'GET') return send(res, 200, await comments.list(new URL(req.url, 'https://portfolio.invalid').searchParams.get('offset')));
    if (req.method !== 'DELETE') return allow(res, ['GET','DELETE']);
    if (!req.headers.origin) return fail(res, 403, 'طلب من أصل تاني.');
    const removed = await comments.remove(body(req).id);
    return removed ? send(res, 200, { ok: true }) : fail(res, 404, 'التعليق مش موجود.');
  } catch (e) { return fail(res, e.status || 503, 'مش قادر أكمل طلب التعليقات.'); }
};
