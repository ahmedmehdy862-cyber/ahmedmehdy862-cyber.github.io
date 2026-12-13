'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { safeEqual } = require('./_lib/auth');
const enroll = require('./_lib/admin/enroll');
const { requireSession } = require('./_lib/guard');
const routes = {
  backup: require('./_lib/admin/backup'), behance: require('./_lib/admin/behance'),
  bootstrap: require('./_lib/admin/bootstrap'), content: require('./_lib/admin/content'),
  login: require('./_lib/admin/login'), logout: require('./_lib/admin/logout'),
  projects: require('./_lib/admin/projects'), security: require('./_lib/admin/security'),
  seo: require('./_lib/admin/seo'), session: require('./_lib/admin/session'),
  comments: require('./_lib/admin/comments'), metrics: require('./_lib/admin/metrics')
};
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2' };
const headers = {
  'cache-control': 'private, no-store, max-age=0', 'x-robots-tag': 'noindex, nofollow, noarchive, nosnippet',
  'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY'
};
function absent(res) { res.statusCode = 404; res.setHeader('content-type','text/plain; charset=utf-8'); res.end('Not found'); }
module.exports = async function handler(req, res) {
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  const token = process.env.ADMIN_PATH_TOKEN || '';
  if (!/^[a-f0-9]{48}$/.test(token) || !safeEqual(String(req.headers['x-portfolio-admin-gate'] || ''), token)) return absent(res);
  const route = String(req.headers['x-portfolio-admin-route'] || '');
  if (route === '/app-manifest.webmanifest') {
    res.statusCode = 200;
    res.setHeader('content-type', 'application/manifest+json; charset=utf-8');
    return res.end(JSON.stringify({
      name: 'لوحة تحكم أحمد مهدي', short_name: 'لوحة التحكم',
      start_url: '/p-' + token + '/app', scope: '/p-' + token + '/',
      display: 'standalone', orientation: 'portrait-primary',
      background_color: '#0a0a12', theme_color: '#0a0a12', lang: 'ar', dir: 'rtl',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    }));
  }
  if (route === '/enroll' && req.method === 'POST') return enroll.handler(req,res);
  if (route === '/' && req.method === 'POST') return routes.login(req, res);
  const match = /^\/api\/([a-z]+)$/.exec(route);
  if (match && match[1] !== 'login' && Object.hasOwn(routes, match[1])) return routes[match[1]](req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return absent(res);
  let file;
  if (route === '/') file = 'login.html';
  else if (route === '/enroll' || route === '/assets/enroll.js') {
    if (!enroll.active() || await enroll.done()) return absent(res);
    file = route === '/enroll' ? 'enroll.html' : 'enroll.js';
  } else if (route === '/app' || route === '/assets/admin.js') {
    const silent = { setHeader() {}, end() {} };
    if (!await requireSession(req, silent)) return absent(res);
    file = route === '/app' ? 'app.html' : 'admin.js';
  } else if (/^\/assets\/(?:admin\.css|login\.js|fonts\.css|fonts\/[a-z0-9-]+\.woff2)$/i.test(route)) file = route.slice(8);
  else return absent(res);
  try {
    let content = await fs.promises.readFile(path.join(process.cwd(),'ui/private',file));
    if (file.endsWith('.html')) {
      const base = '/p-' + token;
      content = content.toString('utf8').replaceAll('__PRIVATE_ROOT__', base);
    }
    res.statusCode = 200;
    res.setHeader('content-type', MIME[file.split('.').pop()]);
    return res.end(req.method === 'HEAD' ? undefined : content);
  } catch (e) { if (e.code === 'ENOENT') return absent(res); throw e; }
};
