'use strict';
const { createSign } = require('node:crypto');
const { kv } = require('./store');
const DAY = 86400000;
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const iso = t => new Date(t).toISOString().slice(0,10);
/* ملاحظة مهمة عن الـAPI: مع `count` التاريخ المجرد بيغطي اليوم كامل، لكن مع
   `aggregate` نفس التاريخ بيتفسر كأنه ٠١:٠٠ من اليوم، فبيفوت أغلب اليوم.
   عشان كده الـaggregate بياخد حدود اليوم بالظبط بالتوقيت الكامل. */
const dayStart = (d) => d + 'T00:00:00.000Z';
const dayEnd = (d) => d + 'T23:59:59.999Z';
const finite = n => typeof n === 'number' && Number.isFinite(n) ? n : null;
async function json(url, options) {
  const r = await fetch(url,{...options,signal:AbortSignal.timeout(5500),cache:'no-store'});
  if (!r.ok) throw new Error('Metrics provider unavailable');
  return r.json();
}
async function safeCache(key, ttl, get) {
  try {
    const old = await kv.getJson(key).catch(()=>null);
    if (old && old.connected === true) return old;
    const v = await get();
    await kv.setJson(key,v,ttl).catch(()=>{});
    return v;
  } catch { return {connected:false, reason:'unavailable'}; }
}
/* نافذة تقارير Vercel Web Analytics.
   خطة Hobby بتسمح بآخر ٣١ يوم بس — الـAPI نفسه بيرفض أي since أقدم من كده،
   فبنقصّ النافذة وبنسجّل ملاحظة بدل ما نبعت طلب هيفشل. */
const HOBBY_DAYS = 31;
const GROUPS = ['day', 'week', 'month'];
const dayFloor = ms => { const d = new Date(ms); d.setUTCHours(0, 0, 0, 0); return d.getTime(); };
const validDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && Number.isFinite(Date.parse(v + 'T00:00:00Z'));

function windowFor(opts, maxDays) {
  const o = opts || {};
  const cap = maxDays || HOBBY_DAYS;
  const today = dayFloor(Date.now());
  const latest = today + DAY;                 /* بنشمل النهارده */
  const earliest = today - (cap - 1) * DAY;
  let since, until, days, clamped = false;
  if (validDay(o.since) && validDay(o.until)) {
    since = Date.parse(o.since + 'T00:00:00Z');
    until = Date.parse(o.until + 'T00:00:00Z') + DAY;
    if (until <= since) return null;
    if (since < earliest) { since = earliest; clamped = true; }
    if (until > latest) { until = latest; clamped = true; }
  } else {
    const asked = Number(o.days);
    days = [7, 14, 30, 60, 90].includes(asked) ? asked : 30;
    if (asked > cap) clamped = true;
    since = today - (days - 1) * DAY;
    until = latest;
  }
  const span = Math.round((until - since) / DAY);
  if (span > cap) { since = until - cap * DAY; clamped = true; }
  const group = GROUPS.includes(o.group) ? o.group : 'day';
  return { since, until, lastDay: until - DAY, days: span, group, clamped };
}

