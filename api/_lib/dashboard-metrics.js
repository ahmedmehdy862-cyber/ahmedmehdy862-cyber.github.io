'use strict';
const { createSign } = require('node:crypto');
const { kv } = require('./store');
const DAY = 86400000;
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const iso = t => new Date(t).toISOString().slice(0,10);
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

function windowFor(opts) {
  const o = opts || {};
  const today = dayFloor(Date.now());
  const latest = today + DAY;                 /* بنشمل النهارده */
  const earliest = today - (HOBBY_DAYS - 1) * DAY;
  let since, until, days, clamped = false;
  if (validDay(o.since) && validDay(o.until)) {
    since = Date.parse(o.since + 'T00:00:00Z');
    until = Date.parse(o.until + 'T00:00:00Z') + DAY;
    if (until <= since) return null;
    if (since < earliest) { since = earliest; clamped = true; }
    if (until > latest) { until = latest; clamped = true; }
  } else {
    const asked = Number(o.days);
    days = [7, 14, 30].includes(asked) ? asked : 30;
    if (asked > HOBBY_DAYS) clamped = true;
    since = today - (days - 1) * DAY;
    until = latest;
  }
  const span = Math.round((until - since) / DAY);
  if (span > HOBBY_DAYS) { since = until - HOBBY_DAYS * DAY; clamped = true; }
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
    if (teamId) params.teamId = teamId;
    const fetchReport = (kind,extra={}) => json('https://api.vercel.com/v1/query/web-analytics/visits/'+kind+'?'+new URLSearchParams({...params,...extra}),{headers:{Authorization:'Bearer '+token}});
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
module.exports={traffic,search};
