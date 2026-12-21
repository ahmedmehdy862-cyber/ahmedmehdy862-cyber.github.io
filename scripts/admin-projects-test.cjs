'use strict';
/* اختبارات إدارة المشاريع في اللوحة: الترتيب بالسحب، المميز، وقص صورة الغلاف.
   بتشتغل: node scripts/admin-projects-test.cjs */
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '  → ' + (e && e.message)); }
}
function stub(rel, exports) {
  const slot = require.resolve(path.join(ROOT, rel));
  require.cache[slot] = { id: slot, loaded: true, exports: exports };
}

const HEAD = 'head-1';
const calls = { commitFiles: 0, openPR: 0, lastCommit: null };
let data = null;

stub('api/_lib/guard.js', { requireSession: async () => ({ ok: true }) });
stub('api/_lib/http.js', require(path.join(ROOT, 'api/_lib/http.js')));
stub('api/_lib/dataset.js', {
  DATA_PATH: 'data.json',
  async loadEdit() { return { data: JSON.parse(JSON.stringify(data)), head: HEAD }; }
});
stub('api/_lib/github.js', {
  editConflict() { return { message: 'النسخة اتغيّرت.' }; },
  dataJsContent() { return 'module.exports={};\n'; },
  async commitFiles(o) { calls.commitFiles++; calls.lastCommit = o; return { commit: 'c', sha: 's', branch: 'admin/edits' }; },
  async openPR() { calls.openPR++; return { url: 'u' }; }
});
stub('api/_lib/project-image.js', require(path.join(ROOT, 'api/_lib/project-image.js')));

const handler = require(path.join(ROOT, 'api/_lib/admin/projects.js'));

function fakeRes() {
  const res = { statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = JSON.parse(s); } };
  return res;
}
function post(payload) {
  calls.commitFiles = 0; calls.openPR = 0; calls.lastCommit = null;
  const res = fakeRes();
  return handler({ method: 'POST', headers: {}, body: payload }, res).then(() => res);
}
function patch(payload) {
  calls.commitFiles = 0; calls.openPR = 0; calls.lastCommit = null;
  const res = fakeRes();
  return handler({ method: 'PATCH', headers: {}, body: payload }, res).then(() => res);
}
function reset() {
  data = { version: 1, projects: [
    { title: { ar: 'أ', en: 'A' }, status: 'published', featured: false, image: '', link: 'https://www.behance.net/gallery/111/a' },
    { title: { ar: 'ب', en: 'B' }, status: 'published', featured: false, image: '', link: '' },
    { title: { ar: 'ج', en: 'C' }, status: 'hidden', featured: false, image: '', link: '' }
  ] };
}
function titles() { return data.projects.map((p) => p.title.ar); }

(async () => {
  /* ---------- الترتيب ---------- */
  reset();
  let res = await post({ version: HEAD, action: 'reorder', order: ['p2', 'p0', 'p1'] });
  ok('الترتيب الجديد بيتحفظ بكوميت واحد', () => {
    assert.equal(res.statusCode, 200);
    assert.equal(calls.commitFiles, 1);
    const saved = JSON.parse(calls.lastCommit.files.find((f) => f.path === 'data.json').content);
    assert.deepEqual(saved.projects.map((p) => p.title.ar), ['ج', 'أ', 'ب']);
  });

  reset();
  res = await post({ version: HEAD, action: 'reorder', order: ['p0', 'p0', 'p1'] });
  ok('مشروع مكرر في الترتيب بيترفض', () => {
    assert.equal(res.statusCode, 400);
    assert.equal(calls.commitFiles, 0);
  });

  reset();
  res = await post({ version: HEAD, action: 'reorder', order: ['p0', 'p1'] });
  ok('ترتيب ناقص بيترفض', () => {
    assert.equal(res.statusCode, 400);
    assert.equal(calls.commitFiles, 0);
  });

  reset();
  res = await post({ version: HEAD, action: 'reorder', order: ['p0', 'p1', 'p9'] });
  ok('مشروع مش موجود في الترتيب بيترفض', () => {
    assert.equal(res.statusCode, 400);
    assert.equal(calls.commitFiles, 0);
  });

  reset();
  res = await post({ version: 'old', action: 'reorder', order: ['p1', 'p0', 'p2'] });
  ok('نسخة قديمة بتترفض قبل الكتابة', () => {
    assert.equal(res.statusCode, 409);
    assert.equal(calls.commitFiles, 0);
  });

  /* ---------- المميز ---------- */
  reset();
  res = await patch({ version: HEAD, id: 'p1', fields: { featured: true } });
  ok('علامة مميز بتتحفظ', () => {
    assert.equal(res.statusCode, 200);
    const saved = JSON.parse(calls.lastCommit.files.find((f) => f.path === 'data.json').content);
    assert.equal(saved.projects[1].featured, true);
    assert.equal(saved.projects[0].featured, false);
  });

  reset();
  res = await patch({ version: HEAD, id: 'p1', fields: { nonsense: 'x' } });
  ok('حقل مش مسموح بيتجاهل', () => {
    assert.equal(res.statusCode, 200);
    const saved = JSON.parse(calls.lastCommit.files.find((f) => f.path === 'data.json').content);
    assert.equal(Object.prototype.hasOwnProperty.call(saved.projects[1], 'nonsense'), false);
  });

  /* ---------- قص صورة الغلاف ---------- */
  const sharp = require('sharp');
  const src = await sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 200, g: 40, b: 40 } } }).png().toBuffer();
  const img = require(path.join(ROOT, 'api/_lib/project-image.js'));
  const out = await img.normalize(src.toString('base64'));
  const meta = await sharp(Buffer.from(out.content, 'base64')).metadata();
  ok('الصورة بتتقص على نسبة غلاف الموقع 808×632', () => {
    assert.equal(meta.width, img.COVER_W);
    assert.equal(meta.height, img.COVER_H);
    assert.equal(meta.format, 'webp');
    assert.ok(/^assets\/projects\/upload-[a-f0-9]{32}\.webp$/.test(out.path), out.path);
  });

  const again = await img.normalize(src.toString('base64'));
  ok('نفس الصورة بتطلع نفس اسم الملف', () => assert.equal(again.path, out.path));

  const tall = await sharp({ create: { width: 600, height: 1200, channels: 3, background: { r: 20, g: 90, b: 40 } } }).png().toBuffer();
  const out2 = await img.normalize(tall.toString('base64'));
  const meta2 = await sharp(Buffer.from(out2.content, 'base64')).metadata();
  ok('صورة طويلة بتتقص على نفس النسبة', () => {
    assert.equal(meta2.width, img.COVER_W);
    assert.equal(meta2.height, img.COVER_H);
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
