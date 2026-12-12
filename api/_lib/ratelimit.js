'use strict';
/* حد المحاولات: 5 غلط على الحساب = قفل 15 دقيقة. 20 غلط من نفس الشبكة = قفل ساعة. */
const { kv } = require('./store');

const MAX_ACCOUNT = 5, WINDOW_ACCOUNT = 15 * 60, LOCK_ACCOUNT = 15 * 60;
const MAX_IP = 20, WINDOW_IP = 60 * 60, LOCK_IP = 60 * 60;

async function state(email, ip) {
  const [a, l, i, li] = await Promise.all([
    kv.get('rl:acct:' + email), kv.ttl('lock:acct:' + email),
    kv.get('rl:ip:' + ip), kv.ttl('lock:ip:' + ip)
  ]);
  const lockedAcct = Number(l || 0) > 0;
  const lockedIp = Number(li || 0) > 0;
  return {
    locked: lockedAcct || lockedIp,
    retryAfter: Math.max(Number(l || 0), Number(li || 0), 0),
    attempts: Number(a || 0),
    max: MAX_ACCOUNT
  };
}

async function fail(email, ip) {
  const acct = await kv.incr('rl:acct:' + email);
  if (acct === 1) await kv.expire('rl:acct:' + email, WINDOW_ACCOUNT);
  if (acct >= MAX_ACCOUNT) await kv.set('lock:acct:' + email, '1', LOCK_ACCOUNT);

  const byIp = await kv.incr('rl:ip:' + ip);
  if (byIp === 1) await kv.expire('rl:ip:' + ip, WINDOW_IP);
  if (byIp >= MAX_IP) await kv.set('lock:ip:' + ip, '1', LOCK_IP);

  return { attempts: acct, locked: acct >= MAX_ACCOUNT };
}

async function reset(email) { await kv.del('rl:acct:' + email); }

module.exports = { state, fail, reset, MAX_ACCOUNT, MAX_IP };
