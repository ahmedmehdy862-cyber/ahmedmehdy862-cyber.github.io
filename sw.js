/* Service worker: بيخلي الموقع يفتح من أيقونة الموبايل، وبيخزّن ملفات الموقع
   نفسه عشان يفتح حتى لو النت وقع. مسارات اللوحة الخاصة وواجهات الـAPI
   ممنوعة تمامًا هنا: مش بنخزّنها ولا بنلمسها. */
const CACHE = 'am-shell-v1';
const PRECACHE = ['/', '/en/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];
const STATIC = /\.(css|js|woff2|png|jpe?g|webp|svg|ico)$/i;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
function isPrivate(url) { return /^\/(?:p-[^/]+|api\/)/.test(url.pathname); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isPrivate(url)) return;                    /* اللوحة والـAPI: شبكة بس، مفيش تخزين */
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return r;
    }).catch(() => caches.match(req).then((m) => m || caches.match('/'))));
    return;
  }
  if (STATIC.test(url.pathname)) {
    e.respondWith(caches.match(req).then((m) => m || fetch(req).then((r) => {
      if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return r;
    })));
  }
});
