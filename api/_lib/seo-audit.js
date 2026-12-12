'use strict';
/* تدقيق SEO حقيقي على الموقع الحي — مفيش أرقام مخترعة:
   بيقرأ الصفحات والـsitemap والـrobots وبيطلع قائمة اللي ناقص. */

function site() { return String(process.env.SITE_URL || 'https://ahmedmahdyportofolio.vercel.app').replace(/\/$/, ''); }

async function get(url, asText) {
  const t = setTimeout(() => {}, 1);
  try {
    const r = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'portfolio-admin-seo/1.0' } });
    const text = await r.text();
    return { ok: r.ok, status: r.status, text: text, bytes: Buffer.byteLength(text, 'utf8'), url: r.url };
  } catch (e) {
    return { ok: false, status: 0, text: '', bytes: 0, error: String(e.message || e) };
  } finally { clearTimeout(t); }
}

function pick(html, re) { const m = html.match(re); return m ? m[1] : null; }
function count(html, re) { const m = html.match(re); return m ? m.length : 0; }
function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }

function parsePage(path, html) {
  const title = stripTags(pick(html, /<title[^>]*>([\s\S]*?)<\/title>/i) || '');
  const desc = pick(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
    || pick(html, /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) || '';
  const canonical = pick(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const ogImage = pick(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const ogTitle = pick(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  const twitter = pick(html, /<meta[^>]+name=["']twitter:card["'][^>]+content=["']([^"']+)["']/i);
  const lang = pick(html, /<html[^>]+lang=["']([^"']+)["']/i);
  const h1 = count(html, /<h1[\s>]/gi);
  const imgs = count(html, /<img[\s>]/gi);
  const alts = count(html, /<img[^>]+alt=["'][^"']+["']/gi);
  const ld = (html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || []);
  const ldTypes = [];
  ld.forEach((block) => {
    const inner = block.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, '');
    try {
      const j = JSON.parse(inner);
      const arr = Array.isArray(j) ? j : (j['@graph'] || [j]);
      arr.forEach((o) => { if (o && o['@type']) ldTypes.push(String(o['@type'])); });
    } catch (e) { /* JSON-LD مكسور */ }
  });
  const hreflang = (html.match(/<link[^>]+hreflang=["']([^"']+)["']/gi) || []).length;
  return { path: path, title: title, titleLen: title.length, desc: desc, descLen: desc.length, canonical: canonical,
    ogImage: ogImage, ogTitle: ogTitle, twitter: twitter, lang: lang, h1: h1, imgs: imgs, alts: alts,
    ldTypes: Array.from(new Set(ldTypes)), hreflang: hreflang, bytes: Buffer.byteLength(html, 'utf8') };
}

function auditFrom(pages, sitemap, robots, llms) {
  const checks = [];
  const add = (label, ok, weight, detail) => checks.push({ label: label, state: ok ? 'ok' : 'warn', weight: weight, detail: detail || '' });

  const main = pages[0] || {};
  add('عنوان الصفحة الرئيسية (١٥–٦٠ حرف)', main.titleLen >= 15 && main.titleLen <= 60, 8, main.title);
  add('وصف الصفحة الرئيسية (٥٠–١٦٠ حرف)', main.descLen >= 50 && main.descLen <= 160, 8, main.descLen + ' حرف');
  add('canonical موجود', Boolean(main.canonical), 6, main.canonical || 'ناقص');
  add('صورة مشاركة (og:image)', Boolean(main.ogImage), 6, main.ogImage || 'ناقصة');
  add('بطاقة تويتر (twitter:card)', Boolean(main.twitter), 3, main.twitter || 'ناقصة');
  add('lang على <html>', Boolean(main.lang), 3, main.lang || 'ناقص');
  add('عنوان H1 واحد للصفحة', main.h1 === 1, 6, 'عدد H1: ' + main.h1);
  const missingAlt = Math.max(0, (main.imgs || 0) - (main.alts || 0));
  add('كل الصور ليها وصف بديل', missingAlt === 0, 8, missingAlt + ' صورة من غير alt');
  add('Schema (JSON-LD)', (main.ldTypes || []).length > 0, 8, (main.ldTypes || []).join(' · ') || 'مفيش');
  add('نسخة إنجليزية (hreflang)', (main.hreflang || 0) > 0, 5, String(main.hreflang || 0) + ' إشارة');
  add('sitemap.xml متاح', Boolean(sitemap && sitemap.ok), 8, sitemap && sitemap.ok ? sitemap.urls.length + ' رابط' : 'مش موجود');
  add('robots.txt بيشاور على الـsitemap', Boolean(robots && robots.ok && /sitemap\s*:/i.test(robots.text)), 5, '');
  add('llms.txt (محتوى للـAI)', Boolean(llms && llms.ok), 4, llms && llms.ok ? 'موجود' : 'مش موجود');
  const heavy = main.bytes > 250 * 1024;
  add('حجم صفحة HTML معقول', !heavy, 4, Math.round((main.bytes || 0) / 1024) + ' كيلو');

  const total = checks.reduce((s, c) => s + c.weight, 0);
  const got = checks.reduce((s, c) => s + (c.state === 'ok' ? c.weight : 0), 0);
  const score = Math.round(got / total * 100);

  const rows = pages.map((p) => {
    let state = 'ok', note = 'عنوان ووصف تمام';
    if (!p.title) { state = 'bad'; note = 'مفيش عنوان'; }
    else if (p.titleLen > 60) { state = 'warn'; note = 'العنوان أطول من ٦٠ حرف'; }
    else if (!p.desc) { state = 'bad'; note = 'مفيش وصف'; }
    else if (p.descLen < 50 || p.descLen > 160) { state = 'warn'; note = 'طول الوصف ' + p.descLen + ' حرف'; }
    return { path: p.path, title: p.title, len: p.titleLen, state: state, note: note };
  });

  return {
    score: score,
    checks: checks.map((c) => ({ label: c.label, state: c.state, detail: c.detail })),
    pages: rows,
    sitemapCount: sitemap && sitemap.urls ? sitemap.urls.length : 0,
    fetchedAt: new Date().toISOString()
  };
}

async function run() {
  const base = site();
  const paths = ['/', '/en/'];
  const [home, en, sm, rb, ll] = await Promise.all([
    get(base + '/'), get(base + '/en/'), get(base + '/sitemap.xml'), get(base + '/robots.txt'), get(base + '/llms.txt')
  ]);
  const pages = [];
  if (home.ok) pages.push(parsePage('/', home.text));
  if (en.ok) pages.push(parsePage('/en/', en.text));
  if (!pages.length) throw new Error('مش قادر أقرأ الموقع: ' + base);

  const sitemap = sm.ok ? { ok: true, urls: (sm.text.match(/<loc>/g) || []).length } : { ok: false, urls: [] };
  return auditFrom(pages, sitemap, rb, ll);
}

module.exports = { run, site };
