'use strict';
/* تعديل مشروع: بيتكتب في data.json على فرع الشغل + طلب مراجعة. مش على main. */
const { requireSession } = require('../guard');
const { send, fail, body } = require('../http');
const dataset = require('../dataset');
const gh = require('../github');
const { commitFiles, openPR } = gh;
const image = require('../project-image');

function commitError(res, e) {
  if (e.status === 409) return fail(res, 409, gh.editConflict().message);
  if (e.code === 'GH_NOT_CONFIGURED') return fail(res, 503, GH_MSG);
  if (e.status === 403) return fail(res, 403, 'التوكن محتاج صلاحية Contents: Read and write على الريبو.');
  return fail(res, 500, 'فشل الحفظ على فرع المراجعة.');
}
function saveReply(res, commit, pr, extra) {
  return send(res, 200, Object.assign({ ok: true, commit: commit.commit, branch: commit.branch, pr: pr.url }, extra));
}

const ALLOWED = ['title', 'category', 'categoryLabel', 'description', 'year', 'status', 'featured', 'image', 'tags', 'link', 'tools'];

const GH_MSG = 'الشاشة دي محتاجة GITHUB_TOKEN و GITHUB_REPO متظبطين على السيرفر. الخطوة دي لسه مفتوحة.';
async function loadData(res) {
  try { return await dataset.loadEdit(); }
  catch (e) {
    if (e && e.code === 'GH_NOT_CONFIGURED') { fail(res, 503, GH_MSG); return null; }
    fail(res, 500, 'مش قادر أقرا data.json: ' + (e && e.message ? e.message : e));
    return null;
  }
}


module.exports = async function handler(req, res) {
  const s = await requireSession(req, res);
  if (!s) return;

  if (req.method === 'GET') {
    const snapshot = await loadData(res); if (!snapshot) return;
    const { data, head } = snapshot;
    const p = dataset.projects(data);
    return send(res, 200, { ok: true, published: p.published, hidden: p.hidden, items: dataset.rawProjects(data), version: head });
  }
  if (req.method === 'POST') {
    const b = body(req);
    const action = String(b.action || '');
    const snapshot = await loadData(res); if (!snapshot) return;
    const { data, head } = snapshot;
    if (b.version !== head) return fail(res, 409, gh.editConflict().message);
    data.projects = Array.isArray(data.projects) ? data.projects : [];
    const arr = data.projects;
    const idxOf = function (id) { const m = /^p(\d+)$/.exec(String(id || '')); return m ? Number(m[1]) : -1; };
    let message = '';
    if (action === 'create') {
      arr.push({ title: { ar: 'مشروع جديد', en: 'New project' }, category: 'social',
        categoryLabel: { ar: 'سوشيال ميديا', en: 'Social Media' }, description: { ar: '', en: '' },
        image: '', tags: [], year: String(new Date().getFullYear()), tools: { ar: '', en: '' },
        link: '', featured: false, status: 'hidden', stats: { views: 0, likes: 0 } });
      message = 'admin: new project (draft)';
    } else if (action === 'duplicate') {
      const i = idxOf(b.id); if (i < 0 || !arr[i]) return fail(res, 404, 'المشروع مش موجود.');
      const copy = JSON.parse(JSON.stringify(arr[i]));
      copy.title = { ar: ((copy.title && copy.title.ar) || '') + ' (نسخة)', en: ((copy.title && copy.title.en) || '') + ' (copy)' };
      copy.status = 'hidden';
      arr.splice(i + 1, 0, copy);
      message = 'admin: duplicate project ' + b.id;
    } else if (action === 'delete') {
      const i = idxOf(b.id); if (i < 0 || !arr[i]) return fail(res, 404, 'المشروع مش موجود.');
      arr.splice(i, 1);
      message = 'admin: delete project ' + b.id;
    } else if (action === 'move') {
      const i = idxOf(b.id); if (i < 0 || !arr[i]) return fail(res, 404, 'المشروع مش موجود.');
      const to = b.dir === 'up' ? i - 1 : i + 1;
      if (to < 0 || to >= arr.length) return fail(res, 400, 'مش ممكن يتحرك أكتر من كده.');
      const moved = arr.splice(i, 1)[0];
      arr.splice(to, 0, moved);
      message = 'admin: reorder project ' + b.id + ' ' + b.dir;
    } else if (action === 'reorder') {
      /* الترتيب الجديد لازم يشمل كل المشاريع مرة واحدة بالظبط */
      const order = Array.isArray(b.order) ? b.order.map(String) : [];
      if (order.length !== arr.length) return fail(res, 400, 'الترتيب لازم يشمل كل المشاريع.');
      const seen = new Set();
      const next = [];
      for (const id of order) {
        const i = idxOf(id);
        if (i < 0 || !arr[i]) return fail(res, 400, 'مشروع مش معروف في الترتيب: ' + id);
        if (seen.has(id)) return fail(res, 400, 'مشروع مكرر في الترتيب: ' + id);
        seen.add(id);
        next.push(arr[i]);
      }
      data.projects = next;
      message = 'admin: reorder projects';
    } else {
      return fail(res, 400, 'إجراء غير معروف.');
    }
    let commit;
    try {
      commit = await commitFiles({ expectedHead: head, files: [{ path: dataset.DATA_PATH, content: JSON.stringify(data, null, 2) }, { path: 'data.js', content: gh.dataJsContent(data) }], message: message });
    } catch (e) { return commitError(res, e); }
    const pr = await openPR({ title: 'تعديلات مشاريع من لوحة التحكم', body: message }).catch(function () { return { url: null }; });
    return saveReply(res, commit, pr);
  }
  if (req.method !== 'PATCH') return fail(res, 405, 'GET أو PATCH أو POST.');

  const b = body(req);
  const id = String(b.id || '');
  if (!/^p\d+$/.test(id)) return fail(res, 400, 'مشروع غير معروف.');
  const idx = Number(id.slice(1));

  const snapshot = await loadData(res); if (!snapshot) return;
  const { data, head } = snapshot;
  if (b.version !== head) return fail(res, 409, gh.editConflict().message);
  const arr = Array.isArray(data.projects) ? data.projects : [];
  if (!arr[idx]) return fail(res, 404, 'المشروع مش موجود في data.json.');

  const patch = b.fields || {};
  let asset;
  if (Object.hasOwn(b, 'imageUpload')) {
    try { asset = await image.normalize(b.imageUpload); }
    catch (e) { return fail(res, e.status || 500, e.message); }
  }
  Object.keys(patch).forEach(function (k) { if (ALLOWED.indexOf(k) >= 0) arr[idx][k] = patch[k]; });
  if (asset) arr[idx].image = asset.path;
  const files = [{ path: dataset.DATA_PATH, content: JSON.stringify(data, null, 2) }, { path: 'data.js', content: gh.dataJsContent(data) }];
  if (asset) files.push(asset);
  let commit;
  try {
    commit = await commitFiles({ expectedHead: head, files, message: 'admin: edit project ' + id });
  } catch (e) { return commitError(res, e); }
  const pr = await openPR({ title: 'تعديل مشروع من لوحة التحكم', body: 'تعديل ' + id + ' من لوحة التحكم.' }).catch(function () { return { url: null }; });
  return saveReply(res, commit, pr, { image: arr[idx].image });
};
