'use strict';
/* باك أب يدوي أو استرجاع نسخة. النسخ بتتحفظ في الريبو، والاسترجاع بيفتح طلب مراجعة. */
const { requireSession } = require('../guard');
const { send, fail, body } = require('../http');
const backup = require('../backup');

module.exports = async function handler(req, res) {
  const s = await requireSession(req, res);
  if (!s) return;

  if (req.method === 'GET') {
    const snaps = await backup.listSnapshots().catch(() => []);
    return send(res, 200, { ok: true, items: snaps });
  }
  if (req.method !== 'POST') return fail(res, 405, 'GET أو POST.');

  const b = body(req);
  const action = String(b.action || '');
  try {
    if (action === 'run') {
      const r = await backup.run();
      return send(res, 200, { ok: true, id: r.id, commit: r.commit });
    }
    if (action === 'restore') {
      const id = String(b.id || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return fail(res, 400, 'اسم النسخة غلط.');
      const r = await backup.restore(id);
      return send(res, 200, { ok: true, commit: r.commit, pr: r.pr });
    }
  } catch (e) {
    return fail(res, 500, 'فشل: ' + e.message);
  }
  return fail(res, 400, 'إجراء غير معروف.');
};
