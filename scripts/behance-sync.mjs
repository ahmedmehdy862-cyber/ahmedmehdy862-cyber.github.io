#!/usr/bin/env node
/* بهانس — دمج قائمة المشاريع المقروءة بمتصفح حقيقي مع _behance/list.json.
   مفيش قراءة من السيرفر هنا: القارئ (Instinct / متصفح حقيقي) بيسلّم items في ملف،
   والسكربت ده بيعمل الدمج والفرق والكتابة بس. آمن بالتصميم:
   - لو مفيش عناصر أو الملف وحش: بيقف من غير ما يكتب حاجة (القائمة القديمة تفضل زي ما هي).
   - لو القائمة الجديدة نزلت للنص أو أقل: بيقف إلا لو --allow-shrink.
   - مبيلمسش data.json ولا أي حقل منسّق: العناصر المعروفة بتحتفظ بعنوانها وغلافها.
   الاستخدام:
     node scripts/behance-sync.mjs --items /tmp/behance-items.json [--commit] [--allow-shrink]
*/
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const LIST_PATH = path.join(ROOT, '_behance/list.json');
const LOG_PATH = path.join(ROOT, '_behance/sync-log.jsonl');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
}
const itemsPath = arg('items');
const allowShrink = Boolean(arg('allow-shrink', false));
const commit = Boolean(arg('commit', false));
const dryRun = Boolean(arg('dry-run', false));

function die(msg, code = 2) {
  console.error('FAIL: ' + msg);
  console.error('لم يتم تعديل _behance/list.json — القائمة السابقة زي ما هي.');
  process.exit(code);
}

if (!itemsPath || itemsPath === true) die('محتاج --items <file>');
let raw;
try { raw = fs.readFileSync(itemsPath, 'utf8'); } catch (e) { die('مش قادر أقرا ملف العناصر: ' + e.message); }
let parsed;
try { parsed = JSON.parse(raw); } catch (e) { die('ملف العناصر مش JSON صالح: ' + e.message); }
const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.items) ? parsed.items : null);
if (!incoming) die('ملف العناصر لازم يكون array أو {items:[...]}');
const profileViews = Number(parsed && parsed.profileViews);

