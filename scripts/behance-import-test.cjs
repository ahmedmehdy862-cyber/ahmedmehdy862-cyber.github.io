'use strict';
/* اختبارات استيراد مشروع من بيهانس: لازم يكون idempotent — مفيش صف مكرر،
   ومفيش كتابة على GitHub لما الطلب مرفوض.
   بتشتغل: node scripts/behance-import-test.cjs */
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '  → ' + (e && e.message)); }
}

const HEAD = 'head-sha-1';
const calls = { commitFiles: 0, openPR: 0, lastCommit: null };

/* ---------- بدائل للمكتبات ---------- */
function stub(rel, exports) {
  const slot = require.resolve(path.join(ROOT, rel));
  require.cache[slot] = { id: slot, loaded: true, exports: exports };
}

let data = null;

stub('api/_lib/guard.js', { requireSession: async () => ({ ok: true, email: 'owner@example.com' }) });
stub('api/_lib/http.js', require(path.join(ROOT, 'api/_lib/http.js')));

stub('api/_lib/dataset.js', {
  DATA_PATH: 'data.json',
  async loadEdit() { return { data: JSON.parse(JSON.stringify(data)), head: HEAD }; }
});

stub('api/_lib/behance.js', {
  galleryId(url) { const m = String(url || '').match(/behance\.net\/gallery\/(\d+)/); return m ? m[1] : ''; },
  async list() {
    return { items: [
      { id: '111', title: 'مشروع موجود', url: 'https://www.behance.net/gallery/111/existing' },
      { id: '222', title: 'مشروع جديد', url: 'https://www.behance.net/gallery/222/new' },
      { id: '333', title: 'مشروع بالمعرّف', url: 'https://www.behance.net/gallery/333/byid' }
    ] };
  }
});

stub('api/_lib/github.js', {
  editConflict() { return { message: 'النسخة اتغيرت، حدّث الصفحة.' }; },
  dataJsContent() { return 'module.exports = {};\n'; },
  async commitFiles(opts) { calls.commitFiles++; calls.lastCommit = opts; return { commit: 'commit-url', sha: 'new-sha', branch: 'admin/edits' }; },
  async openPR() { calls.openPR++; return { url: 'https://github.com/x/y/pull/1' }; }
});

const handler = require(path.join(ROOT, 'api/_lib/admin/behance.js'));

function fakeRes() {
  const res = { statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { this.body = JSON.parse(s); } };
  return res;
}
function call(payload) {
  calls.commitFiles = 0; calls.openPR = 0; calls.lastCommit = null;
  const res = fakeRes();
  return handler({ method: 'POST', headers: {}, body: payload }, res).then(() => res);
}

/* الموقع فيه مشروع واحد مربوط بجاليري 111 بالرابط، ومشروع تاني بيربط بالمعرّف 333 */
function resetData() {
  data = {
    version: 1,
    projects: [
      { title: { ar: 'موجود', en: 'existing' }, link: 'https://www.behance.net/gallery/111/existing', status: 'published' },
      { title: { ar: 'بالمعرف', en: 'byid' }, link: '', behanceId: '333', status: 'hidden' }
    ]
  };
}

(async () => {
  resetData();
  let res = await call({ version: HEAD, action: 'add', id: '111' });
  ok('مشروع موجود بالرابط بيترفض', () => {
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.ok, false);
    assert.ok(/موجود على الموقع/.test(res.body.message), res.body.message);
  });
  ok('الرفض مبيعملش كوميت ولا PR', () => {
    assert.equal(calls.commitFiles, 0);
    assert.equal(calls.openPR, 0);
  });

  res = await call({ version: HEAD, action: 'add', id: '333' });
  ok('مشروع موجود بالـbehanceId بيترفض', () => {
    assert.equal(res.statusCode, 409);
    assert.equal(calls.commitFiles, 0);
  });

  resetData();
  res = await call({ version: HEAD, action: 'add', id: '222' });
  ok('مشروع جديد بيتضاف كمسودة', () => {
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(calls.commitFiles, 1);
    assert.equal(calls.openPR, 1);
    const saved = JSON.parse(calls.lastCommit.files.find((f) => f.path === 'data.json').content);
    const added = saved.projects.filter((p) => /222/.test(p.link || ''));
    assert.equal(added.length, 1, 'لازم صف واحد للمشروع الجديد');
    assert.equal(added[0].status, 'hidden', 'الاستيراد مسودة مش نشر');
    assert.equal(added[0].link, 'https://www.behance.net/gallery/222/new');
    assert.equal(saved.projects.length, 3, 'مفيش صفوف ضايعة');
  });

  // الضغطة التانية بتحصل على النسخة اللي فيها المشروع بالفعل
  const savedAfterAdd = JSON.parse(calls.lastCommit.files.find((f) => f.path === 'data.json').content);
  data = savedAfterAdd;
  const again = await call({ version: HEAD, action: 'add', id: '222' });
  ok('الضغط مرتين مبيضيفش صف تاني', () => {
    assert.equal(again.statusCode, 409);
    assert.equal(calls.commitFiles, 0);
    const rows = data.projects.filter((p) => /222/.test(p.link || ''));
    assert.equal(rows.length, 1, 'مفيش تكرار');
  });

  resetData();
  res = await call({ version: 'stale', action: 'add', id: '222' });
  ok('نسخة قديمة بتترفض قبل أي كتابة', () => {
    assert.equal(res.statusCode, 409);
    assert.equal(calls.commitFiles, 0);
  });

  res = await call({ version: HEAD, action: 'add', id: '999' });
  ok('مشروع مش في قائمة بيهانس بيرجع 404', () => {
    assert.equal(res.statusCode, 404);
    assert.equal(calls.commitFiles, 0);
  });

  res = await call({ version: HEAD, action: 'hide', id: '222' });
  ok('إخفاء مشروع مش على الموقع بيرجع 409', () => {
    assert.equal(res.statusCode, 409);
    assert.equal(calls.commitFiles, 0);
  });

  res = await call({ version: HEAD, action: 'add', id: 'abc' });
  ok('معرّف مش رقمي بيترفض', () => {
    assert.equal(res.statusCode, 400);
    assert.equal(calls.commitFiles, 0);
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
