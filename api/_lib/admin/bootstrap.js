'use strict';
/* كل اللي الشاشة الأولى محتاجاه في نداء واحد. الأرقام من مصادرها الحقيقية،
   واللي مش مربوط بيقول إنه مش مربوط بدل ما يخترع رقم. */
const { requireSession } = require('../guard');
const { send } = require('../http');
const { kv } = require('../store');
const gh = require('../github');
const dataset = require('../dataset');
const metrics = require('../dashboard-metrics');
const seoAudit = require('../seo-audit');
const backup = require('../backup');
const behance = require('../behance');
const log = require('../auditlog');
const rl = require('../ratelimit');
const { listSessions } = require('../auth');
const fmt = require('../fmt');

/* كام كوميت على فرع المراجعة لسه ما دخلوش main؟ ده اللي بيخلي المشروع "مستني مراجعة" */
async function pendingCommits() {
  try {
    const c = gh.cfg();
    const r = await gh.gh('/repos/' + c.repo + '/compare/' + c.base + '...' + c.work);
    return Number(r && r.ahead_by ? r.ahead_by : 0);
  } catch (e) { return 0; }
}

const SEO_CACHE = 'cache:seo';
const SEO_TTL = 30 * 60;

async function audit() {
  const cached = await kv.getJson(SEO_CACHE).catch(function () { return null; });
  if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < SEO_TTL * 1000) return cached;
  try {
    const fresh = await seoAudit.run();
    await kv.setJson(SEO_CACHE, fresh, SEO_TTL).catch(function () {});
    return fresh;
  } catch (e) { return null; }
}

const { recoveryLeft: recoveryLeftOf } = require('./enroll');

function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }

module.exports = async function handler(req, res) {
  const s = await requireSession(req, res);
  if (!s) return;
  const email = s.sess.email;

  let repoCfg = { repo: '', base: '', work: '' };
  try { const c = gh.cfg(); repoCfg = { repo: c.repo, base: c.base, work: c.work }; } catch (e) { /* مش مربوط */ }

  const siteUrl = seoAudit.site();
  let host = siteUrl;
  try { host = new URL(siteUrl).host; } catch (e) {}

  let data = {}, dataError = null, version = null;
  try { const d = await dataset.loadEdit(); data = d.data; version = d.head; } catch (e) { dataError = e.message; }

  const results = await Promise.all([
    metrics.trafficRange({ days: 30 }),
    audit(),
    backup.listSnapshots().catch(function () { return []; }),
    listSessions(email).catch(function () { return []; }),
    log.list(50).catch(function () { return []; }),
    log.failedSince(startOfToday()).catch(function () { return 0; }),
    behance.list().catch(function () { return null; }),
    metrics.search()
  ]);
  const analytics = results[0], auditRes = results[1], snaps = results[2], sessions = results[3];
  const logins = results[4], failedToday = results[5], bh = results[6];

  const proj = dataset.projects(data);
  const fields = dataset.seoFields(data);
  const checks = auditRes ? auditRes.checks : fields.filter(function (f) { return f.state !== 'ok'; }).map(function (f) { return { label: f.label + ': ' + f.note, state: f.state }; });

  const lastLogin = logins.filter(function (l) { return l.ok; })[0] || null;
  const lockState = await rl.state(email, s.sess.ipShort).catch(function () { return { locked: false, attempts: 0, max: 5 }; });
  const recoveryLeft = await recoveryLeftOf(email).catch(function () { return null; });
  const pending = await pendingCommits();

  return send(res, 200, {
    version: version,
    site: { url: siteUrl, host: host, repo: repoCfg.repo, branch: repoCfg.base, workBranch: repoCfg.work },
    overview: {
      range: '30d',
      analytics: analytics,
      search: { connected: false, impressions: null, clicks: null, position: null, queries: [] },
      seo: { score: auditRes ? auditRes.score : null, issues: dataset.issues(data) },
      security: {
        lastLogin: lastLogin ? { at: fmt.when(lastLogin.at), device: lastLogin.device, place: lastLogin.ipShort } : null,
        activeSessions: sessions.length,
        failedToday: failedToday
      }
    },
    projects: { branch: repoCfg.work, dirty: pending > 0, pending: pending, published: proj.published, hidden: proj.hidden, items: dataset.rawProjects(data) },
    behance: bh,
    seo: {
      score: auditRes ? auditRes.score : null,
      values: { title: (data.seo && data.seo.title) || '', description: (data.seo && data.seo.description) || '',
        titleEn: (data.seo && data.seo.titleEn) || '', descriptionEn: (data.seo && data.seo.descriptionEn) || '',
        keywords: (data.seo && data.seo.keywords) || '', keywordsEn: (data.seo && data.seo.keywordsEn) || '',
        ogImage: (data.seo && data.seo.ogImage) || '' },
      fields: fields,
      checks: checks,
      queries: [],
      fetchedAt: auditRes ? auditRes.fetchedAt : null,
      dataError: dataError
    },
    security: {
      twofa: { enabled: Boolean(process.env.ADMIN_TOTP_SECRET), method: 'تطبيق مصادقة (TOTP)', recoveryLeft: recoveryLeft },
      lastLogin: lastLogin ? { at: fmt.when(lastLogin.at), device: lastLogin.device, place: lastLogin.ipShort, ok: true } : null,
      failedToday: failedToday,
      lock: { locked: lockState.locked, attempts: lockState.attempts, max: lockState.max },
      sessions: sessions.map(function (x) {
        return { id: x.id, device: x.device, place: x.ipShort, ip: x.ipShort, at: fmt.when(x.lastSeen || x.createdAt), current: x.id === s.sid };
      }),
      log: logins.map(function (l) { return { at: fmt.when(l.at), device: l.device, place: l.ipShort, result: l.ok ? 'ok' : 'fail', reason: l.reason }; }),
      backups: snaps.slice(0, 5).map(function (b) { return { id: b.id, at: b.at, size: b.size, files: b.files }; })
    }
  });
};
