'use strict';
/* سجل الدخول — كل محاولة، ناجحة أو فاشلة. الحد الأقصى 200 سطر. */
const { kv } = require('./store');

const KEY = 'log:logins';

async function add(entry) {
  const row = {
    at: Date.now(),
    ok: Boolean(entry.ok),
    email: entry.email || '',
    device: entry.device || '',
    ipShort: entry.ipShort || '',
    reason: entry.reason || ''
  };
  await kv.lpush(KEY, JSON.stringify(row));
  await kv.ltrim(KEY, 0, 199);
  return row;
}

async function list(n) {
  const raw = await kv.lrange(KEY, 0, (n || 50) - 1);
  return (raw || []).map((r) => { try { return typeof r === 'string' ? JSON.parse(r) : r; } catch (e) { return null; } }).filter(Boolean);
}

async function failedSince(sinceMs) {
  const rows = await list(200);
  return rows.filter((r) => !r.ok && r.at >= sinceMs).length;
}

module.exports = { add, list, failedSince };
