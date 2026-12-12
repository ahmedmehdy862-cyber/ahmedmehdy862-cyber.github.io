'use strict';
/* كرون يومي (vercel.json): بياخد نسخة من data.json. محمي بـCRON_SECRET. */
const backup = require('../_lib/backup');

module.exports = async function handler(req, res) {
  const secret = process.env.CRON_SECRET || '';
  const auth = String(req.headers.authorization || '');
  if (!secret || auth !== 'Bearer ' + secret) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ ok: false, message: 'غير مصرح.' }));
  }
  try {
    const r = await backup.run();
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ ok: true, id: r.id, commit: r.commit }));
  } catch (e) {
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ ok: false, message: e.message }));
  }
};
