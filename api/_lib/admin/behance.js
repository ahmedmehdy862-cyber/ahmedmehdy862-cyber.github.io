'use strict';
/* إضافة مشروع من بيهانس كمسودة، أو شيله من الموقع.
   مفيش نشر تلقائي: الإضافة بتحط status=hidden، والنشر قراره هو. */
const { requireSession } = require('../guard');
const { send, fail, body } = require('../http');
const dataset = require('../dataset');
const behance = require('../behance');
const gh = require('../github');
const { commitFiles, openPR } = gh;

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
    const data = await behance.list();
    return send(res, 200, Object.assign({ ok: true }, data));
  }
  if (req.method !== 'POST') return fail(res, 405, 'GET أو POST.');

  const b = body(req);
  const action = String(b.action || '');
  const id = String(b.id || '');
  if (!/^\d+$/.test(id)) return fail(res, 400, 'مشروع بيهانس غير معروف.');
  if (['add', 'hide'].indexOf(action) < 0) return fail(res, 400, 'إجراء غير معروف.');

  const listData = await behance.list();
  const row = listData.items.filter((x) => x.id === id)[0];
  if (!row) return fail(res, 404, 'المشروع مش في قائمة بيهانس المحفوظة.');

  const snapshot = await loadData(res); if (!snapshot) return;
  const { data, head } = snapshot;
  if (b.version !== head) return fail(res, 409, gh.editConflict().message);
  data.projects = Array.isArray(data.projects) ? data.projects : [];
  /* الحماية من التكرار: نقارن رقم جاليري بيهانس في الرابط أو في behanceId.
     الإضافة idempotent: لو المشروع موجود (منشور أو مسودة) بنرفض من غير ما نكتب حاجة. */
  const siteIdx = data.projects.findIndex((p) => {
    const gid = behance.galleryId(p.link || '') || String(p.behanceId || '');
    return gid !== '' && gid === id;
  });

  let message;
  if (action === 'add') {
    if (siteIdx >= 0) return fail(res, 409, 'المشروع ده موجود على الموقع بالفعل — مفيش حاجة اتضافت.');
    data.projects.push({
      title: { ar: row.title, en: row.title },
      category: 'social',
      categoryLabel: { ar: 'سوشيال ميديا', en: 'Social Media' },
      description: { ar: '', en: '' },
      image: row.cover || '',
      ratio: 808 / 632,
      tags: [],
      year: new Date().getFullYear(),
      stats: { views: 0, likes: 0 },
      link: row.url,
      tools: { ar: '', en: '' },
      featured: false,
      status: 'hidden'
    });
    message = 'admin: import behance ' + id + ' as draft';
  } else {
    if (siteIdx < 0) return fail(res, 409, 'المشروع مش على الموقع.');
    data.projects[siteIdx].status = 'hidden';
    message = 'admin: hide project from behance ' + id;
  }

  let commit;
  try {
    commit = await commitFiles({ expectedHead: head, files: [{ path: dataset.DATA_PATH, content: JSON.stringify(data, null, 2) }, { path: 'data.js', content: gh.dataJsContent(data) }], message: message });
  } catch (e) {
    if (e.status === 409) return fail(res, 409, gh.editConflict().message);
    return fail(res, e.code === 'GH_NOT_CONFIGURED' ? 503 : (e.status === 403 ? 403 : 500),
      e.code === 'GH_NOT_CONFIGURED' ? 'الخطوة دي محتاجة GITHUB_TOKEN و GITHUB_REPO متظبطين على السيرفر.'
      : (e.status === 403 ? 'التوكن بيقرا بس. محتاج صلاحية Contents: Read and write على الريبو.'
      : 'فشل: ' + e.message));
  }
  const pr = await openPR({ title: 'تعديلات مشاريع من لوحة التحكم' }).catch(() => ({ url: null }));
  return send(res, 200, { ok: true, commit: commit.commit, pr: pr.url });
};
