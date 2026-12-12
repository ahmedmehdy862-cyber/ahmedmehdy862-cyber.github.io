'use strict';
const { requireSession } = require('../guard');
const { send } = require('../http');

module.exports = async function handler(req, res) {
  const s = await requireSession(req, res);
  if (!s) return;
  return send(res, 200, {
    ok: true,
    user: { email: s.sess.email },
    session: { device: s.sess.device, createdAt: s.sess.createdAt, lastSeen: s.sess.lastSeen }
  });
};
