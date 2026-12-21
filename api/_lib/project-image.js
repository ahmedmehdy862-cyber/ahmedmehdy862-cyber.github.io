'use strict';
const { createHash } = require('node:crypto');
const sharp = require('sharp');
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 24 * 1024 * 1024;
const COVER_W = 808;
const COVER_H = 632;

function invalid(status, message) { const e = new Error(message); e.status = status; return e; }
async function normalize(input) {
  if (typeof input !== 'string' || !input || input.length > Math.ceil(MAX_BYTES / 3) * 4) {
    throw invalid(413, 'الصورة بعد التصغير لازم تكون أقل من ٢ ميجابايت.');
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(input) || input.length % 4) {
    throw invalid(400, 'ملف الصورة مش سليم.');
  }
  const buf = Buffer.from(input, 'base64');
  if (buf.length > MAX_BYTES) throw invalid(413, 'الصورة أكبر من الحجم المسموح.');
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const webp = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  if (!jpeg && !png && !webp) throw invalid(415, 'اختار صورة JPG أو PNG أو WebP.');
  let rendered;
  try {
    const img = sharp(buf, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
    const meta = await img.metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages || 1) > 1) {
      throw new Error('only still images');
    }
    /* نفس نسبة غلاف الموقع (808x632) عشان الصورة تطلع مقصوصة صح من أول مرة */
    rendered = await img.rotate().resize(COVER_W, COVER_H, { fit: 'cover', position: 'attention' })
      .webp({ quality: 86 }).toBuffer();
  } catch (e) { throw invalid(400, 'مش قادر أقرأ الصورة. جرّب صورة ثابتة أو بحجم أصغر.'); }
  const hash = createHash('sha256').update(rendered).digest('hex').slice(0, 32);
  return { path: 'assets/projects/upload-' + hash + '.webp', content: rendered.toString('base64'), encoding: 'base64' };
}
module.exports = { normalize, MAX_BYTES, COVER_W, COVER_H };
