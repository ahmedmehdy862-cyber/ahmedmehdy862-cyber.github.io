'use strict';
/* قراءة data.json (نفس الملف اللي الموقع بيقراه) وتطبيع حقوله.
   المخطط الحقيقي: projects[].title {ar,en} · categoryLabel {ar,en} · year · status(published|hidden) · featured · stats.views
                  seo: title / description / titleEn / descriptionEn / ogImage */
const { readJson, editHead } = require('./github');

const DATA_PATH = process.env.DATA_PATH || 'data.json';

function loc(v) {
  if (v && typeof v === 'object') return v.ar || v.en || '';
  return v == null ? '' : String(v);
}

async function load(ref) {
  const { data, sha } = await readJson(DATA_PATH, ref);
  return { data: data || {}, sha: sha };
}

async function loadEdit() {
  const head = await editHead();
  return Object.assign(await load(head), { head: head });
}

function projects(data) {
  const arr = Array.isArray(data.projects) ? data.projects : [];
  const items = arr.map((p, i) => ({
    id: 'p' + i,
    title: loc(p.title),
    category: loc(p.categoryLabel) || loc(p.category),
    categoryKey: typeof p.category === 'string' ? p.category : '',
    year: p.year || '',
    status: p.status === 'published' ? 'published' : 'hidden',
    featured: Boolean(p.featured),
    image: p.image || '',
    views: Number((p.stats && p.stats.views) || 0)
  }));
  return {
    items: items,
    published: items.filter((x) => x.status === 'published').length,
    hidden: items.filter((x) => x.status !== 'published').length
  };
}

function rawProjects(data) {
  var arr = Array.isArray(data.projects) ? data.projects : [];
  return arr.map(function (p, i) { var o = Object.assign({}, p); o._id = 'p' + i; return o; });
}

function topProjects(data, n) {
  const p = projects(data).items.slice().sort((a, b) => b.views - a.views);
  return p.slice(0, n || 4).map((x) => ({ name: x.title, views: x.views }));
}

function seoFields(data) {
  const s = data.seo || {};
  const spec = [
    ['title', 'العنوان — عربي', 60],
    ['description', 'الوصف — عربي', 160],
    ['titleEn', 'العنوان — إنجليزي', 60],
    ['descriptionEn', 'الوصف — إنجليزي', 160]
  ];
  const out = spec.map(function (row) {
    const key = row[0], label = row[1], max = row[2];
    const val = String(s[key] || '');
    const len = val.length;
    const state = len === 0 ? 'bad' : (len > max ? 'warn' : 'ok');
    const note = state === 'ok' ? 'تمام' : (len === 0 ? 'فاضي' : 'أطول من ' + max + ' حرف');
    return { key: key, label: label, len: len, max: max, state: state, note: note };
  });
  out.push({
    key: 'ogImage',
    label: 'صورة المشاركة',
    len: String(s.ogImage || '').length,
    max: 0,
    state: s.ogImage ? 'ok' : 'bad',
    note: s.ogImage ? String(s.ogImage) : 'مفيش صورة — اللينك بيطلع من غير صورة'
  });
  return out;
}

function issues(data) {
  const list = [];
  seoFields(data).forEach(function (f) { if (f.state !== 'ok') list.push(f.label + ': ' + f.note); });
  const p = projects(data);
  if (p.hidden > 0) list.push(p.hidden + ' مشروع مخفي مش في الصفحة ولا في الـschema');
  const place = (data.profile && data.profile.location && loc(data.profile.location)) || '';
  if (place && place.replace(/\s/g, '').length <= 6) list.push('بيانات المكان «' + place + '» مش مدينة');
  return list.slice(0, 4);
}

module.exports = { DATA_PATH, loc, load, loadEdit, projects, rawProjects, topProjects, seoFields, issues };
