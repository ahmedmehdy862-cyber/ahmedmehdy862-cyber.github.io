'use strict';
/* بيهانس: مفيش API متاح للحسابات الجديدة، والقراءة من السيرفر بترجع 403.
   فالقائمة بتتقرأ بمتصفح حقيقي (Instinct) وتتخزن في الريبو في _behance/list.json.
   المهم: الاستيراد نسخة، مش ربط حي — أي تعديل بعد كده على بيهانس مش بيلمس الموقع. */
const { readJson, readFile } = require('./github');
const dataset = require('./dataset');

const LIST_PATH = process.env.BEHANCE_LIST_PATH || '_behance/list.json';
const LOG_PATH = process.env.BEHANCE_LOG_PATH || '_behance/sync-log.jsonl';
const HISTORY_MAX = 8;

function galleryId(url) {
  const m = String(url || '').match(/behance\.net\/gallery\/(\d+)/);
  return m ? m[1] : '';
}

function refs() {
  return [process.env.GITHUB_BACKUP_BRANCH || 'admin/backups', process.env.GITHUB_BASE_BRANCH || 'main'];
}

/* القائمة والسجل بيتقروا من فرع الباك أب، ولو مش موجودين هناك من الفرع الأساسي */
async function readRepoFile(pathname) {
  for (const ref of refs()) {
    try { return await readFile(pathname, ref); }
    catch (e) { if (e.status === 404) continue; throw e; }
  }
  return null;
}

function parseJson(text) {
  try { return JSON.parse(text || '{}') || {}; } catch (e) { return {}; }
}

const arr = (x) => (Array.isArray(x) ? x : []);

/* شكل موحّد للفرق: كل عنصر ليه id، والعنوان لو معروف */
function normalizeDiff(d) {
  const src = d && typeof d === 'object' ? d : {};
  const rows = (list, map) => arr(list).map(map).filter((x) => x.id);
  return {
    at: src.at || null,
    added: rows(src.added, (x) => ({ id: String((x && x.id) || ''), title: (x && (x.title || x.id)) || '' })),
    removed: rows(src.removed, (x) => ({ id: String((x && x.id) || ''), title: (x && (x.title || x.id)) || '' })),
    renamed: rows(src.renamed, (x) => ({ id: String((x && x.id) || ''), from: (x && x.from) || '', to: (x && x.to) || '', siteTitle: (x && x.siteTitle) || '' })),
    refreshed: Number(src.refreshed || 0)
  };
}

/* آخر التحديثات من سجل المزامنة، الأحدث الأول. السطور التالفة بتتخطى. */
async function history(limit) {
  const n = Math.min(Math.max(Number(limit) || HISTORY_MAX, 1), 50);
  const f = await readRepoFile(LOG_PATH);
  if (!f) return [];
  const lines = String(f.content || '').split('\n').filter((l) => l.trim());
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < n; i--) {
    let row;
    try { row = JSON.parse(lines[i]); } catch (e) { continue; }
    if (!row || typeof row !== 'object') continue;
    const d = normalizeDiff(row);
    out.push({ at: d.at, count: Number(row.count || 0), added: d.added.length, removed: d.removed.length, renamed: d.renamed.length, refreshed: d.refreshed });
  }
  return out;
}

async function list() {
  const file = await readRepoFile(LIST_PATH);
  const parsed = file ? parseJson(file.content) : {};
  const rows = arr(parsed.items);
  const fetchedAt = parsed.fetchedAt || null;

  const { data } = await dataset.load();
  /* rawProjects مش projects: projects() بيشيل link، ومن غيره كل مشروع بيطلع "مش على الموقع" */
  const site = dataset.rawProjects(data);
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
      missingSince: r.missingSince || null,
      lastSeen: r.lastSeen || null,
      siteStatus: onSite ? onSite.status : null,
      siteId: onSite ? onSite.id : null
    };
  });

  return {
    fetchedAt: fetchedAt,
    fetchedAtIso: parsed.fetchedAtIso || null,
    connected: rows.length > 0,
    items: merged,
    onSite: merged.filter((x) => x.onSite).length,
    offSite: merged.filter((x) => !x.onSite).length,
    lastDiff: normalizeDiff(parsed.lastDiff),
    history: await history(),
    note: rows.length ? null : 'مفيش قائمة محفوظة لسه. التحديث بيتم بقراءة صفحة بيهانس بمتصفح (مفيش API للحسابات الجديدة).'
  };
}

module.exports = { list, history, normalizeDiff, galleryId, LIST_PATH, LOG_PATH };
