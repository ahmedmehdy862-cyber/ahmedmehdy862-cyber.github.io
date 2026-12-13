// Pre-render SEO blocks (JSON-LD + noscript list) into index.html, and generate /en/index.html.
// Usage: node build.mjs && (serve the folder on 127.0.0.1:8099) && node prerender.mjs
// Needs puppeteer-core + a Chrome at CHROME (default /usr/bin/google-chrome).
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
const site = 'https://ahmedmahdyportofolio.vercel.app/';
const OG_EN = site + 'assets/og-image-en.png';
const OG_ALT_EN = 'Ahmed Mahdy — Graphic Designer, Social Media & Visual Identity';
const d = JSON.parse(fs.readFileSync('data.json', 'utf8'));
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
const pg = await b.newPage();
await pg.goto('http://127.0.0.1:8099/', { waitUntil: 'networkidle2' });
const get = (lang) => pg.evaluate((d, lang) => {
  document.documentElement.setAttribute('data-force-lang', lang === 'en' ? 'en' : '');
  return { ld: JSON.stringify(SiteControls.buildStructuredData(d, lang)).replace(/</g, '\\u003c'), fb: SiteControls.buildStaticFallback(d, lang) };
}, d, lang);
const ar = await get('ar'), en = await get('en');
await b.close();
const swap = (h, r) => h
  .replace(/(<script type="application\/ld\+json" id="ldSeo">)[\s\S]*?(<\/script>)/, (m, a, c) => a + r.ld + c)
  .replace(/<!--seo-static:start-->[\s\S]*?<!--seo-static:end-->/, () => '<!--seo-static:start-->' + r.fb + '<!--seo-static:end-->');
const hreflang = `<link rel="alternate" hreflang="ar" href="${site}">\n    <link rel="alternate" hreflang="en" href="${site}en/">\n    <link rel="alternate" hreflang="x-default" href="${site}">`;
let h = fs.readFileSync('index.html', 'utf8');
h = h.replace(/<link rel="alternate" hreflang="[^"]+" href="[^"]+">\s*/g, '').replace(/(<link rel="canonical"[^>]*>\s*)/, `$1${hreflang}\n    `);
h = swap(h, ar);
fs.writeFileSync('index.html', h);

const s = d.seo, p = d.profile, esc = (x) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
let e = h;
e = e.replace('<html lang="ar" dir="rtl" data-theme="mix">', '<html lang="en" dir="ltr" data-theme="mix" data-force-lang="en">')
  .replace(/<title>[^<]*<\/title>/, `<title>${esc(s.titleEn)}</title>`)
  .replace(/(<link rel="canonical" href=")[^"]*"/, `$1${site}en/"`)
  .replace(/(<meta name="description" id="metaDescription" content=")[^"]*"/, `$1${esc(s.descriptionEn)}"`)
  .replace(/(<meta name="keywords" id="metaKeywords" content=")[^"]*"/, `$1${esc(s.keywordsEn)}"`)
  .replace(/(<meta property="og:title" id="ogTitle" content=")[^"]*"/, `$1${esc(s.titleEn)}"`)
  .replace(/(<meta property="og:description" id="ogDesc" content=")[^"]*"/, `$1${esc(s.descriptionEn)}"`)
  .replace(/(<meta name="twitter:title" id="twTitle" content=")[^"]*"/, `$1${esc(s.titleEn)}"`)
  .replace(/(<meta name="twitter:description" id="twDesc" content=")[^"]*"/, `$1${esc(s.descriptionEn)}"`)
  .replace(/(<meta property="og:url" content=")[^"]*"/, `$1${site}en/"`)
  .replace(/(<meta property="og:image" id="ogImage" content=")[^"]*"/, `$1${OG_EN}"`)
  .replace(/(<meta property="og:image:secure_url" content=")[^"]*"/, `$1${OG_EN}"`)
  .replace(/(<meta name="twitter:image" id="twImage" content=")[^"]*"/, `$1${OG_EN}"`)
  .replace(/(<meta property="og:image:alt" content=")[^"]*"/, `$1${esc(OG_ALT_EN)}"`)
  .replace(/(<meta name="twitter:image:alt" content=")[^"]*"/, `$1${esc(OG_ALT_EN)}"`)
  .replace('content="ar_AR"', 'content="en_US"').replace('<meta property="og:locale:alternate" content="en_US">', '<meta property="og:locale:alternate" content="ar_AR">')
  .replace(/(id="heroName">)[^<]*</, `$1${esc(p.name.en)}<`)
  .replace(/(id="heroRole">)[^<]*</, `$1${esc(p.role.en)}<`);
e = swap(e, en);
fs.mkdirSync('en', { recursive: true });
fs.writeFileSync('en/index.html', e);
console.log('ar ld', ar.ld.length, 'en ld', en.ld.length, 'en html', e.length);
