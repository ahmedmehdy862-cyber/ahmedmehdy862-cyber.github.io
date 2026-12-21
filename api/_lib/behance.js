'use strict';
/* بيهانس: مفيش API متاح للحسابات الجديدة، والقراءة من السيرفر بترجع 403.
   فالقائمة بتتقرأ بمتصفح حقيقي (Instinct) وتتخزن في الريبو في _behance/list.json.
   المهم: الاستيراد نسخة، مش ربط حي — أي تعديل بعد كده على بيهانس مش بيلمس الموقع. */
const { readJson, readFile } = require('./github');
const dataset = require('./dataset');

const LIST_PATH = process.env.BEHANCE_LIST_PATH || '_behance/list.json';

function galleryId(url) {
  const m = String(url || '').match(/behance\.net\/gallery\/(\d+)/);
  return m ? m[1] : '';
}

async function list() {
  let rows = [];
  let fetchedAt = null;
  // القائمة بتتقرا من فرع الباك أب، ولو مش موجودة هناك بنقراها من الفرع الأساسي
  // (scripts/behance-sync.mjs بيكتبها على main).
  const refs = [process.env.GITHUB_BACKUP_BRANCH || 'admin/backups', process.env.GITHUB_BASE_BRANCH || 'main'];
  for (const ref of refs) {
    try {
      const f = await readFile(LIST_PATH, ref);
      const parsed = JSON.parse(f.content || '{}');
      rows = Array.isArray(parsed.items) ? parsed.items : [];
      fetchedAt = parsed.fetchedAt || null;
      break;
    } catch (e) {
      if (e.status === 404) continue;
      throw e;
    }
  }

  const { data } = await dataset.load();
  const site = dataset.projects(data).items;
  const byId = {};
  site.forEach((p) => { const id = galleryId(p.link || p.behanceId || ''); if (id) byId[id] = p; });

  const merged = rows.map((r) => {
    const onSite = byId[String(r.id)];
    return {
      id: String(r.id),
      title: r.title || r.slug || ('مشروع ' + r.id),
      url: r.url || ('https://www.behance.net/gallery/' + r.id),
      cover: r.cover || '',
      views: r.views || 0,
      appreciations: r.appreciations || 0,
      onSite: Boolean(onSite),
      missing: Boolean(r.missingSince),
      siteStatus: onSite ? onSite.status : null,
      siteId: onSite ? onSite.id : null
    };
  });

  return {
    fetchedAt: fetchedAt,
    connected: rows.length > 0,
    items: merged,
    onSite: merged.filter((x) => x.onSite).length,
    offSite: merged.filter((x) => !x.onSite).length,
    note: rows.length ? null : 'مفيش قائمة محفوظة لسه. التحديث بيتم بقراءة صفحة بيهانس بمتصفح (مفيش API للحسابات الجديدة).'
  };
}

module.exports = { list, galleryId, LIST_PATH };
