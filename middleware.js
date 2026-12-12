import { rewrite } from '@vercel/functions';

export const config = { matcher: ['/:path*'] };
const privateHeaders = {
  'cache-control': 'private, no-store, max-age=0',
  'x-robots-tag': 'noindex, nofollow, noarchive, nosnippet',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY'
};
function absent() {
  return new Response('Not found', { status: 404, headers: { ...privateHeaders, 'content-type': 'text/plain; charset=utf-8' } });
}
export default function middleware(request) {
  const u = new URL(request.url), path = u.pathname;
  const seed = process.env.ADMIN_PATH_TOKEN || '';
  const base = /^[a-f0-9]{48}$/.test(seed) ? '/p-' + seed : null;
  if (base && (path === base || path.startsWith(base + '/'))) {
    const h = new Headers(request.headers);
    h.set('x-portfolio-admin-route', path.slice(base.length) || '/');
    h.set('x-portfolio-admin-gate', seed);
    return rewrite(new URL('/api/private-panel', u), { request: { headers: h }, headers: privateHeaders });
  }
  let decoded = path;
  try { decoded = decodeURIComponent(path); } catch { return absent(); }
  if (/^\/(?:en\/)?(?:admin(?:\/|\.|$)|api\/admin(?:\/|\.|$)|ui\/private(?:\/|$)|dist\/admin\.|src\/admin\.js|api\/(?:private-panel|_lib)(?:\/|\.|$)|p-[^/]+(?:\/|$))/i.test(decoded)) return absent();
}
