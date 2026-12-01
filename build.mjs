// Build: minify + content-hash assets, then point index.html at them.
// Usage: npm i esbuild (once), then: node build.mjs
import { build } from 'esbuild';
import fs from 'node:fs';
import crypto from 'node:crypto';

const hash = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 10);
fs.mkdirSync('dist', { recursive: true });
for (const f of fs.readdirSync('dist')) fs.unlinkSync('dist/' + f);

// CSS: fonts + base + theme, Cairo/Tajawal mapped to the two self-hosted families
let css = ['fonts.css', 'src/styles.css', 'src/theme-mix.css', 'src/design.css'].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
css = css.replace(/'Cairo'/g, "'Almarai'").replace(/'Tajawal'/g, "'Almarai'");
fs.writeFileSync('/tmp/_all.css', css);
const cssOut = await build({ entryPoints: ['/tmp/_all.css'], minify: true, write: false, loader: { '.css': 'css' }, outfile: 'x.css' });
const cssBuf = cssOut.outputFiles[0].contents;
const cssName = `styles.${hash(cssBuf)}.css`;
fs.writeFileSync('dist/' + cssName, cssBuf);

// JS: admin first (core embeds its hashed URL)
const min = async (file) => (await build({ entryPoints: [file], minify: true, write: false, target: 'es2018', outfile: 'x.js' })).outputFiles[0].text;
const adminTxt = await min('src/admin.js');
const adminName = `admin.${hash(adminTxt)}.js`;
fs.writeFileSync('dist/' + adminName, adminTxt);
const webpMap = {};
for (const dir of ['assets/projects', 'assets']) for (const f of fs.readdirSync(dir)) { if (!/\.jpe?g$/i.test(f)) continue; const w = dir.replace('assets', 'assets/webp') + '/' + f.replace(/\.jpe?g$/i, '.webp'); if (fs.existsSync(w)) webpMap[dir + '/' + f] = w; }
const coreSrc = fs.readFileSync('src/core.js', 'utf8').replace('__ADMIN_SRC__', 'dist/' + adminName).replace('__WEBP_MAP__', JSON.stringify(webpMap));
fs.writeFileSync('/tmp/_core.js', coreSrc);
const coreTxt = await min('/tmp/_core.js');
const coreName = `core.${hash(coreTxt)}.js`;
fs.writeFileSync('dist/' + coreName, coreTxt);

// index.html: swap references
let html = fs.readFileSync('index.html', 'utf8');
html = html.replace(/(href|src)="(?:dist\/(?:styles|core)\.[0-9a-f]+\.(?:css|js)|styles\.css\?v=\d+|theme-mix\.css\?v=\d+|script\.js\?v=\d+)"/g, (m, a) => {
  if (m.includes('.css')) return `${a}="dist/${cssName}"`;
  return `${a}="dist/${coreName}"`;
});
// drop the duplicate theme stylesheet link if the combined file is already linked
const seen = new Set();
html = html.replace(/<link rel="stylesheet" href="dist\/styles\.[0-9a-f]+\.css">\s*/g, (m) => (seen.size ? '' : (seen.add(1), m)));
fs.writeFileSync('index.html', html);

// sitemap with image entries (from data.json)
const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
const site = 'https://ahmedmahdyportofolio.vercel.app/';
const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const imgs = (data.projects || []).filter((p) => (!p.status || p.status === 'published') && p.image && /^assets\//.test(p.image))
  .map((p) => `    <image:image><image:loc>${x(site + p.image)}</image:loc><image:title>${x((p.title && (p.title.ar || p.title.en)) || '')}</image:title></image:image>`).join('\n');
const today = new Date().toISOString().slice(0, 10);
const alt = `    <xhtml:link rel="alternate" hreflang="ar" href="${site}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${site}en/"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${site}"/>`;
fs.writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n  <url>\n    <loc>${site}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n${alt}\n${imgs}\n  </url>\n  <url>\n    <loc>${site}en/</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.9</priority>\n${alt}\n  </url>\n</urlset>\n`);
console.log({ cssName, adminName, coreName, css: cssBuf.length, admin: adminTxt.length, core: coreTxt.length });
