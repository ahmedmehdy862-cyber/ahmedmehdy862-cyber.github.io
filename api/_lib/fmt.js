'use strict';
/* تنسيق التواريخ بتوقيت القاهرة بأرقام لاتينية (زي باقي اللوحة). */
const TZ = process.env.ADMIN_TZ || 'Africa/Cairo';

function when(ms) {
  if (!ms) return '';
  try {
    return new Date(Number(ms)).toLocaleString('ar-EG-u-nu-latn', {
      timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    });
  } catch (e) { return new Date(Number(ms)).toISOString().slice(0, 16).replace('T', ' '); }
}

function bytes(n) {
  if (!n) return '0';
  if (n < 1024) return n + ' بايت';
  if (n < 1024 * 1024) return Math.round(n / 1024) + ' كيلو';
  return (n / 1024 / 1024).toFixed(1) + ' ميجا';
}

function day(ms) { return new Date(Number(ms || Date.now())).toISOString().slice(0, 10); }

module.exports = { when, bytes, day, TZ };