const clean = [];
const seen = new Set();
for (const r of incoming) {
  const id = String(r && r.id != null ? r.id : '').trim();
  if (!/^\d+$/.test(id)) continue;
  const url = String(r.url || '').trim() || ('https://www.behance.net/gallery/' + id);
  if (!/behance\.net\/gallery\//.test(url)) continue;
  const title = String(r.title || '').trim();
  if (!title) continue;
  if (seen.has(id)) continue;
  seen.add(id);
  clean.push({
    id,
    slug: String(r.slug || url.split('/').pop() || ''),
    title,
    url,
    cover: String(r.cover || '').trim(),
    views: Number(r.views) || 0,
    appreciations: Number(r.appreciations) || 0
  });
}
if (!clean.length) die('مفيش عناصر صالحة في الملف — رفض الكتابة.');

let prev = { items: [] };
try { prev = JSON.parse(fs.readFileSync(LIST_PATH, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') die('_behance/list.json الحالي مش مقروء: ' + e.message); }
const prevItems = Array.isArray(prev.items) ? prev.items : [];

// فحص الاكتمال: قراءة ناقصة (نص الصفحة اتحمّل) لازم تفشل، مش تتقبل كأنها القائمة الجديدة.
const sumViews = clean.reduce((n, x) => n + (Number(x.views) || 0), 0);
if (!(profileViews > 0)) {
  die('محتاج profileViews في ملف العناصر — {"items":[…],"profileViews":731} — إجمالي «Project Views» اللي فوق في البروفايل؛ من غيره مفيش دليل إن القراءة كاملة.');
}
if (sumViews !== profileViews) {
  die('القراءة ناقصة: مجموع مشاهدات العناصر ' + sumViews + ' مش مطابق لإجمالي البروفايل ' + profileViews + '. افتح تاب جديد للبروفايل واقرا تاني.');
}
const MIN_KEEP = 0.75;
if (prevItems.length && clean.length < Math.ceil(prevItems.length * MIN_KEEP) && !allowShrink) {
  die('القائمة الجديدة فيها ' + clean.length + ' من ' + prevItems.length + ' — أقل من ٧٥٪ من القائمة السابقة، محتاج --allow-shrink لو ده مقصود.');
}

const prevById = new Map(prevItems.map((x) => [String(x.id), x]));
const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const added = [], renamed = [], refreshed = [];
const merged = [];

for (const item of clean) {
  const old = prevById.get(item.id);
  if (!old) {
    added.push({ id: item.id, title: item.title });
    merged.push({
      id: item.id,
      slug: item.slug,
      title: item.title,
      behanceTitle: item.title,
      url: item.url,
      cover: item.cover || '',
      views: item.views,
      appreciations: item.appreciations,
      firstSeen: now
    });
    continue;
  }
  // معروف: بنحافظ على العنوان والغلاف المنسّقين، وبنسجّل الفرق لو اختلف
  const out = Object.assign({}, old);
  out.slug = item.slug || old.slug;
  out.url = item.url || old.url;
  if (item.title && old.behanceTitle && item.title !== old.behanceTitle) {
    renamed.push({ id: item.id, from: old.behanceTitle, to: item.title, siteTitle: old.title });
  }
  if (item.title) out.behanceTitle = item.title;
  if (!out.cover && item.cover) out.cover = item.cover;
  if (Number(item.views) !== Number(old.views || 0) || Number(item.appreciations) !== Number(old.appreciations || 0)) {
    refreshed.push({ id: item.id, views: item.views, appreciations: item.appreciations });
  }
  out.views = item.views;
  out.appreciations = item.appreciations;
  out.lastSeen = now;
  if (out.missingSince) delete out.missingSince;
  merged.push(out);
}

const removed = [];
for (const old of prevItems) {
  if (seen.has(String(old.id))) continue;
  const kept = Object.assign({}, old, { missingSince: old.missingSince || now });
  merged.push(kept);
  if (!old.missingSince) removed.push({ id: old.id, title: old.title });
}

const next = {
  fetchedAt: now.slice(0, 10),
  fetchedAtIso: now,
  source: 'instinct-cloud-browser',
  count: merged.filter((x) => !x.missingSince).length,
  items: merged,
  lastDiff: { at: now, added, removed, renamed, refreshed: refreshed.length }
};

const summary = [
  'behance sync ' + now,
  '  items now: ' + next.count + ' (was ' + prevItems.length + ')',
  '  views: ' + sumViews + ' = profile ' + profileViews + ' (read complete)',
  '  added: ' + (added.length ? added.map((x) => x.id + ' ' + x.title).join(' | ') : 'none'),
  '  removed: ' + (removed.length ? removed.map((x) => x.id + ' ' + x.title).join(' | ') : 'none'),
  '  renamed: ' + (renamed.length ? renamed.map((x) => x.id + ': "' + x.from + '" -> "' + x.to + '"').join(' | ') : 'none')
].join('\n');
console.log(summary);

if (dryRun) { console.log('dry-run: مش هيكتب حاجة.'); process.exit(0); }

fs.writeFileSync(LIST_PATH, JSON.stringify(next, null, 2) + '\n');
fs.appendFileSync(LOG_PATH, JSON.stringify({ at: now, count: next.count, added, removed, renamed, refreshed: refreshed.length }) + '\n');
console.log('wrote ' + path.relative(ROOT, LIST_PATH) + ' and ' + path.relative(ROOT, LOG_PATH));

if (commit) {
  const msg = 'behance list refresh ' + next.fetchedAt + ' — ' + added.length + ' added, ' + removed.length + ' removed, ' + renamed.length + ' renamed';
  try {
    execFileSync('git', ['add', '_behance/list.json', '_behance/sync-log.jsonl'], { cwd: ROOT, stdio: 'inherit' });
    execFileSync('git', ['-c', 'user.name=Ahmed Mahdy', '-c', 'user.email=ahmedmehdy862@gmail.com', 'commit', '-m', msg], { cwd: ROOT, stdio: 'inherit' });
    console.log('committed: ' + msg);
  } catch (e) {
    die('الكتابة تمت لكن الكوميت فشل: ' + e.message, 3);
  }
}
