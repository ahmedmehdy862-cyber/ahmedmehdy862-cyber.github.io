#!/usr/bin/env node
/* بيعيد بناء اللقطة المدمجة (DEMO_DATA) في لوحة التحكم من data.json + _behance/list.json.
   اللوحة نفسها بتقرا بيانات حقيقية من /api؛ اللقطة دي بتظهر مع ?demo=1 وبتفضل لازم تطابق الواقع.
   الاستخدام: node scripts/build-admin-demo.mjs */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ADMIN = path.join(ROOT, 'ui/private/admin.js');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
let list = { items: [] };
try { list = JSON.parse(fs.readFileSync(path.join(ROOT, '_behance/list.json'), 'utf8')); } catch (e) { /* القائمة اختيارية */ }

const galleryId = (u) => { const m = String(u || '').match(/behance\.net\/gallery\/(\d+)/); return m ? m[1] : ''; };
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const arNum = (n) => String(n).split('').map((c) => (/\d/.test(c) ? AR_DIGITS[+c] : c)).join('');

const projects = Array.isArray(data.projects) ? data.projects : [];
const published = projects.filter((p) => p.status === 'published');
const hidden = projects.filter((p) => p.status !== 'published');

const projectBlock = {
  branch: 'admin/edits',
  dirty: false,
  pending: 0,
  published: published.length,
  hidden: hidden.length,
  items: projects.map((p, i) => ({
    id: 'p' + i,
    title: (p.title && p.title.ar) || (p.title && p.title.en) || '',
    category: (p.categoryLabel && p.categoryLabel.ar) || p.category || '',
    year: String(p.year || ''),
    status: p.status === 'published' ? 'published' : 'hidden',
    featured: Boolean(p.featured),
    views: Number((p.stats && p.stats.views) || 0)
  }))
};

const byGallery = new Map();
for (const p of projects) { const id = galleryId(p.link); if (id) byGallery.set(id, p); }
const listItems = Array.isArray(list.items) ? list.items : [];
const normArr = (x) => (Array.isArray(x) ? x : []);
const normDiff = (d) => {
  const src = d && typeof d === 'object' ? d : {};
  const rows = (l, map) => normArr(l).map(map).filter((x) => x.id);
  return {
    at: src.at || null,
    added: rows(src.added, (x) => ({ id: String((x && x.id) || ''), title: (x && (x.title || x.id)) || '' })),
    removed: rows(src.removed, (x) => ({ id: String((x && x.id) || ''), title: (x && (x.title || x.id)) || '' })),
    renamed: rows(src.renamed, (x) => ({ id: String((x && x.id) || ''), from: (x && x.from) || '', to: (x && x.to) || '', siteTitle: (x && x.siteTitle) || '' })),
    refreshed: Number(src.refreshed || 0)
  };
};
let syncLog = '';
try { syncLog = fs.readFileSync(path.join(ROOT, '_behance/sync-log.jsonl'), 'utf8'); } catch (e) { /* السجل اختياري */ }
const history = syncLog.split('\n').filter((l) => l.trim()).slice(-8).reverse().map((l) => {
  let row;
  try { row = JSON.parse(l); } catch (e) { return null; }
  if (!row || typeof row !== 'object') return null;
  const d = normDiff(row);
  return { at: d.at, count: Number(row.count || 0), added: d.added.length, removed: d.removed.length, renamed: d.renamed.length, refreshed: d.refreshed };
}).filter(Boolean);

const behanceBlock = {
  fetchedAt: list.fetchedAt || null,
  connected: listItems.length > 0,
  items: listItems.map((r) => {
    const on = byGallery.get(String(r.id));
    return {
      id: String(r.id),
      title: r.title || r.slug || ('مشروع ' + r.id),
      url: r.url || ('https://www.behance.net/gallery/' + r.id),
      onSite: Boolean(on),
      siteStatus: on ? on.status : null,
      lastSeen: r.lastSeen || null,
      missingSince: r.missingSince || null
    };
  }),
  onSite: listItems.filter((r) => byGallery.has(String(r.id))).length,
  offSite: listItems.filter((r) => !byGallery.has(String(r.id))).length,
  lastDiff: normDiff(list.lastDiff),
  history: history
};
let src = fs.readFileSync(ADMIN, 'utf8');
const before = src;
let matched = 0;
src = src.replace(/^(\s*)projects: \{.*\},?$/m, (m, ind) => { matched++; return ind + 'projects: ' + JSON.stringify(projectBlock) + ','; });
src = src.replace(/^(\s*)behance: \{.*\},?$/m, (m, ind) => { matched++; return ind + 'behance: ' + JSON.stringify(behanceBlock) + ','; });
src = src.replace(/sub: '[\u0660-\u0669\d]+ مشاريع منشورة'/, (m) => { matched++; return "sub: '" + arNum(published.length) + " مشاريع منشورة'"; });

const summary = 'published=' + published.length + ' hidden=' + hidden.length + ' behance onSite=' + behanceBlock.onSite + ' offSite=' + behanceBlock.offSite + ' fetchedAt=' + behanceBlock.fetchedAt;
// عدم العثور على الكتل = خلل حقيقي في admin.js. عدم تغيّر النص = اللقطة مطابقة أصلاً، وده نجاح مش فشل.
if (matched < 3) { console.error('FAIL: لم يتم العثور على الكتل المتوقعة في ui/private/admin.js'); process.exit(2); }
if (src === before) { console.log('admin demo already up to date: ' + summary); process.exit(0); }
fs.writeFileSync(ADMIN, src);
console.log('admin demo rebuilt: ' + summary);
