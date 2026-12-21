'use strict';
/* اختبارات شاشة بيهانس في اللوحة: الفرق الأسبوعي، سجل المزامنة، وآخر مشاهدة لكل مشروع.
   بتشتغل: node scripts/behance-panel-test.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '  → ' + (e && e.message)); }
}

/* ---------- شبكة GitHub وهمية بتقرا من الديسك ---------- */
const github = {
  async readFile(p) {
    const abs = path.isAbsolute(p) ? p : path.join(ROOT, p);
    if (!fs.existsSync(abs)) { const e = new Error('not found'); e.status = 404; throw e; }
    return { content: fs.readFileSync(abs, 'utf8'), sha: 'stub' };
  },
  async readJson(p) { return { data: JSON.parse((await github.readFile(p)).content), sha: 'stub' }; }
};
const ghSlot = require.resolve('../api/_lib/github');
require.cache[ghSlot] = { id: ghSlot, loaded: true, exports: github };

const listFile = JSON.parse(fs.readFileSync(path.join(ROOT, '_behance/list.json'), 'utf8'));

/* ---------- 1. القائمة الحقيقية ---------- */
async function realList() {
  const behance = require('../api/_lib/behance');
  const out = await behance.list();

  ok('بيقرا القائمة المحفوظة', () => {
    assert.equal(out.connected, true);
    assert.equal(out.fetchedAt, listFile.fetchedAt);
    assert.equal(out.items.length, listFile.items.length);
  });

  ok('مفيش مشروع ضايع أو مكرر', () => {
    const ids = out.items.map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids.slice().sort(), listFile.items.map((r) => String(r.id)).sort());
  });

  ok('كل صف فيه الحقول القديمة والجديدة', () => {
    for (const it of out.items) {
      for (const k of ['id', 'title', 'url', 'cover', 'views', 'appreciations', 'onSite', 'missing', 'missingSince', 'lastSeen', 'siteStatus', 'siteId']) {
        assert.ok(Object.prototype.hasOwnProperty.call(it, k), 'ناقص ' + k);
      }
    }
  });

  ok('onSite + offSite = عدد المشاريع', () => {
    assert.equal(out.onSite + out.offSite, out.items.length);
    assert.equal(out.onSite, out.items.filter((x) => x.onSite).length);
  });

  ok('الفرق الأسبوعي موجود وبشكل صالح', () => {
    assert.ok(out.lastDiff && typeof out.lastDiff === 'object');
    for (const k of ['added', 'removed', 'renamed']) assert.ok(Array.isArray(out.lastDiff[k]), k);
    assert.equal(typeof out.lastDiff.refreshed, 'number');
  });

  ok('سجل المزامنة الأحدث الأول وبحد أقصى ٨', () => {
    assert.ok(Array.isArray(out.history));
    assert.ok(out.history.length > 0 && out.history.length <= 8);
    for (const row of out.history) {
      assert.ok(row.at, 'كل صف ليه وقت');
      for (const k of ['count', 'added', 'removed', 'renamed', 'refreshed']) assert.equal(typeof row[k], 'number', k);
    }
    const times = out.history.map((r) => String(r.at));
    assert.deepEqual(times, times.slice().sort().reverse());
  });

  ok('اللقطة المدمجة في اللوحة مطابقة للـAPI', () => {
    const src = fs.readFileSync(path.join(ROOT, 'ui/private/admin.js'), 'utf8');
    const m = src.match(/^(\s*)behance: (\{.*\}),?$/m);
    assert.ok(m, 'مفيش كتلة behance في admin.js');
    const baked = JSON.parse(m[2]);
    assert.equal(baked.items.length, out.items.length);
    assert.equal(baked.onSite, out.onSite);
    assert.equal(baked.offSite, out.offSite);
    assert.equal(baked.lastDiff.at, out.lastDiff.at);
    assert.equal((baked.history || []).length, out.history.length);
    const byId = new Map(baked.items.map((x) => [x.id, x]));
    for (const it of out.items) {
      const b = byId.get(it.id);
      assert.ok(b, 'مشروع ناقص في اللقطة: ' + it.id);
      assert.equal(b.lastSeen || null, it.lastSeen);
      assert.equal(b.missingSince || null, it.missingSince);
      assert.equal(b.onSite, it.onSite);
    }
  });
}

