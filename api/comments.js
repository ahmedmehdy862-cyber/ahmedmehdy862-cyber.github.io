'use strict';
const { add, list } = require('./_lib/comments');
const { send, fail, body, ip, allow } = require('./_lib/http');
module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') return send(res, 200, await list(new URL(req.url, 'https://portfolio.invalid').searchParams.get('offset')));
    if (req.method !== 'POST') return allow(res, ['GET','POST']);
    const origin = req.headers.origin;
    const expected = 'https://' + req.headers.host;
    if (origin !== expected) return fail(res, 403, 'Same-origin request required.');
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return fail(res, 415, 'JSON required.');
    if (Number(req.headers['content-length'] || 0) > 110000) return fail(res, 413, 'Comment is too long.');
    return send(res, 201, { item: await add(body(req), ip(req)) });
  } catch (e) { return fail(res, e.status || 503, e.status ? e.message : 'Comments are temporarily unavailable.'); }
};
