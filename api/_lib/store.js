'use strict';
/* مخزن صغير (Vercel KV / Upstash Redis) — REST، بدون مكتبة.
   لو مش متظبط، كل حاجة بتفشل مقفولة (fail closed) بدل ما تشتغل من غير حالة. */
const URL_BASE = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

function ready() { return Boolean(URL_BASE && TOKEN); }

class StoreNotConfigured extends Error {
  constructor() { super('الخدمة مش متظبطة: متغيرات KV_REST_API_URL / KV_REST_API_TOKEN ناقصة'); this.code = 'STORE_NOT_CONFIGURED'; }
}

const PREFIX = process.env.PORTFOLIO_KV_PREFIX || '';
function namespaced(args) {
  if (!PREFIX) return args;
  const command = String(args[0]).toUpperCase();
  const out = args.slice();
  if (command === 'EVAL') {
    const n = Number(out[2]);
    if (!Number.isSafeInteger(n) || n < 0 || 3+n > out.length) throw new Error('Invalid Redis key count');
    for (let i=3;i<3+n;i++) out[i]=PREFIX+out[i];
  } else if (command === 'MGET') {
    for (let i=1;i<out.length;i++) out[i]=PREFIX+out[i];
  } else if (command !== 'PING') out[1]=PREFIX+out[1];
  return out;
}

async function cmd(args) {
  if (!ready()) throw new StoreNotConfigured();
  const url = URL_BASE.replace(/\/$/, '');
  const r = await fetch(url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(namespaced(args)), cache: 'no-store', signal: AbortSignal.timeout(6000)
  });
  const text = await r.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch (e) { body = {}; }
  if (!r.ok || body.error) throw new Error('store: ' + (body.error || r.status));
  return body.result;
}

const kv = {
  command: cmd,
  get: (k) => cmd(['get', k]),
  set: (k, v, ttlSeconds) => (ttlSeconds ? cmd(['set', k, v, 'EX', ttlSeconds]) : cmd(['set', k, v])),
  del: (k) => cmd(['del', k]),
  incr: (k) => cmd(['incr', k]),
  expire: (k, s) => cmd(['expire', k, s]),
  ttl: (k) => cmd(['ttl', k]),
  lpush: (k, v) => cmd(['lpush', k, v]),
  lrange: (k, a, b) => cmd(['lrange', k, a, b]),
  ltrim: (k, a, b) => cmd(['ltrim', k, a, b]),
  lrem: (k, n, v) => cmd(['lrem', k, n, v]),
  mget: function () { return cmd(['mget'].concat(Array.prototype.slice.call(arguments))); },
  async getJson(k) {
    const raw = await kv.get(k);
    if (!raw) return null;
    try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; }
  },
  setJson: (k, obj, ttl) => kv.set(k, JSON.stringify(obj), ttl)
};

module.exports = { kv, ready, StoreNotConfigured };
