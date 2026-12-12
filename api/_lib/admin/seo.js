'use strict';
/* السيو: الحقول اللي هو بيعدلها + تدقيق حقيقي على الموقع الحي. */
const { requireSession } = require('../guard');
const { send, fail, body } = require('../http');
const { kv } = require('../store');
const dataset = require('../dataset');
const seoAudit = require('../seo-audit');
const gh = require('../github');
const { commitFile, commitFiles, openPR } = gh;
const seoHead = require('../seo-head');

const ALLOWED = ['title', 'description', 'titleEn', 'descriptionEn', 'keywords', 'keywordsEn', 'ogImage'];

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
    let auditRes = await kv.getJson('cache:seo').catch(function () { return null; });
    if (!auditRes) {
      try { auditRes = await seoAudit.run(); await kv.setJson('cache:seo', auditRes, 1800).catch(function () {}); }
      catch (e) { auditRes = null; }
    }
    const fields = dataset.seoFields(data);
    const sv = data.seo || {};
    return send(res, 200, {
      ok: true,
      score: auditRes ? auditRes.score : null,
      values: { title: sv.title || '', description: sv.description || '', titleEn: sv.titleEn || '',
        descriptionEn: sv.descriptionEn || '', keywords: sv.keywords || '', keywordsEn: sv.keywordsEn || '', ogImage: sv.ogImage || '' },
      fields: fields,
      checks: auditRes ? auditRes.checks : fields.filter(function (f) { return f.state !== 'ok'; }).map(function (f) { return { label: f.label + ': ' + f.note, state: f.state }; }),
      queries: [],
      fetchedAt: auditRes ? auditRes.fetchedAt : null
    });
  }
  if (req.method !== 'PATCH') return fail(res, 405, 'GET أو PATCH.');

  const b = body(req);
  const snapshot = await loadData(res); if (!snapshot) return;
  const { data, head } = snapshot;
  if (b.version !== head) return fail(res, 409, gh.editConflict().message);
  data.seo = data.seo || {};
  Object.keys(b.fields || {}).forEach(function (k) { if (ALLOWED.indexOf(k) >= 0) data.seo[k] = b.fields[k]; });
  let commit;
  try {
    const files = [{ path: dataset.DATA_PATH, content: JSON.stringify(data, null, 2) }, { path: 'data.js', content: gh.dataJsContent(data) }];
    const arPage = await gh.readFile('index.html', head);
    files.push({ path: 'index.html', content: seoHead.apply(arPage.content, data.seo || {}, 'ar') });
    const enPage = await gh.readFile('en/index.html', head);
    files.push({ path: 'en/index.html', content: seoHead.apply(enPage.content, data.seo || {}, 'en') });
    commit = await commitFiles({ expectedHead: head, files: files, message: 'admin: edit SEO fields + static head' });
  } catch (e) {
    if (e.status === 409) return fail(res, 409, gh.editConflict().message);
    return fail(res, e.code === 'GH_NOT_CONFIGURED' ? 503 : (e.status === 403 ? 403 : 500),
      e.code === 'GH_NOT_CONFIGURED' ? 'الحفظ محتاج GITHUB_TOKEN و GITHUB_REPO متظبطين على السيرفر. الخطوة دي لسه مفتوحة.'
      : (e.status === 403 ? 'التوكن بيقرا بس. محتاج صلاحية Contents: Read and write على الريبو عشان الحفظ يشتغل.'
      : 'فشل الحفظ: ' + e.message));
  }
  const pr = await openPR({ title: 'تعديل السيو من لوحة التحكم' }).catch(function () { return { url: null }; });
  await kv.del('cache:seo').catch(function () {});
  return send(res, 200, { ok: true, commit: commit.commit, pr: pr.url });
};
