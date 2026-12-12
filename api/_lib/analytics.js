'use strict';
/* الأرقام من مصدر محترم للخصوصية (Plausible). الشكل هنا موحّد، والمزوّد ورا دالة واحدة.
   ملاحظة تنفيذ: شكل نداء Plausible لازم يتأكد من التوثيق وقت الربط (الخطوة معلّمة في الـSPEC). */

const EMPTY = {
  connected: false,
  totals: { visits: null, visitors: null, contacts: null, projectsViewed: null },
  deltas: { visits: null, visitors: null, contacts: null, projectsViewed: null },
  series: [], sources: [], depth: [], topProjects: [],
  devices: { mobile: 0, desktop: 0, tablet: 0 },
  contacts: { whatsapp: 0, email: 0, form: 0 }
};

function conf() {
  return {
    provider: String(process.env.ANALYTICS_PROVIDER || 'none').toLowerCase(),
    host: String(process.env.PLAUSIBLE_HOST || 'https://plausible.io').replace(/\/$/, ''),
    key: process.env.PLAUSIBLE_API_KEY || '',
    siteId: process.env.PLAUSIBLE_SITE_ID || ''
  };
}

async function query(body) {
  const c = conf();
  const r = await fetch(c.host + '/api/v2/query', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + c.key, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!r.ok) throw new Error('analytics ' + r.status + ': ' + ((data && (data.error || data.message)) || text.slice(0, 160)));
  return data;
}

function rowsOf(data) {
  /* Plausible v2 بيرجّع {results:[{dimensions:[],metrics:[]}]} */
  if (!data) return [];
  if (Array.isArray(data.results)) return data.results;
  if (Array.isArray(data)) return data;
  return [];
}

async function load(rangeDays) {
  const c = conf();
  if (c.provider !== 'plausible' || !c.key || !c.siteId) {
    return Object.assign({}, EMPTY, { reason: c.provider === 'none' ? 'مفيش مصدر أرقام متظبط' : 'PLAUSIBLE_API_KEY / PLAUSIBLE_SITE_ID ناقصين' });
  }
  const dateRange = (rangeDays || 30) + 'd';
  const site_id = c.siteId;
  try {
    const [agg, byDay, bySource, byDevice, byEvent] = await Promise.all([
      query({ site_id: site_id, metrics: ['visitors', 'visits', 'pageviews'], date_range: dateRange }),
      query({ site_id: site_id, metrics: ['visits'], date_range: dateRange, dimensions: ['time:day'] }),
      query({ site_id: site_id, metrics: ['visits'], date_range: dateRange, dimensions: ['visit:source'], pagination: { limit: 6 } }),
      query({ site_id: site_id, metrics: ['visits'], date_range: dateRange, dimensions: ['visit:device'] }),
      query({ site_id: site_id, metrics: ['events'], date_range: dateRange, dimensions: ['event:name'] })
    ]);

    const aggRow = rowsOf(agg)[0] || { metrics: [] };
    const visits = Number(aggRow.metrics && aggRow.metrics[1] || 0);
    const visitors = Number(aggRow.metrics && aggRow.metrics[0] || 0);

    const series = rowsOf(byDay).map((r) => Number(r.metrics && r.metrics[0] || 0));
    const sources = rowsOf(bySource).map((r) => ({ name: (r.dimensions && r.dimensions[0]) || 'مباشر', count: Number(r.metrics && r.metrics[0] || 0) }));
    const devices = { mobile: 0, desktop: 0, tablet: 0 };
    rowsOf(byDevice).forEach((r) => {
      const name = String((r.dimensions && r.dimensions[0]) || '').toLowerCase();
      const v = Number(r.metrics && r.metrics[0] || 0);
      if (name.indexOf('mobile') >= 0) devices.mobile += v;
      else if (name.indexOf('tablet') >= 0) devices.tablet += v;
      else devices.desktop += v;
    });
    const contacts = { whatsapp: 0, email: 0, form: 0 };
    let projectViews = 0;
    rowsOf(byEvent).forEach((r) => {
      const name = String((r.dimensions && r.dimensions[0]) || '').toLowerCase();
      const v = Number(r.metrics && r.metrics[0] || 0);
      if (name.indexOf('whatsapp') >= 0) contacts.whatsapp += v;
      else if (name.indexOf('email') >= 0) contacts.email += v;
      else if (name.indexOf('form') >= 0) contacts.form += v;
      else if (name.indexOf('project') >= 0) projectViews += v;
    });

    return {
      connected: true,
      totals: { visits: visits, visitors: visitors, contacts: contacts.whatsapp + contacts.email + contacts.form, projectsViewed: visits ? Math.round(projectViews / visits * 100) : null },
      deltas: { visits: null, visitors: null, contacts: null, projectsViewed: null },
      series: series, sources: sources, depth: [], topProjects: [],
      devices: devices, contacts: contacts
    };
  } catch (e) {
    return Object.assign({}, EMPTY, { reason: String(e.message || e) });
  }
}

module.exports = { load, conf };