async function traffic(opts) {
  const token=process.env.VERCEL_ANALYTICS_TOKEN;
  const projectId=process.env.VERCEL_ANALYTICS_PROJECT_ID || 'prj_44oi0FW1FA9BUawG4ZWrOinvKfV7';
  const teamId=process.env.VERCEL_ANALYTICS_TEAM_ID || 'team_hp56lCU2rNic3nZSTybxbHQf';
  if (!token || !projectId) return {connected:false,reason:'missing'};
  const win = windowFor(opts);
  if (!win) return {connected:false,reason:'bad_range'};
  return safeCache('dashboard:vercel:v2:'+iso(win.since)+':'+iso(win.until)+':'+win.group,300,async()=>{
    const params = {projectId,since:iso(win.since),until:iso(win.until)};
    const aggParams = {projectId,since:dayStart(iso(win.since)),until:dayEnd(iso(win.lastDay))};
    if (teamId) { params.teamId = teamId; aggParams.teamId = teamId; }
    const call = (p,kind,extra={}) => json('https://api.vercel.com/v1/query/web-analytics/visits/'+kind+'?'+new URLSearchParams({...p,...extra}),{headers:{Authorization:'Bearer '+token}});
    const fetchReport = (kind,extra={}) => call(kind==='count'?params:aggParams,kind,extra);
    const [totals,paths,sources,series] = await Promise.all([
      fetchReport('count'),
      fetchReport('aggregate',{by:'requestPath',limit:'6'}),
      fetchReport('aggregate',{by:'referrerHostname',limit:'6'}),
      fetchReport('aggregate',{by:win.group})
    ]);
    const visitors = finite(totals.data?.visitors), pageviews = finite(totals.data?.pageviews);
    if (visitors === null || pageviews === null || !Array.isArray(paths.data)) throw new Error('Invalid traffic report');
    const pages = paths.data.filter(p=>typeof p.requestPath === 'string' && p.requestPath.startsWith('/') && finite(p.pageviews)!==null)
      .map(p=>({path:p.requestPath.slice(0,240),pageviews:p.pageviews,visitors:finite(p.visitors)}))
      .sort((a,b)=>b.pageviews-a.pageviews).slice(0,6);
    const refs = Array.isArray(sources.data) ? sources.data.filter(r=>finite(r.visitors)!==null) : [];
    const sourcesOut = refs.map(r=>({
      source: typeof r.referrerHostname==='string' && r.referrerHostname ? r.referrerHostname.slice(0,80) : '',
      visitors: finite(r.visitors) || 0,
      pageviews: finite(r.pageviews) || 0
    })).sort((a,b)=>b.visitors-a.visitors).slice(0,6);
    const points = Array.isArray(series.data) ? series.data.filter(p=>typeof p.timestamp==='string') : [];
    const seriesOut = points.map(p=>({t:p.timestamp.slice(0,10),visitors:finite(p.visitors)||0,pageviews:finite(p.pageviews)||0}));
    /* الـAPI بيوسّع نافذة التجميع لأسبوع/شهر كامل، فبنرجّع النافذة اللي رجّعها هو
       عشان أي رقم في اللوحة يبقى معروف مصدره */
    const sw = series.query && series.query.since ? {since:String(series.query.since).slice(0,10),until:String(series.query.until).slice(0,10)} : null;
    return {connected:true,visitors,pageviews,pages,sources:sourcesOut,series:seriesOut,
      window:{since:iso(win.since),until:iso(win.until),lastDay:iso(win.lastDay),days:win.days,group:win.group,clamped:win.clamped},
      seriesWindow:sw};
  });
}
async function accessToken(credentials) {
  if (credentials.type !== 'service_account' || !/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(credentials.client_email || '') || typeof credentials.private_key !== 'string') throw new Error('Invalid service account');
  const b = o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const iat = Math.floor(Date.now()/1000);
  const unsigned = b({alg:'RS256',typ:'JWT'})+'.'+b({iss:credentials.client_email,scope:SCOPE,aud:TOKEN_URL,iat,exp:iat+3600});
  const signature = createSign('RSA-SHA256').update(unsigned).sign(credentials.private_key).toString('base64url');
  const response = await json(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+signature})});
  if (!response.access_token) throw new Error('No Google token');
  return response.access_token;
}
async function search() {
  const raw=process.env.GSC_SERVICE_ACCOUNT_JSON;
  const site=process.env.GSC_SITE_URL || 'https://ahmedmahdyportofolio.vercel.app/';
  if (!raw || !site) return {connected:false,reason:'missing'};
  return safeCache('dashboard:gsc:v1',3600,async()=>{
    const token = await accessToken(JSON.parse(raw));
    const now=Date.now();
    const endDate=iso(now-3*DAY),startDate=iso(now-30*DAY);
    const res=await json('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/searchAnalytics/query',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({startDate,endDate,type:'web',dataState:'final',rowLimit:1})});
    const a=res.rows?.[0];
    return {connected:true,startDate,endDate,clicks:a?finite(a.clicks):0,impressions:a?finite(a.impressions):0,ctr:a?finite(a.ctr):null,position:a?finite(a.position):null};
  });
}
/* ===== لقطة يوم واحد من Vercel (تتخزن عندنا) ===== */
function ids() {
  return {
    projectId: process.env.VERCEL_ANALYTICS_PROJECT_ID || 'prj_44oi0FW1FA9BUawG4ZWrOinvKfV7',
    teamId: process.env.VERCEL_ANALYTICS_TEAM_ID || 'team_hp56lCU2rNic3nZSTybxbHQf'
  };
}
async function daySnapshot(day) {
  const token = process.env.VERCEL_ANALYTICS_TOKEN;
  if (!token) return { connected: false, reason: 'missing' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return { connected: false, reason: 'bad_day' };
  const countBase = Object.assign({}, ids(), { since: day, until: day });
  const aggBase = Object.assign({}, ids(), { since: dayStart(day), until: dayEnd(day) });
  const fetchReport = (kind, extra) => json('https://api.vercel.com/v1/query/web-analytics/visits/' + kind + '?' + new URLSearchParams(Object.assign({}, kind === 'count' ? countBase : aggBase, extra || {})), { headers: { Authorization: 'Bearer ' + token } });
  const [totals, paths, sources] = await Promise.all([
    fetchReport('count'),
    fetchReport('aggregate', { by: 'requestPath', limit: '8' }),
    fetchReport('aggregate', { by: 'referrerHostname', limit: '8' })
  ]);
  const visitors = finite(totals.data?.visitors), pageviews = finite(totals.data?.pageviews);
  if (visitors === null || pageviews === null) return { connected: false, reason: 'unavailable' };
  return {
    connected: true, day, visitors, pageviews,
    pages: (paths.data || []).filter((p) => typeof p.requestPath === 'string' && p.requestPath.startsWith('/'))
      .map((p) => ({ path: p.requestPath.slice(0, 240), pageviews: finite(p.pageviews) || 0, visitors: finite(p.visitors) || 0 }))
      .sort((a, b) => b.pageviews - a.pageviews).slice(0, 8),
    sources: (sources.data || []).map((r) => ({ source: typeof r.referrerHostname === 'string' ? r.referrerHostname.slice(0, 80) : '', visitors: finite(r.visitors) || 0, pageviews: finite(r.pageviews) || 0 }))
      .sort((a, b) => b.visitors - a.visitors).slice(0, 8)
  };
}

/* ===== نطاق طويل: من مخزننا + آخر أيام من الـAPI ===== */
function dayList(since, lastDay) {
  const out = [];
  for (let t = Date.parse(since + 'T00:00:00Z'); t <= Date.parse(lastDay + 'T00:00:00Z'); t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
function bucketOf(day, group) {
  const d = new Date(day + 'T00:00:00Z');
  if (group === 'month') return day.slice(0, 7) + '-01';
  if (group === 'week') { const dow = (d.getUTCDay() + 6) % 7; return new Date(d.getTime() - dow * DAY).toISOString().slice(0, 10); }
  return day;
}
async function trafficRange(opts) {
  const snapshots = require('./snapshots');
  const token = process.env.VERCEL_ANALYTICS_TOKEN;
  if (!token) return { connected: false, reason: 'missing' };
  const win = windowFor(opts, 90);
  if (!win) return { connected: false, reason: 'bad_range' };
  /* يوم بداية التتبع ثابت ومعلن. الأيام اللي قبله مش "ناقصة": بتتعرض صفر
     ومبتدخلش قايمة الناقص، والحساب بيبدأ من يوم البداية. */
  const trackingStart = snapshots.TRACKING_START || '1970-01-01';
  const allDays = dayList(iso(win.since), iso(win.lastDay));
  const preDays = allDays.filter((d) => d < trackingStart);
  const days = allDays.filter((d) => d >= trackingStart);
  const store = await snapshots.range('vercel', days.length ? days[0] : iso(win.since), iso(win.lastDay));

  const liveFloor = iso(dayFloor(Date.now()) - (HOBBY_DAYS - 1) * DAY);
  const liveDays = days.filter((d) => d >= liveFloor && !store.rows[d]);
  const live = { byDay: {}, pages: [], sources: [] };
  let liveError = null;
  /* الأيام اللايف بتتقري في مقاطع متصلة بس: لو قريت النطاق كله مرة واحدة،
     الأيام المتخزنة اللي في النص بتتحسب مرتين. */
  const runs = [];
  liveDays.forEach((d) => {
    const last = runs[runs.length - 1];
    if (last && Date.parse(d) - Date.parse(last[last.length - 1]) === DAY) last.push(d);
    else runs.push([d]);
  });
  for (const run of runs) {
    const base = Object.assign({}, ids(), { since: dayStart(run[0]), until: dayEnd(run[run.length - 1]) });
    const fetchReport = (kind, extra) => json('https://api.vercel.com/v1/query/web-analytics/visits/' + kind + '?' + new URLSearchParams(Object.assign({}, base, extra || {})), { headers: { Authorization: 'Bearer ' + token } });
    try {
      const [series, paths, sources] = await Promise.all([
        fetchReport('aggregate', { by: 'day' }),
        fetchReport('aggregate', { by: 'requestPath', limit: '8' }),
        fetchReport('aggregate', { by: 'referrerHostname', limit: '8' })
      ]);
      (series.data || []).forEach((r) => { if (typeof r.timestamp === 'string') live.byDay[r.timestamp.slice(0, 10)] = { visitors: finite(r.visitors) || 0, pageviews: finite(r.pageviews) || 0 }; });
      (paths.data || []).filter((p) => typeof p.requestPath === 'string' && p.requestPath.startsWith('/')).forEach((p) => live.pages.push({ path: p.requestPath.slice(0, 240), pageviews: finite(p.pageviews) || 0, visitors: finite(p.visitors) || 0 }));
      (sources.data || []).forEach((r) => live.sources.push({ source: typeof r.referrerHostname === 'string' ? r.referrerHostname.slice(0, 80) : '', visitors: finite(r.visitors) || 0, pageviews: finite(r.pageviews) || 0 }));
    } catch (e) { liveError = 'live_unavailable'; }
  }

  let visitors = 0, pageviews = 0;
  const rows = [], missing = [];
  const pages = new Map(), sources = new Map();
  const addPage = (p) => { const cur = pages.get(p.path) || { path: p.path, pageviews: 0, visitors: 0 }; cur.pageviews += p.pageviews || 0; cur.visitors += p.visitors || 0; pages.set(p.path, cur); };
  const addSource = (p) => { const k = p.source || ''; const cur = sources.get(k) || { source: k, visitors: 0, pageviews: 0 }; cur.visitors += p.visitors || 0; cur.pageviews += p.pageviews || 0; sources.set(k, cur); };

  for (const day of preDays) rows.push({ day, from: 'pre', visitors: 0, pageviews: 0 });
  for (const day of days) {
    let row = store.rows[day], from = 'store';
    if (row && row.connected === false) row = null;   /* لقطة فاشلة مش بيانات */
    if (!row && live.byDay[day]) { row = { visitors: live.byDay[day].visitors, pageviews: live.byDay[day].pageviews, pages: [], sources: [] }; from = 'live'; }
    /* يوم داخل نافذة الـAPI والقراءة نجحت من غير صف: معناها مفيش زيارات فعلًا،
       فهو صفر حقيقي مش يوم ناقص. (الصفوف الغايبة دي بتضلل الصبح قبل أول زيارة.) */
    if (!row && day >= liveFloor && !liveError) { row = { visitors: 0, pageviews: 0, pages: [], sources: [] }; from = 'live'; }
    if (!row) { missing.push(day); continue; }
    rows.push({ day, from, visitors: row.visitors || 0, pageviews: row.pageviews || 0 });
    visitors += row.visitors || 0;
    pageviews += row.pageviews || 0;
    (row.pages || []).forEach(addPage);
    (row.sources || []).forEach(addSource);
  }
  live.pages.forEach(addPage);
  live.sources.forEach(addSource);

  const buckets = new Map();
  rows.forEach((r) => { const b = bucketOf(r.day, win.group); const cur = buckets.get(b) || { t: b, visitors: 0, pageviews: 0 }; cur.visitors += r.visitors; cur.pageviews += r.pageviews; buckets.set(b, cur); });
  const series = Array.from(buckets.values()).sort((a, b) => (a.t < b.t ? -1 : 1));
  const storedDays = await snapshots.days('vercel').catch(() => []);
  const counted = storedDays.filter((d) => d >= trackingStart);
  /* الأيام اللي لقطتها فشلت (مسجلة عندنا بسبب) — بتظهر في اللوحة بدل ما تبقى صفر،
     والكرون بيعيد محاولتها كل ليلة. */
  const failedAll = await snapshots.failures('vercel').catch(() => []);
  const failed = failedAll.filter((f) => f.day >= trackingStart && f.day <= iso(win.lastDay) && !store.rows[f.day]).slice(0, 14);

  return {
    connected: true, visitors, pageviews, visitorsAreDailySum: true,
    pages: Array.from(pages.values()).sort((a, b) => b.pageviews - a.pageviews).slice(0, 6),
    sources: Array.from(sources.values()).sort((a, b) => b.visitors - a.visitors).slice(0, 6),
    series,
    window: { since: iso(win.since), until: iso(win.until), lastDay: iso(win.lastDay), days: win.days, group: win.group, clamped: win.clamped },
    coverage: {
      stored: rows.filter((r) => r.from === 'store').length,
      live: rows.filter((r) => r.from === 'live').length,
      preStart: preDays.length,
      trackingStart,
      missing,
      /* اللي جوانا نقدر نجيبه تاني (داخل نافذة Vercel) واللي ضاع خلاص (أقدم منها) */
      missingRetryable: missing.filter((d) => d >= liveFloor),
      missingPermanent: missing.filter((d) => d < liveFloor),
      failed,
      liveError,
      oldestStored: counted[0] || null,
      newestStored: counted[counted.length - 1] || null
    }
  };
}

/* ===== لقطة يوم Search Console (تتخزن عندنا) ===== */
async function searchDay(day) {
  const raw = process.env.GSC_SERVICE_ACCOUNT_JSON;
  const site = process.env.GSC_SITE_URL || 'https://ahmedmahdyportofolio.vercel.app/';
  if (!raw) return { connected: false, reason: 'missing' };
  const token = await accessToken(JSON.parse(raw));
  const res = await json('https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(site) + '/searchAnalytics/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startDate: day, endDate: day, type: 'web', dataState: 'final', rowLimit: 1 })
  });
  const a = res.rows && res.rows[0];
  return { connected: true, day, clicks: a ? finite(a.clicks) : 0, impressions: a ? finite(a.impressions) : 0, ctr: a ? finite(a.ctr) : null, position: a ? finite(a.position) : null };
}

module.exports = { traffic, trafficRange, daySnapshot, searchDay, search, windowFor };

