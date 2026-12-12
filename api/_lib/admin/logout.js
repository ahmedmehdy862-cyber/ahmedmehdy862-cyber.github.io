'use strict';
const { requireSession } = require('../guard');
const { destroySession, clearCookie } = require('../auth');
const { send } = require('../http');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('{}'); }
  const s = await requireSession(req, res);
  if (!s) return;
  await destroySession(s.sid, s.sess.email);
  clearCookie(res);
  return send(res, 200, { ok: true });
};