/* ---------- 2. بيانات فيها اختفاء وتغيير اسم وسطر تالف ---------- */
async function fixtures() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'behance-'));
  const listPath = path.join(dir, 'list.json');
  const logPath = path.join(dir, 'log.jsonl');
  fs.writeFileSync(listPath, JSON.stringify({
    fetchedAt: '2026-12-20',
    items: [
      { id: '111', title: 'مشروع جديد', url: 'https://www.behance.net/gallery/111/new', lastSeen: '2026-12-20T10:00:00Z' },
      { id: '222', title: 'مشروع قديم', url: 'https://www.behance.net/gallery/222/old', lastSeen: '2026-12-13T10:00:00Z', missingSince: '2026-12-20T10:00:00Z' }
    ],
    lastDiff: {
      at: '2026-12-20T10:00:00Z',
      added: [{ id: '111', title: 'مشروع جديد' }, { title: 'بدون رقم' }],
      removed: [{ id: '222', title: 'مشروع قديم' }],
      renamed: [{ id: '111', from: 'اسم قديم', to: 'مشروع جديد', siteTitle: 'اسم الموقع' }],
      refreshed: 1
    }
  }));
  fs.writeFileSync(logPath, [
    JSON.stringify({ at: '2026-12-13T10:00:00Z', count: 1, added: [], removed: [], renamed: [], refreshed: 1 }),
    '{"at": "تالف", broken',
    JSON.stringify({ at: '2026-12-20T10:00:00Z', count: 2, added: [{ id: '111', title: 'x' }], removed: [], renamed: [], refreshed: 0 })
  ].join('\n') + '\n');

  process.env.BEHANCE_LIST_PATH = listPath;
  process.env.BEHANCE_LOG_PATH = logPath;
  delete require.cache[require.resolve('../api/_lib/behance')];
  const behance = require('../api/_lib/behance');
  const out = await behance.list();

  ok('المشروع المختفي معروف ومعلّم', () => {
    const gone = out.items.find((x) => x.id === '222');
    assert.equal(gone.missing, true);
    assert.equal(gone.missingSince, '2026-12-20T10:00:00Z');
    assert.equal(gone.lastSeen, '2026-12-13T10:00:00Z');
  });

  ok('الفرق بيسيب العناصر اللي ليها رقم بس', () => {
    assert.equal(out.lastDiff.added.length, 1);
    assert.equal(out.lastDiff.added[0].id, '111');
    assert.equal(out.lastDiff.removed.length, 1);
    assert.equal(out.lastDiff.renamed[0].from, 'اسم قديم');
    assert.equal(out.lastDiff.renamed[0].siteTitle, 'اسم الموقع');
  });

  ok('السطر التالف في السجل بيتخطى', () => {
    assert.equal(out.history.length, 2);
    assert.equal(out.history[0].at, '2026-12-20T10:00:00Z');
    assert.equal(out.history[0].added, 1);
    assert.equal(out.history[1].refreshed, 1);
  });

  const one = await behance.history(1);
  ok('limit بيتحكم في طول السجل', () => assert.equal(one.length, 1));

  ok('مشروع مش على الموقع بيتعدّ offSite', () => {
    assert.equal(out.offSite, 2);
    assert.equal(out.onSite, 0);
  });

  process.env.BEHANCE_LIST_PATH = path.join(dir, 'missing.json');
  delete require.cache[require.resolve('../api/_lib/behance')];
  const empty = await require('../api/_lib/behance').list();
  ok('ملف مش موجود مبيوقعش القراءة', () => {
    assert.equal(empty.connected, false);
    assert.equal(empty.items.length, 0);
    assert.equal(empty.lastDiff.added.length, 0);
    assert.ok(empty.note);
  });
}

(async () => {
  await realList();
  await fixtures();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
