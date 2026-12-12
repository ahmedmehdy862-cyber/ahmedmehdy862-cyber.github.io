'use strict';
/* محتوى الموقع: قراءة كل data.json وكتابة أي قسم منه على فرع المراجعة. */
const { requireSession } = require('../guard');
const { send, fail, body } = require('../http');
const dataset = require('../dataset');
const gh = require('../github');
const { commitFiles, openPR, dataJsContent } = gh;

const ALLOWED = ['profile', 'stats', 'skills', 'services', 'sections', 'sectionOrder', 'theme', 'layout', 'features', 'contactNote', 'site', 'photoUrl'];
const GH_MSG = 'الحفظ محتاج GITHUB_TOKEN و GITHUB_REPO متظبطين على السيرفر. الخطوة دي لسه مفتوحة.';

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
    return send(res, 200, { ok: true, data: data, version: head });
  }
  if (req.method !== 'PATCH') return fail(res, 405, 'GET أو PATCH.');

  const b = body(req);
  const patch = b.patch || {};
  const keys = Object.keys(patch).filter(function (k) { return ALLOWED.indexOf(k) >= 0; });
  if (!keys.length) return fail(res, 400, 'مفيش أقسام معروفة في الطلب.');

  const snapshot = await loadData(res); if (!snapshot) return;
  const { data, head } = snapshot;
  if (b.version !== head) return fail(res, 409, gh.editConflict().message);
  keys.forEach(function (k) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) data[k] = Object.assign({}, data[k] || {}, v);
    else data[k] = v;
  });

  let commit;
  try {
    commit = await commitFiles({
      expectedHead: head, files: [{ path: dataset.DATA_PATH, content: JSON.stringify(data, null, 2) }, { path: 'data.js', content: dataJsContent(data) }],
      message: 'admin: edit ' + keys.join(', ')
    });
  } catch (e) {
    if (e.status === 409) return fail(res, 409, gh.editConflict().message);
    return fail(res, e.code === 'GH_NOT_CONFIGURED' ? 503 : (e.status === 403 ? 403 : 500),
      e.code === 'GH_NOT_CONFIGURED' ? GH_MSG
      : (e.status === 403 ? 'التوكن بيقرا بس. محتاج صلاحية Contents: Read and write على الريبو.'
      : 'فشل الحفظ: ' + e.message));
  }
  const pr = await openPR({ title: 'تعديلات محتوى من لوحة التحكم', body: keys.join(', ') }).catch(function () { return { url: null }; });
  return send(res, 200, { ok: true, commit: commit.commit, branch: commit.branch, pr: pr.url, keys: keys });
};
