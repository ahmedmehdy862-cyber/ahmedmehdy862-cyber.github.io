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
async function traffic() {
  const token=process.env.VERCEL_ANALYTICS_TOKEN;
  const projectId=process.env.VERCEL_ANALYTICS_PROJECT_ID || 'prj_44oi0FW1FA9BUawG4ZWrOinvKfV7';
  const teamId=process.env.VERCEL_ANALYTICS_TEAM_ID || 'team_hp56lCU2rNic3nZSTybxbHQf';
  if (!token || !projectId) return {connected:false,reason:'missing'};
  return safeCache('dashboard:vercel:v1',300,async()=>{
    const now = Date.now();
    const params = {projectId,since:iso(now-29*DAY),until:iso(now+DAY)};
    if (teamId) params.teamId = teamId;
    const fetchReport = (kind,extra={}) => json('https://api.vercel.com/v1/query/web-analytics/visits/'+kind+'?'+new URLSearchParams({...params,...extra}),{headers:{Authorization:'Bearer '+token}});
    const [totals,paths] = await Promise.all([fetchReport('count'),fetchReport('aggregate',{by:'requestPath',limit:'5'})]);
    const visitors = finite(totals.data?.visitors), pageviews = finite(totals.data?.pageviews);
    if (visitors === null || pageviews === null || !Array.isArray(paths.data)) throw new Error('Invalid traffic report');
    const pages = paths.data.filter(p=>typeof p.requestPath === 'string' && p.requestPath.startsWith('/') && finite(p.pageviews)!==null)
      .map(p=>({path:p.requestPath.slice(0,240),pageviews:p.pageviews})).sort((a,b)=>b.pageviews-a.pageviews).slice(0,5);
    return {connected:true,visitors,pageviews,pages};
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
