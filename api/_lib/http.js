'use strict';
/* أدوات HTTP صغيرة: ردود JSON، IP، قراءة الجهاز من الـUser-Agent، حراسة الطرق. */

function send(res, status, body, extraHeaders) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store, max-age=0');
  res.setHeader('x-robots-tag', 'noindex, nofollow');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  if (extraHeaders) Object.keys(extraHeaders).forEach((k) => res.setHeader(k, extraHeaders[k]));
  res.end(JSON.stringify(body == null ? {} : body));
}

function fail(res, status, message) { send(res, status, { ok: false, message: message }); }

function allow(res, methods) {
  res.setHeader('allow', methods.join(', '));
  return fail(res, 405, 'الطريقة مش مدعومة.');
}

function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (e) { return {}; }
}

function ip(req) {
  const xff = String(req.headers['x-forwarded-for'] || '');
  const first = xff.split(',')[0].trim();
  return first || String(req.headers['x-real-ip'] || '') || 'unknown';
}

/* عنوان مقرّب: كفاية نعرف البلد/الشبكة، ومش بنحفظ العنوان كامل */
function ipShort(addr) {
  if (!addr || addr === 'unknown') return 'unknown';
  if (addr.indexOf(':') >= 0) return addr.split(':').slice(0, 3).join(':') + '::/48';
  const p = addr.split('.');
  if (p.length !== 4) return 'unknown';
  return p[0] + '.' + p[1] + '.x.x';
}

function device(uaRaw) {
  const ua = String(uaRaw || '');
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Linux/.test(ua) ? 'Linux' : 'جهاز غير معروف';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome'
    : /FxiOS|Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari' : 'متصفح غير معروف';
  const type = /iPad|Tablet/.test(ua) ? 'تابلت' : /iPhone|iPod|Mobile/.test(ua) ? 'موبايل' : 'ديسكتوب';
  return { label: browser + ' · ' + os, browser, os, type };
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; /* طلبات من نفس الصفحة من غير Origin (fetch same-origin في بعض المتصفحات) */
  try {
    const o = new URL(origin);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return o.host === host;
  } catch (e) { return false; }
}

module.exports = { send, fail, allow, body, ip, ipShort, device, sameOrigin };
