/* لوحة تحكم أحمد مهدي — واجهة واحدة، خمس شاشات.
   demo=1  → بيانات تجريبية للشكل (نفس أرقام الموكاب المعتمد)
   خلف رابط خاص وجلسة مسجلة */
(function () {
  'use strict';

  var root = location.pathname.replace(/\/app\/?$/, '');
  var DEMO = new URLSearchParams(location.search).has('demo');
  var SECTIONS = [
    { id: 'overview', label: 'نظرة عامة', icon: '◎', title: 'لوحة التحكم', sub: 'ahmedmahdyportofolio.vercel.app' },
    { id: 'projects', label: 'الأعمال',     icon: '▤', title: 'الأعمال',      sub: '٩ مشاريع منشورة' },
    { id: 'seo',      label: 'السيو',       icon: '⇗', title: 'قسم السيو',    sub: 'ahmedmahdyportofolio.vercel.app' },
    { id: 'content',  label: 'المحتوى',     icon: '✎', title: 'محتوى الموقع',  sub: 'كل أقسام data.json' },
    { id: 'comments', label: 'التعليقات', icon: '◌', title: 'تعليقات الزوار', sub: 'مشاهدة وحذف التعليقات' },
    { id: 'security', label: 'الأمان',      icon: '⛨', title: 'قسم الأمان',   sub: 'الجلسات وسجل الدخول' },
    { id: 'settings', label: 'إعدادات',     icon: '⚙', title: 'الإعدادات',    sub: 'الربط والباك أب' }
  ];

  var projectImages = new WeakMap();
  var state = { view: 'overview', data: null, error: null, loading: true,
    range: { days: 30, group: 'day' }, metrics: null, metricsErr: null, metricsBusy: false, customOpen: false };

  /* ---------- demo fixtures: نفس أرقام الموكاب اللي اعتمده ─--------- */
  var DEMO_DATA = {
    site: { url: 'https://ahmedmahdyportofolio.vercel.app', repo: 'ahmedmahdy/portfolio', branch: 'main', workBranch: 'admin/edits' },
    overview: {
      range: '30d',
      analytics: {
        connected: true,
        totals: { visits: 1284, visitors: 906, contacts: 43, projectsViewed: 68 },
        deltas: { visits: 18, visitors: 11, contacts: 15, projectsViewed: -3 },
        series: [28,41,35,52,47,61,44,39,58,66,49,43,72,58,51,64,78,55,47,61,83,69,58,74,66,52,88,76,64,71],
        sources: [ {name:'جوجل',count:512}, {name:'لينكدإن',count:208}, {name:'فيسبوك',count:164}, {name:'مباشر',count:121}, {name:'بيهانس',count:62} ],
        depth: [ {label:'أول الشاشة',pct:100}, {label:'ربع الصفحة',pct:71}, {label:'نص الصفحة',pct:44}, {label:'آخر الصفحة',pct:22} ],
        devices: { mobile: 71, desktop: 21, tablet: 8 },
        contacts: { whatsapp: 31, email: 9, form: 3 },
        topProjects: [ {name:'بوبي — هوية بصرية',views:96}, {name:'لوجو عاجل — الدولية',views:74}, {name:'شخابيط تايبوجرافي',views:51}, {name:'صورة بروفايل وكوفر',views:28} ]
      },
      search: { connected: true, impressions: 3120, clicks: 84, position: 12.4, queries: [
        {q:'مصمم جرافيك المنوفية', clicks:12}, {q:'تصميم هوية بصرية مصر', clicks:9}, {q:'بوستات سوشيال ميديا جاهزة', clicks:7}
      ]},
      seo: { score: 92, issues: ['صفحة «الأعمال» عنوانها طويل', '٣ صور من غير وصف بديل', 'صفحة «تواصل» من غير وصف'] },
      security: { lastLogin: { at: 'اليوم ٢:١٢ م', device: 'Safari · iPhone', place: 'طنطا' }, activeSessions: 2, failedToday: 0 }
    },
    projects: {"branch":"admin/edits","dirty":false,"pending":0,"published":9,"hidden":13,"items":[{"id":"p0","title":"بوبي — هوية بصرية","category":"هوية بصرية","year":"2026","status":"published","featured":true,"views":2},{"id":"p1","title":"كامبين إتجنن ١٢ — صناع الحياة المنوفية","category":"سوشيال ميديا","year":"2024","status":"published","featured":true,"views":45},{"id":"p2","title":"أوفيس طبيب — وصفات ومطبوعات","category":"طباعي","year":"2024","status":"published","featured":false,"views":15},{"id":"p3","title":"لوجو عاجل — الدولية للخدمات البيطرية","category":"هوية بصرية","year":"2024","status":"published","featured":false,"views":45},{"id":"p4","title":"شعار جمعية صناع الحياة المنوفية","category":"هوية بصرية","year":"2024","status":"published","featured":true,"views":34},{"id":"p5","title":"لوجو طبيب أسنان لكل الوسائط","category":"هوية بصرية","year":"2024","status":"published","featured":true,"views":33},{"id":"p6","title":"شخابيط تايبوجرافي","category":"طباعي","year":"2023","status":"published","featured":false,"views":19},{"id":"p7","title":"صورة بروفايل وكوفر لصفحة سوشيال","category":"سوشيال ميديا","year":"2023","status":"published","featured":false,"views":14},{"id":"p8","title":"حملة الأضاحي 2023 — صناع الحياة","category":"سوشيال ميديا","year":"2023","status":"published","featured":true,"views":67},{"id":"p9","title":"تصميمات حملة تجميع الملابس — صناع الحياة","category":"سوشيال ميديا","year":"2024","status":"hidden","featured":false,"views":36},{"id":"p10","title":"حملة سوشيال ميديا — الود موصول","category":"سوشيال ميديا","year":"2024","status":"hidden","featured":false,"views":29},{"id":"p11","title":"ثيم وديزاينات لصناع الحياة","category":"سوشيال ميديا","year":"2024","status":"hidden","featured":false,"views":19},{"id":"p12","title":"كامبين مثلث التخلف — صناع الحياة","category":"سوشيال ميديا","year":"2024","status":"hidden","featured":false,"views":34},{"id":"p13","title":"كامبين دعم للطلبة — صناع الحياة","category":"سوشيال ميديا","year":"2024","status":"hidden","featured":false,"views":30},{"id":"p14","title":"منشورات حملة «هنوصلك» — صناع الحياة","category":"سوشيال ميديا","year":"2024","status":"hidden","featured":false,"views":15},{"id":"p15","title":"لوجو سوشيال ميديا — صناع الحياة المنوفية","category":"هوية بصرية","year":"2024","status":"hidden","featured":false,"views":19},{"id":"p16","title":"ثيم وإطارات حملة إتجنن ١١","category":"سوشيال ميديا","year":"2023","status":"hidden","featured":false,"views":40},{"id":"p17","title":"مهرجان التطوع","category":"سوشيال ميديا","year":"2023","status":"hidden","featured":false,"views":11},{"id":"p18","title":"بوست وإطار حملة دولاب وكتاب","category":"سوشيال ميديا","year":"2023","status":"hidden","featured":false,"views":36},{"id":"p19","title":"ديزاينات حملة الود موصول","category":"سوشيال ميديا","year":"2023","status":"hidden","featured":false,"views":23},{"id":"p20","title":"حملة إتجنن ١٠ — صناع الحياة المنوفية","category":"سوشيال ميديا","year":"2023","status":"hidden","featured":false,"views":25},{"id":"p21","title":"حملة سوشيال ميديا — صناع الحياة المنوفية","category":"سوشيال ميديا","year":"2023","status":"hidden","featured":false,"views":38}]},
    behance: {"fetchedAt":"2026-12-21","connected":true,"items":[{"id":"258220541","title":"بوبي — هوية بصرية","url":"https://www.behance.net/gallery/258220541/BOPI-Brand-Identity","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"214552143","title":"لوجو عاجل — الدولية للخدمات البيطرية","url":"https://www.behance.net/gallery/214552143/URGENT-LOGO-","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"214396611","title":"كامبين إتجنن ١٢ — صناع الحياة المنوفية","url":"https://www.behance.net/gallery/214396611/_","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"202682317","title":"لوجو طبيب أسنان لكل الوسائط","url":"https://www.behance.net/gallery/202682317/logo-for-a-dentist-for-all-media","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"197934215","title":"تصميمات حملة تجميع الملابس — صناع الحياة","url":"https://www.behance.net/gallery/197934215/_","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"197918697","title":"حملة سوشيال ميديا — الود موصول","url":"https://www.behance.net/gallery/197918697/social-media-campaign-for-life-makers-","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"197916751","title":"ثيم وديزاينات لصناع الحياة","url":"https://www.behance.net/gallery/197916751/Themes-and-Designs-for-life-makers","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"197908283","title":"أوفيس طبيب — وصفات ومطبوعات","url":"https://www.behance.net/gallery/197908283/Medicine-Prescription-For-Doctor","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"188535581","title":"كامبين مثلث التخلف — صناع الحياة","url":"https://www.behance.net/gallery/188535581/-old-project","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"188533477","title":"كامبين دعم للطلبة — صناع الحياة","url":"https://www.behance.net/gallery/188533477/_","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"188530871","title":"منشورات حملة «هنوصلك» — صناع الحياة","url":"https://www.behance.net/gallery/188530871/SOCIAL-MEDIA-POSTS-FOR-LIFE-MAKERS-CAMPAIGN-","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"188459805","title":"شعار جمعية صناع الحياة المنوفية","url":"https://www.behance.net/gallery/188459805/LOGO-FOR-MENOFIA-LIFE-MAKERS-ASSOCIATION","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"188202491","title":"لوجو سوشيال ميديا — صناع الحياة المنوفية","url":"https://www.behance.net/gallery/188202491/social-media-logo-for-Menofia-life-makers","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"186282851","title":"شخابيط تايبوجرافي","url":"https://www.behance.net/gallery/186282851/_","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"181339369","title":"ثيم وإطارات حملة إتجنن ١١","url":"https://www.behance.net/gallery/181339369/-11-","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"186282669","title":"مهرجان التطوع","url":"https://www.behance.net/gallery/186282669/old-project-","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"181342615","title":"حملة الأضاحي 2023 — صناع الحياة","url":"https://www.behance.net/gallery/181342615/-2023-","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"184127781","title":"صورة بروفايل وكوفر لصفحة سوشيال","url":"https://www.behance.net/gallery/184127781/profile-and-cover-photos-for-social-media-page","onSite":true,"siteStatus":"published","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"181976843","title":"بوست وإطار حملة دولاب وكتاب","url":"https://www.behance.net/gallery/181976843/_","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"181341829","title":"ديزاينات حملة الود موصول","url":"https://www.behance.net/gallery/181341829/_","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"181338297","title":"حملة إتجنن ١٠ — صناع الحياة المنوفية","url":"https://www.behance.net/gallery/181338297/-10-","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null},{"id":"181284441","title":"حملة سوشيال ميديا — صناع الحياة المنوفية","url":"https://www.behance.net/gallery/181284441/Social-Media-Campaign-for-Life-Makers-Menofia","onSite":true,"siteStatus":"hidden","lastSeen":"2026-12-21T14:43:41Z","missingSince":null}],"onSite":22,"offSite":0,"lastDiff":{"at":"2026-12-21T14:43:41Z","added":[],"removed":[],"renamed":[],"refreshed":0},"history":[{"at":"2026-12-21T14:43:41Z","count":22,"added":0,"removed":0,"renamed":0,"refreshed":0},{"at":"2026-12-21T14:39:33Z","count":22,"added":0,"removed":0,"renamed":0,"refreshed":22}]},
    seo: {"score": 78, "fields": [{"key": "title", "label": "العنوان — عربي", "len": 52, "max": 60, "state": "ok", "note": "تمام"}, {"key": "description", "label": "الوصف — عربي", "len": 157, "max": 160, "state": "ok", "note": "تمام"}, {"key": "titleEn", "label": "العنوان — إنجليزي", "len": 70, "max": 60, "state": "warn", "note": "أطول من 60 حرف"}, {"key": "descriptionEn", "label": "الوصف — إنجليزي", "len": 178, "max": 160, "state": "warn", "note": "أطول من 160 حرف"}, {"key": "ogImage", "label": "صورة المشاركة", "len": 0, "max": 0, "state": "bad", "note": "مفيش صورة — اللينك بيطلع من غير صورة"}], "checks": [{"label": "sitemap.xml شغّال", "state": "ok"}, {"label": "Schema للمشاريع", "state": "ok"}, {"label": "عربي + إنجليزي (hreflang)", "state": "ok"}, {"label": "18 مشروع مخفي مش في الصفحة ولا في الـschema", "state": "warn"}, {"label": "بيانات المكان «مصر» مش مدينة", "state": "warn"}, {"label": "دومين خاص بدل vercel.app", "state": "bad"}], "queries": [{"q": "مصمم جرافيك المنوفية", "clicks": 12, "pos": 8}, {"q": "تصميم هوية بصرية مصر", "clicks": 9, "pos": 11}, {"q": "بوستات سوشيال جاهزة", "clicks": 7, "pos": 15}]},
    security: {
      twofa: { enabled: true, method: 'تطبيق مصادقة (TOTP)', recoveryLeft: 9 },
      lastLogin: { at: 'اليوم ٢:١٢ م', device: 'Safari · iPhone', place: 'طنطا', ok: true },
      failedToday: 0,
      lock: { locked: false, attempts: 0, max: 5 },
      sessions: [
        { id:'s1', device:'Safari · iPhone', place:'طنطا', ip:'197.4x.xx.x', at:'اليوم ٢:١٢ م', current:true },
        { id:'s2', device:'Chrome · Windows', place:'طنطا', ip:'197.4x.xx.x', at:'أمس ٩:٤٠ م', current:false }
      ],
      log: [
        { at:'اليوم ٢:١٢ م', device:'Safari · iPhone', place:'طنطا', result:'ok' },
        { at:'أمس ٩:٤٠ م', device:'Chrome · Windows', place:'طنطا', result:'ok' },
        { at:'أمس ٩:٣٨ م', device:'Chrome · Windows', place:'طنطا', result:'fail', reason:'كود غلط' },
        { at:'١٠ ديس ١١:٠٥ ص', device:'Safari · iPhone', place:'طنطا', result:'ok' }
      ],
      backups: [ {id:'2026-12-12', at:'اليوم ٢:٠٠ ص', size:'٤١ كيلو', files:31} ]
    }
  };

  /* ---------- helpers ---------- */
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function num(n) { return (n == null) ? '—' : Number(n).toLocaleString('en-US'); }
  function pct(n) { return (n == null) ? '—' : Math.round(n) + '%'; }
  function bars(items, key, valueKey, cool) {
    var max = Math.max.apply(null, items.map(function (i) { return i[valueKey]; }).concat([1]));
    return items.map(function (i) {
      var w = Math.max(2, Math.round(i[valueKey] / max * 100));
      return '<div class="row' + (cool ? ' cool' : '') + '"><div class="nm">' + esc(i[key]) + '</div>' +
        '<div class="bar' + (cool ? ' cool' : '') + '"><b style="width:' + w + '%"></b></div>' +
        '<div class="v">' + num(i[valueKey]) + '</div></div>';
    }).join('');
  }
  function chart(series) {
    var max = Math.max.apply(null, series.concat([1])), peak = series.indexOf(max);
    return '<div class="chart">' + series.map(function (v, i) {
      if (!v) return '<i class="z" style="height:2px"></i>';
      return '<i class="' + (i === peak ? 'pk' : '') + '" style="height:' + Math.max(3, v / max * 100) + '%"></i>';
    }).join('') + '</div>';
  }
  function delta(d, suffix) {
    if (d == null) return '<div class="d mute">مفيش مقارنة</div>';
    var up = d >= 0;
    return '<div class="d' + (up ? '' : ' down') + '">' + (up ? '▲ ' : '▼ ') + Math.abs(d) + '%' + (suffix || ' عن الفترة اللي فاتت') + '</div>';
  }
  function toast(t) {
    var old = document.querySelector('.toast'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3200);
  }
  function notConnected(what) {
    return '<div class="banner info"><div>✦</div><div><b>' + esc(what) + ' مش متصل.</b> ' +
      'الشكل جاهز والأرقام هتظهر أول ما الربط يتم. الخطوة: <a href="#/settings">الإعدادات</a>.</div></div>';
  }

  /* ---------- data ---------- */
  function api(path, opts) {
    return fetch(root + path, Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json' } }, opts || {}))
      .then(function (r) {
        if (r.status === 401) { location.replace(root); throw new Error('unauth'); }
        return r.text().then(function (t) {
          var d = null;
          try { d = t ? JSON.parse(t) : {}; } catch (e) { d = { message: (t || '').slice(0, 120) }; }
          if (!r.ok) { var err = new Error((d && d.message) ? d.message : ('HTTP ' + r.status)); err.status = r.status; throw err; }
          return d;
        });
      });
  }
  function load() {
    if (DEMO) { state.data = DEMO_DATA; state.loading = false; render(); return; }
    state.loading = true; render();
    api('/api/bootstrap').then(function (d) {
      state.data = d; state.loading = false; render();
    }).catch(function (e) {
      state.error = e.message; state.loading = false; render();
    });
  }

  /* ---------- زيارات الموقع (Vercel Web Analytics) ---------- */
  var RANGES = [{ d: 7, label: '٧ أيام' }, { d: 30, label: '٣٠ يوم' }, { d: 60, label: '٦٠ يوم' }, { d: 90, label: '٩٠ يوم' }];
  var GROUPS = [['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري']];
  var GROUP_AR = { day: 'يومي', week: 'أسبوعي', month: 'شهري' };

  function shortDay(d) { return String(d || '').slice(5).replace('-', '/'); }
  function arNum(n) { return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; }); }

  function trafficWindow(w) {
    w = w || {};
    var bits = [];
    if (w.since && w.lastDay) bits.push('من ' + shortDay(w.since) + ' لـ ' + shortDay(w.lastDay));
    if (w.days) bits.push(arNum(w.days) + ' يوم');
    if (w.group) bits.push('تجميع ' + (GROUP_AR[w.group] || w.group));
    return bits.join(' · ');
  }

  function trafficCards(a) {
    if (!a || !a.connected) {
      var why = a && a.reason === 'unavailable' ? 'بيانات Vercel مش متاحة مؤقتًا.'
        : a && a.reason === 'bad_range' ? 'الفترة المختارة مش صالحة.'
        : 'لوحة التحكم لسه مش متصلة بتقارير Vercel.';
      return '<div class="card"><h3>زيارات الموقع</h3><p class="hint">' + why + '</p></div>';
    }
    var w = a.window || {};
    var r = state.range;
    var h = '<div class="card hot"><div class="sec"><h3>زيارات الموقع</h3><span class="more plain">Vercel · Web Analytics</span></div>';
    h += '<div class="chips tight">' + RANGES.map(function (x) {
      var on = (!r.since && r.days === x.d) ? ' on' : '';
      return '<button class="chip' + on + '" data-act="range" data-days="' + x.d + '">' + x.label + '</button>';
    }).join('') + '<button class="chip' + (r.since ? ' on' : '') + '" data-act="range-custom">مخصص</button></div>';
    if (state.customOpen) {
      h += '<div class="rngcustom"><input type="date" id="rgSince" value="' + esc(r.since || w.since || '') + '" max="' + esc(w.lastDay || '') + '">' +
        '<span>←</span><input type="date" id="rgUntil" value="' + esc(r.until || w.lastDay || '') + '" max="' + esc(w.lastDay || '') + '">' +
        '<button class="mini pri" data-act="apply-range">تطبيق</button></div>';
    }
    h += '<div class="chips tight sm">' + GROUPS.map(function (g) {
      return '<button class="chip' + (r.group === g[0] ? ' on' : '') + '" data-act="group" data-group="' + g[0] + '">' + g[1] + '</button>';
    }).join('') + '</div>';
    h += '<div class="kpis"><div class="kpi"><div class="n">' + num(a.visitors) + '</div><div class="l">' +
      (a.visitorsAreDailySum ? 'زوار (مجموع يومي)' : 'زوار') + '</div></div>' +
      '<div class="kpi"><div class="n">' + num(a.pageviews) + '</div><div class="l">مشاهدات الصفحات</div></div></div>';
    if (state.metricsBusy) h += '<div class="hint">بحدّث الأرقام…</div>';
    else if (state.metricsErr) h += '<div class="hint">مش قادر أجيب الفترة دي: ' + esc(state.metricsErr) + '</div>';
    var series = (a.series || []).map(function (p) { return p.visitors; });
    if (series.length) {
      h += chart(series) + '<div class="axis"><span>' + shortDay(w.since || (a.series[0] || {}).t) + '</span><span>' + shortDay(w.lastDay || (a.series[a.series.length - 1] || {}).t) + '</span></div>';
    } else h += '<div class="hint">مفيش زيارات متسجلة في الفترة دي.</div>';
    h += '<div class="hint">' + trafficWindow(w) + (w.clamped ? ' · الفترة اتقصّت' : '') + '</div>' + coverageLine(a.coverage) + '</div>';

    var pages = (a.pages || []);
    h += '<div class="card"><div class="sec"><h3>أكثر الصفحات مشاهدة</h3><span class="more plain">مشاهدات</span></div>' +
      (pages.length ? bars(pages, 'path', 'pageviews') : '<div class="hint">مفيش صفحات اتسجلت في الفترة دي.</div>') + '</div>';

    var src = (a.sources || []).map(function (x) { return { name: x.source || 'مباشر', visitors: x.visitors }; });
    h += '<div class="card"><div class="sec"><h3>مصادر الزيارات</h3><span class="more plain">زوار</span></div>' +
      (src.length ? bars(src, 'name', 'visitors') : '<div class="hint">مفيش مصادر متسجلة في الفترة دي.</div>') + '</div>';
    return h;
  }

  /* بندقق منين كل يوم جه: مخزننا ولا الـAPI، وبندكر الأيام الناقصة بدل ما نكتب صفر */
  function coverageLine(c) {
    if (!c) return '';
    var bits = [];
    if (c.stored) bits.push('من مخزننا ' + arNum(c.stored) + ' يوم');
    if (c.live) bits.push('مباشر من Vercel ' + arNum(c.live) + ' يوم');
    if (c.preStart) bits.push('قبل بداية التتبع ' + arNum(c.preStart) + ' يوم (أصفار)');
    var h = '<div class="hint">' + bits.join(' · ') + '</div>';
    if (c.trackingStart) h += '<div class="hint">التتبع بيبدأ من ' + shortDay(c.trackingStart) + ' — الأيام اللي قبله بتتحسب صفر، مش ناقصة.</div>';
    var failedMap = {};
    (c.failed || []).forEach(function (f) { failedMap[f.day] = f; });
    var notFailed = function (d) { return !failedMap[d]; };
    var retry = (c.missingRetryable || []).filter(notFailed);
    var gone = (c.missingPermanent || []).filter(notFailed);
    if (retry.length) {
      var list = retry.slice(0, 4).map(shortDay).join('، ');
      if (retry.length > 4) list += ' وغيرها';
      h += '<div class="banner info"><div>!</div><div><b>أيام من بعد بداية التتبع مش متسجلة: ' + arNum(retry.length) + '.</b> ' +
        list + ' — بتتعاد تلقائي كل ليلة ٣:٠٠ UTC لحد ما تتسجل.</div></div>';
    }
    if (gone.length) {
      var gl = gone.slice(0, 4).map(shortDay).join('، ');
      if (gone.length > 4) gl += ' وغيرها';
      h += '<div class="banner info"><div>!</div><div><b>أيام أقدم من نافذة Vercel ومش متسجلة عندنا: ' + arNum(gone.length) + '.</b> ' +
        gl + ' — الأرقام دي مش صفر، هي مش موجودة ومش هتتجاب تاني من Vercel.</div></div>';
    }
    if ((c.failed || []).length) {
      var fl = c.failed.slice(0, 3).map(function (f) { return shortDay(f.day) + ' (' + esc(f.reason) + ')'; }).join('، ');
      if (c.failed.length > 3) fl += ' وغيرها';
      h += '<div class="banner info"><div>!</div><div><b>أيام فشلت لقطتها: ' + arNum(c.failed.length) + '.</b> ' + fl +
        ' — مسجلة كفشل مش صفر، والكرون بيعيد المحاولة كل ليلة.</div></div>';
    }
    if (c.liveError) h += '<div class="hint">قراءة الـAPI المباشرة فشلت دلوقتي؛ المعروض من المخزن بس.</div>';
    if (c.oldestStored) h += '<div class="hint">أقدم يوم متسجل: ' + c.oldestStored + '</div>';
    return h;
  }

  function setRange(patch) {
    state.range = Object.assign({ days: 30, group: 'day', since: '', until: '' }, state.range, patch);
    var q = state.range.since && state.range.until
      ? 'since=' + encodeURIComponent(state.range.since) + '&until=' + encodeURIComponent(state.range.until)
      : 'days=' + encodeURIComponent(state.range.days);
    state.metricsBusy = true; state.metricsErr = null; render();
    api('/api/metrics?' + q + '&group=' + encodeURIComponent(state.range.group))
      .then(function (d) { state.metrics = d; state.metricsBusy = false; render(); })
      .catch(function (e) { state.metricsErr = (e && e.message) || 'خطأ'; state.metricsBusy = false; render(); });
  }

  /* ---------- views ---------- */
  function viewOverview() {
    var o = state.data.overview, s = o.search, sec = o.security;
    var a = (state.metrics && state.metrics.ok) ? state.metrics : o.analytics;
    var h = trafficCards(a);

    if (s.connected) {
      h += '<div class="card"><div class="sec"><h3>أداء بحث جوجل</h3><span class="more plain">٢٨ يوم · بيانات نهائية</span></div><div class="kpis">' +
        [['نقرات',num(s.clicks)],['مرات الظهور',num(s.impressions)],['نسبة النقر',s.ctr == null ? '—' : (s.ctr*100).toFixed(1)+'%'],['متوسط الترتيب',s.position == null ? '—' : s.position.toFixed(1)]].map(function(metric){
          return '<div class="kpi"><div class="n">'+metric[1]+'</div><div class="l">'+metric[0]+'</div></div>';
        }).join('') + '</div></div>';
    } else h += '<div class="card"><h3>أداء بحث جوجل</h3><p class="hint">' + (s.reason === 'unavailable' ? 'بيانات Search Console مش متاحة دلوقتي. اتأكد من الإذن والربط.' : 'محتاج صلاحية قراءة من Search Console عشان الأرقام تظهر هنا.') + '</p></div>';

    h += '<div class="card"><div class="sec"><h3>صحة السيو</h3><span class="more" data-go="seo">افتح القسم</span></div>' +
      '<div class="score"><div class="ring"><b>' + (o.seo.score == null ? '—' : o.seo.score) + '</b></div><div class="check">' +
      o.seo.issues.map(function (i) { return '<div><s>✕</s> ' + esc(i) + '</div>'; }).join('') + '</div></div></div>';

    h += '<div class="qa"><button class="pri" data-go="projects">+ مشروع جديد</button>' +
      '<button data-go="seo">تعديل السيو</button><button data-act="backup">نسخة احتياطية</button></div>';
    return h;
  }

  /* ---------- محرّر المحتوى (نسخة المعاينة) ---------- */
  function inField(id, f, val, ph, dir) {
    return '<input class="ed" data-id="' + id + '" data-f="' + f + '" placeholder="' + esc(ph || '') + '"' +
      (dir ? ' dir="' + dir + '"' : '') + ' value="' + esc(val == null ? '' : val) + '">';
  }
  function biRow(id, base, label, obj) {
    var o = (obj && typeof obj === 'object') ? obj : { ar: obj || '', en: '' };
    return '<div class="edrow"><span class="edlbl">' + esc(label) + '</span>' +
      '<div class="edcols">' + inField(id, base + '.ar', o.ar, 'عربي') + inField(id, base + '.en', o.en, 'English', 'ltr') + '</div></div>';
  }
  function edRow(id, f, label, val, ph, dir) {
    return '<div class="edrow"><span class="edlbl">' + esc(label) + '</span>' +
      '<div class="edcols">' + inField(id, f, val, ph, dir) + '</div></div>';
  }
  function collectFields(id) {
    var out = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-id="' + id + '"]'), function (inp) {
      var f = inp.getAttribute('data-f');
      if (!f) return;
      var v = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (f === 'year' && /^\d{4}$/.test(String(v).trim())) { v = Number(String(v).trim()); }
      if (f.indexOf('.') > 0) { var p = f.split('.'); out[p[0]] = out[p[0]] || {}; out[p[0]][p[1]] = v; }
      else out[f] = v;
    });
    return out;
  }
  function saving(btn, fn) {
    if (btn) { btn.disabled = true; }
    var done = function (msg, ok) {
      if (btn) btn.disabled = false;
      toast(msg);
      if (ok) load();
    };
    try { fn().then(function (d) { done(d && d.commit && !d.pr && state.view !== 'security' ? 'اتحفظت على الفرع، بس تأكد من طلب المراجعة على GitHub.' : 'اتحفظت على فرع المراجعة، مش على الموقع على طول.', true); })
      .catch(function (e) { done('مش اتحفظت: ' + (e && e.message ? e.message : e)); }); }
    catch (e) { done('مش اتحفظت: ' + e.message); }
  }
  function viewProjects() {
    var p = state.data.projects;
    var h = '<div class="banner info"><div>\u2726</div><div>التعديلات بتتحفظ على فرع <b dir="ltr">' + esc(p.branch) + '</b> ' +
      'وبتفتح طلب مراجعة، مش على الموقع على طول. تقدر ترجع أي نسخة من الريبو.</div></div>';
    h += '<div class="card"><div class="sec"><h3>المشاريع</h3><span class="more plain">' + p.published + ' منشور \u00b7 ' + p.hidden + ' مخفي' + (p.dirty ? ' \u00b7 ' + (p.pending || 1) + ' تعديل مستني المراجعة' : '') + '</span></div>';
    if (!p.items.length) {
      h += '<div class="hint">مفيش مشاريع مقروءة من الريبو. لو التوكن مش متظبط، الشاشة دي مش هتقدر تقرا أو تكتب.</div>';
    }
    h += p.items.map(function (it, i) {
      var id = it._id || ('p' + i);
      var live = it.status === 'published';
      var pending = !!p.dirty;
      return '<div class="editor" data-drop="project">' +
        '<div class="edhead">' +
          '<span class="drag-handle" draggable="true" data-drag="project" data-id="' + id + '" title="اسحب لتغيير الترتيب" aria-label="اسحب لتغيير الترتيب">\u2630</span>' +
          '<b>' + esc((it.title && it.title.ar) || (it.title && it.title.en) || ('مشروع ' + (i + 1))) + '</b>' +
          '<span class="tag ' + (live ? 'ok' : 'neutral') + '">' + (live ? 'على الموقع' : 'مسودة') + '</span>' +
          (pending ? '<span class="tag warn">مستني مراجعة</span>' : '') +
          '<span class="tag neutral" dir="ltr">' + esc(id) + '</span></div>' +
        biRow(id, 'title', 'العنوان', it.title) +
        biRow(id, 'categoryLabel', 'التصنيف', it.categoryLabel) +
        edRow(id, 'category', 'مفتاح التصنيف', it.category, 'social / logo / print') +
        biRow(id, 'description', 'الوصف', it.description) +
        biRow(id, 'tools', 'الأدوات', it.tools) +
        edRow(id, 'image', 'رابط الصورة', it.image, '/assets/projects/…', 'ltr') +
        '<div class="edrow upload-row"><label class="edlbl" for="upload-' + id + '">صورة من الجهاز</label>' +
          '<div class="upload-controls"><input type="file" id="upload-' + id + '" class="ed upload-file" accept="image/jpeg,image/png,image/webp"' + (DEMO ? ' disabled' : '') + '>' +
          '<span class="hint upload-status" aria-live="polite">JPG أو PNG أو WebP. بتتقص تلقائي على نسبة غلاف الموقع (٨٠٨×٦٣٢) وبتترفع مع الحفظ.</span>' +
          '<img class="upload-preview" alt="معاينة الصورة" hidden></div></div>' +
        edRow(id, 'link', 'الرابط', it.link, 'https://www.behance.net/gallery/…', 'ltr') +
        edRow(id, 'year', 'السنة', it.year, '2026') +
        '<div class="edrow"><span class="edlbl">ظهور</span><div class="edcols edinline">' +
          '<label class="chk"><input type="checkbox" data-id="' + id + '" data-f="featured"' + (it.featured ? ' checked' : '') + '> مميز</label>' +
          '<select class="ed" data-id="' + id + '" data-f="status">' +
            '<option value="published"' + (it.status === 'published' ? ' selected' : '') + '>منشور</option>' +
            '<option value="hidden"' + (it.status !== 'published' ? ' selected' : '') + '>مخفي</option>' +
          '</select></div></div>' +
        '<div class="edbtns">' +
          '<button class="pri" data-act="save-project" data-id="' + id + '">احفظ</button>' +
          '<button data-act="move-project" data-id="' + id + '" data-dir="up">\u2191</button>' +
          '<button data-act="move-project" data-id="' + id + '" data-dir="down">\u2193</button>' +
          '<button data-act="dup-project" data-id="' + id + '">نسخة</button>' +
          '<button class="danger" data-act="del-project" data-id="' + id + '">احذف</button>' +
        '</div></div>';
    }).join('');
    h += '</div>';
    var bh = state.data.behance;
    if (bh) {
      var off = bh.items.filter(function (x) { return !x.onSite; });
      var gone = bh.items.filter(function (x) { return x.missingSince; });
      var d = bh.lastDiff || null;
      var hist = bh.history || [];
      var day = function (iso) {
        if (!iso) return '—';
        var dt = new Date(iso);
        if (isNaN(dt.getTime())) return arNum(String(iso).slice(0, 10));
        try { return dt.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }); }
        catch (e) { return arNum(String(iso).slice(0, 10)); }
      };
      h += '<div class="card"><div class="sec"><h3>من بيهانس</h3><span class="more plain">' +
        arNum(bh.items.length) + ' مشروع · آخر تحديث ' + day(bh.fetchedAt) + '</span></div>';
      if (d) {
        var bits = [];
        if (d.added.length) bits.push(arNum(d.added.length) + ' جديد');
        if (d.removed.length) bits.push(arNum(d.removed.length) + ' اختفى');
        if (d.renamed.length) bits.push(arNum(d.renamed.length) + ' اتغيّر اسمه');
        if (!bits.length) bits.push('مفيش تغيير');
        h += '<div class="hint">آخر تحديث ' + day(d.at) + ' · ' + bits.join(' · ') + '</div>';
        if (d.added.length) h += '<div class="hint">جديد: ' + d.added.map(function (x) { return esc(x.title); }).join(' · ') + '</div>';
        if (d.removed.length) h += '<div class="hint">اختفى من بيهانس: ' + d.removed.map(function (x) { return esc(x.title); }).join(' · ') + '</div>';
        if (d.renamed.length) h += '<div class="hint">أسماء اتغيرت: ' + d.renamed.map(function (x) { return esc(x.from) + ' ← ' + esc(x.to); }).join(' · ') + '</div>';
      } else {
        h += '<div class="hint">مفيش سجل تغييرات لسه.</div>';
      }
      if (off.length) {
        h += off.map(function (x) {
          return '<div class="pg"><div class="t"><b>' + esc(x.title) + '</b><span dir="ltr">' + esc(x.url.replace('https://www.behance.net/gallery/', 'gallery/')) + '</span></div>' +
            '<button class="tag warn" data-act="bh-add" data-id="' + esc(x.id) + '">أضف كمسودة</button></div>';
        }).join('');
      } else {
        h += '<div class="hint">كل مشاريع بيهانس (' + arNum(bh.items.length) + ') موجودة على الموقع بالفعل.</div>';
      }
      if (gone.length) {
        h += '<div class="hint">' + arNum(gone.length) + ' مشروع مختفي من بيهانس ولسه على الموقع: ' +
          gone.map(function (x) { return esc(x.title) + ' (' + day(x.missingSince) + ')'; }).join(' · ') + '</div>';
      }
      if (bh.items.length) {
        h += '<details><summary class="hint">كل مشاريع بيهانس (' + arNum(bh.items.length) + ')</summary>' +
          bh.items.map(function (x) {
            var st = x.missingSince ? 'مختفي من بيهانس'
              : (x.onSite ? (x.siteStatus === 'published' ? 'على الموقع' : 'على الموقع (مخفي)') : 'مش على الموقع');
            return '<div class="pg"><div class="t"><b>' + esc(x.title) + '</b><span class="hint">' + st + ' · اتصوّر ' + day(x.lastSeen) + '</span></div></div>';
          }).join('') + '</details>';
      }
      if (hist.length) {
        h += '<div class="hint">آخر التحديثات: ' + hist.map(function (r) {
          return day(r.at) + ' (+' + arNum(r.added) + ' / -' + arNum(r.removed) + ')';
        }).join(' · ') + '</div>';
      }
      h += '<div class="qa"><button data-act="bh-refresh">حدّث القائمة من بيهانس</button></div></div>';
    }
    h += '<div class="qa"><button class="pri" data-act="new-project">+ مشروع جديد</button></div>';
    return h;
  }

  function viewSeo() {
    var s = state.data.seo;
    var bad = (s.checks || []).filter(function (c) { return c.state !== 'ok'; });
    var v = s.values || {};
    var h = '<div class="card hot"><div class="score"><div class="ring" style="width:56px;height:56px"><b>' + (s.score == null ? '\u2014' : s.score) + '</b></div>' +
      '<div style="flex:1"><div style="font-size:12px;font-weight:800;margin-bottom:4px">' + bad.length + ' حاجات تتحسّن بس</div>' +
      '<div class="check" style="line-height:1.8">' + bad.map(function (c) {
        return '<div><s>\u2715</s> ' + esc(c.label) + '</div>'; }).join('') + '</div></div></div></div>';

    h += '<div class="card"><div class="sec"><h3>العنوان والوصف</h3><span class="more plain">' + (s.fetchedAt ? 'اتقرأ ' + esc(String(s.fetchedAt).slice(0, 10)) : '') + '</span></div>';
    h += '<div id="seoForm">' +
      edRow('seo', 'title', 'العنوان — عربي', v.title, '60 حرف') +
      edRow('seo', 'description', 'الوصف — عربي', v.description, '160 حرف') +
      edRow('seo', 'titleEn', 'العنوان — إنجليزي', v.titleEn, '60 حرف', 'ltr') +
      edRow('seo', 'descriptionEn', 'الوصف — إنجليزي', v.descriptionEn, '160 حرف', 'ltr') +
      edRow('seo', 'keywords', 'كلمات مفتاحية — عربي', v.keywords, 'بفاصلة') +
      edRow('seo', 'keywordsEn', 'كلمات مفتاحية — إنجليزي', v.keywordsEn, 'comma separated', 'ltr') +
      edRow('seo', 'ogImage', 'صورة المشاركة', v.ogImage, '/assets/og-image.png', 'ltr') +
      '</div>';
    h += '<div class="qa"><button class="pri" data-act="save-seo">احفظ حقول السيو</button></div></div>';

    h += '<div class="card"><div class="sec"><h3>القياسات الحالية</h3><span class="more plain">من الموقع الحي</span></div>' +
      (s.fields || []).map(function (f) {
        var cls = f.state === 'ok' ? 'ok' : (f.state === 'warn' ? 'warn' : 'bad');
        var txt = f.max ? (f.len + '/' + f.max) : 'فاضي';
        return '<div class="pg"><div class="t"><b>' + esc(f.label) + '</b><span>' + esc(f.note) + '</span></div>' +
          '<div class="tag ' + cls + '">' + txt + '</div></div>';
      }).join('') + '</div>';

    h += '<div class="card"><div class="sec"><h3>بيحصل لوحده</h3><span class="more plain">مش محتاج تلمسه</span></div>' +
      '<div class="auto"><span>Sitemap</span><span>Schema للمشاريع</span><span>عربي + إنجليزي</span><span>ضغط الصور</span>' +
      '<span>canonical</span><span>سرعة الصفحة</span></div></div>';

    h += '<div class="qa"><button data-act="gsc">افتح Search Console</button></div>';
    return h;
  }

  /* ---------- محتوى الموقع (كل أقسام data.json) ---------- */
  var CONTENT_GROUPS = [
    { key: 'profile', label: 'الملف الشخصي وحسابات التواصل', kind: 'object' },
    { key: 'stats', label: 'الأرقام', kind: 'array' },
    { key: 'skills', label: 'المهارات', kind: 'array' },
    { key: 'services', label: 'الخدمات', kind: 'array' },
    { key: 'sections', label: 'أقسام الصفحة', kind: 'array' },
    { key: 'layout', label: 'الشكل واللايوت', kind: 'object' },
    { key: 'features', label: 'خصائص الموقع', kind: 'object' },
    { key: 'theme', label: 'الثيم', kind: 'scalar' },
    { key: 'contactNote', label: 'ملاحظة التواصل', kind: 'scalar' }
  ];

  function cIn(path, val, ph, dir, kind) {
    return '<input class="ed" data-cpath="' + esc(path) + '"' + (kind ? ' data-ckind="' + kind + '"' : '') +
      (dir ? ' dir="' + dir + '"' : '') + ' placeholder="' + esc(ph || '') + '" value="' + esc(val == null ? '' : val) + '">';
  }
  function cVal(path, val) {
    if (val && typeof val === 'object' && !Array.isArray(val) && ('ar' in val || 'en' in val)) {
      return '<div class="edcols">' + cIn(path + '.ar', val.ar, 'عربي') + cIn(path + '.en', val.en, 'English', 'ltr') + '</div>';
    }
    if (typeof val === 'boolean') {
      return '<label class="chk"><input type="checkbox" data-cpath="' + esc(path) + '" data-ckind="bool"' + (val ? ' checked' : '') + '> مفعّل</label>';
    }
    if (Array.isArray(val)) {
      var flat = val.map(function (x) { return (x && typeof x === 'object') ? (x.ar || x.en || '') : x; }).join(' | ');
      return '<div class="edcols">' + cIn(path, flat, 'قيم مفصولة بـ |', '', 'arr') + '</div>';
    }
    if (val && typeof val === 'object') {
      return Object.keys(val).map(function (k) {
        return '<div class="edrow"><span class="edlbl">' + esc(k) + '</span>' + cVal(path + '.' + k, val[k]) + '</div>';
      }).join('');
    }
    return '<div class="edcols">' + cIn(path, val, '') + '</div>';
  }
  function toArrays(v) {
    if (Array.isArray(v)) return v.map(toArrays);
    if (v && typeof v === 'object') {
      var ks = Object.keys(v);
      if (ks.length && ks.every(function (k) { return /^\d+$/.test(k); })) {
        return ks.sort(function (a, b) { return Number(a) - Number(b); }).map(function (k) { return toArrays(v[k]); });
      }
      var o = {};
      ks.forEach(function (k) { o[k] = toArrays(v[k]); });
      return o;
    }
    return v;
  }
  function cSet(obj, toks, v) {
    var o = obj;
    for (var i = 0; i < toks.length - 1; i++) {
      if (o[toks[i]] == null) o[toks[i]] = {};
      o = o[toks[i]];
    }
    o[toks[toks.length - 1]] = v;
  }
  function cCollect(root) {
    var out = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-cpath^="' + root + '."], [data-cpath="' + root + '"]'), function (inp) {
      var path = inp.getAttribute('data-cpath');
      var kind = inp.getAttribute('data-ckind');
      if (!f) return;
      var v = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (kind === 'arr') v = String(v).split('|').map(function (x) { return x.trim(); }).filter(Boolean);
      cSet(out, path.split('.'), v);
    });
    return toArrays(out);
  }
  function viewContent() {
    var c = state.data.content;
    if (!c) {
      if (!state.contentLoading) { state.contentLoading = true; loadContent(); }
      return '<div class="card"><div class="skeleton" style="width:60%;margin-bottom:10px"></div><div class="skeleton" style="width:90%"></div></div>';
    }
    var h = '<div class="banner info"><div>\u2726</div><div>كل حفظ بيتحول لطلب مراجعة على فرع، ومش بيلمس الموقع على طول.</div></div>';
    h += CONTENT_GROUPS.map(function (g) {
      var val = c[g.key];
      if (val == null) return '';
      if (g.kind === 'array') {
        var items = Array.isArray(val) ? val : [];
        return '<div class="card"><div class="sec"><h3>' + esc(g.label) + '</h3><span class="more plain">' + items.length + '</span></div>' +
          items.map(function (it, i) {
            return '<div class="editor"><div class="edhead"><b>' + esc(g.label) + ' ' + (i + 1) + '</b>' +
              '<span class="tag neutral" dir="ltr">' + i + '</span></div>' +
              cVal(g.key + '.' + i, it) +
              '<div class="edbtns">' +
                '<button data-act="content-move" data-key="' + g.key + '" data-i="' + i + '" data-dir="up">\u2191</button>' +
                '<button data-act="content-move" data-key="' + g.key + '" data-i="' + i + '" data-dir="down">\u2193</button>' +
                '<button data-act="content-dup" data-key="' + g.key + '" data-i="' + i + '">نسخة</button>' +
                '<button class="danger" data-act="content-del" data-key="' + g.key + '" data-i="' + i + '">احذف</button>' +
              '</div></div>';
          }).join('') +
          '<div class="qa"><button data-act="content-add" data-key="' + g.key + '">+ أضف</button>' +
          '<button class="pri" data-act="content-save" data-key="' + g.key + '">احفظ ' + esc(g.label) + '</button></div></div>';
      }
      return '<div class="card"><div class="sec"><h3>' + esc(g.label) + '</h3></div>' +
        cVal(g.key, val) +
        '<div class="qa"><button class="pri" data-act="content-save" data-key="' + g.key + '">احفظ ' + esc(g.label) + '</button></div></div>';
    }).join('');
    return h;
  }
  function loadContent() {
    api('/api/content').then(function (d) {
      state.data.content = d.data; state.data.contentVersion = d.version; state.contentLoading = false; render();
    }).catch(function (e) {
      state.contentLoading = false; state.contentError = e.message; toast('مش قادر أقرا المحتوى: ' + e.message); render();
    });
  }
  function contentMutate(key, fn) {
    var c = state.data.content; if (!c) return;
    var arr = c[key];
    if (!Array.isArray(arr)) return;
    fn(arr);
    render();
  }

  function viewSecurity() {
    var s = state.data.security;
    var h = '';
    h += '<div class="card hot"><div class="sec"><h3>آخر دخول</h3><div class="tag ok">ناجح</div></div>' +
      '<div class="pg" style="border:0;padding:0"><div class="t"><b>' + esc(s.lastLogin ? s.lastLogin.device : 'مفيش دخول مسجل') + '</b>' +
      '<span>' + esc(s.lastLogin ? (s.lastLogin.at + ' · ' + s.lastLogin.place) : '') + '</span></div>' +
      '<div class="tag ' + (s.lock.locked ? 'bad' : 'neutral') + '">' + (s.lock.locked ? 'مقفول' : 'مفيش قفل') + '</div></div>' +
      '<div class="hint" style="margin-top:9px">محاولات فاشلة النهاردة: ' + s.failedToday + ' من ' + s.lock.max + ' قبل القفل ١٥ دقيقة.</div></div>';

    h += '<div class="card"><div class="sec"><h3>خطوة التحقق التانية</h3><div class="tag ' + (s.twofa.enabled ? 'ok' : 'bad') + '">' +
      (s.twofa.enabled ? 'مفعّلة' : 'مقفولة') + '</div></div>' +
      '<div class="hint">' + esc(s.twofa.method) + ' · أكواد استرجاع متبقية: <b>' + (s.twofa.recoveryLeft == null ? '—' : s.twofa.recoveryLeft) + '</b> من ١٠</div></div>';

    h += '<div class="card"><div class="sec"><h3>الجلسات المفتوحة</h3><span class="more plain">' + s.sessions.length + '</span></div>' +
      s.sessions.map(function (x) {
        return '<div class="pg"><div class="t"><b>' + esc(x.device) + (x.current ? ' · <span style="color:#f59e0b;font-size:9px">الجلسة دي</span>' : '') + '</b>' +
          '<span dir="ltr">' + esc(x.ip) + ' · ' + esc(x.at) + '</span></div>' +
          '<div class="tag neutral">' + esc(x.place) + '</div></div>';
      }).join('') + '</div>';

    h += '<div class="card"><div class="sec"><h3>سجل الدخول</h3><span class="more plain">آخر ٥٠</span></div>' +
      s.log.map(function (l) {
        return '<div class="pg"><div class="t"><b>' + esc(l.device) + '</b><span>' + esc(l.at) + ' · ' + esc(l.place) + '</span></div>' +
          '<div class="tag ' + (l.result === 'ok' ? 'ok' : 'bad') + '">' + (l.result === 'ok' ? 'دخول' : (l.reason || 'فشل')) + '</div></div>';
      }).join('') + '</div>';

    h += '<div class="card"><div class="sec"><h3>الباك أب</h3><span class="more plain">يومي ٢:٠٠ ص</span></div>' +
      s.backups.map(function (b) {
        return '<div class="pg"><div class="t"><b dir="ltr">' + esc(b.id) + '</b><span>' + esc(b.at) + ' · ' + esc(b.size) + ' · ' + b.files + ' ملف</span></div>' +
          '<div class="tag ok">جاهزة</div></div>';
      }).join('') + '</div>';

    h += '<div class="qa"><button class="danger" data-act="revoke-all">اقفل كل الأجهزة</button>' +
      '<button data-act="backup-now">باك أب دلوقتي</button></div>';
    h += '<div class="note">لو ضاع الموبايل: كود الاسترجاع محفوظ برّه الموبايل، وتقدر من أي جهاز تقفل كل الجلسات بكبسة.</div>';
    return h;
  }

  function viewSettings() {
    var s = state.data.site;
    var h = '<div class="card"><div class="sec"><h3>الموقع</h3></div>' +
      '<div class="pg"><div class="t"><b>الرابط</b><span dir="ltr">' + esc(s.url) + '</span></div></div>' +
      '<div class="pg"><div class="t"><b>الريبو</b><span dir="ltr">' + esc(s.repo) + '</span></div><div class="tag ok">متصل</div></div>' +
      '<div class="pg"><div class="t"><b>فرع التعديلات</b><span dir="ltr">' + esc(s.workBranch) + '</span></div><div class="tag neutral">مش على main</div></div></div>';

    h += '<div class="card"><div class="sec"><h3>الأرقام</h3><div class="tag warn">محتاج ربط</div></div>' +
      '<div class="hint">بيانات الزيارات من Vercel، وبيانات البحث من Google Search Console. مفاتيح الربط محفوظة على السيرفر بس.</div>' +
      '<div class="qa"><button data-act="connect-analytics">خطوات الربط</button></div></div>';

    h += '<div class="card"><div class="sec"><h3>الباك أب</h3><div class="tag ok">شغّال</div></div>' +
      '<div class="hint">نسخة يومية من المحتوى وقائمة الصور بتتحفظ في الريبو نفسه، آخر ٣٠ يوم. الاسترجاع بيعمل نسخة جديدة، فتقدر ترجع عنها كمان.</div></div>';

    h += '<div class="card"><div class="sec"><h3>الأمان</h3><div class="tag ok">مفعّل</div></div>' +
      '<div class="hint">كلمة سر + كود تطبيق · جلسة ٨ ساعات · قفل بعد ٥ محاولات · سجل دخول.</div>' +
      '<div class="qa"><button data-act="change-password">تغيير كلمة السر</button></div></div>';

    h += '<div class="qa"><button class="danger" data-act="logout">خروج</button></div>';
    return h;
  }

  var relationLabels = {client:'عميل',collaborator:'اشتغلنا سوا',friend:'صديق',supporter:'متابع وداعم'};
  var commentState = { items: null, next: null, busy: false, error: null, deleteId: null };
  function getComments(offset) {
    if (commentState.busy) return;
    commentState.busy = true;
    commentState.error = null;
    api('/api/comments?offset=' + (offset || 0)).then(function (d) {
      commentState.items = (offset ? commentState.items : []).concat(d.items || []);
      commentState.next = d.next;
    }).catch(function (e) { commentState.error = e.message; }).finally(function () {
      commentState.busy = false;
      if (state.view === 'comments') render();
    });
  }
  function viewComments() {
    if (!commentState.items && !commentState.busy && !commentState.error) getComments(0);
    var h = '<div class="card"><div class="sec"><h3>التعليقات المنشورة</h3><button class="tag neutral" data-act="comments-refresh">حدّث</button></div>' +
      '<p class="hint">التعليقات بتظهر على الموقع فوراً من غير موافقة. الحذف بيشيل التعليق من الموقع.</p>';
    if (commentState.error) h += '<p class="hint" role="status">' + esc(commentState.error) + '</p>';
    if (!commentState.items && commentState.busy) h += '<p class="hint" role="status">بنحمّل التعليقات…</p>';
    if (commentState.items && !commentState.items.length) h += '<p class="hint">مفيش تعليقات لسه.</p>';
    h += (commentState.items || []).map(function (c) {
      var date = new Date(c.date).toLocaleString('ar-EG');
      var avatar = typeof c.photo === 'string' && c.photo.length < 22000 && /^[a-zA-Z0-9+/]+={0,2}$/.test(c.photo) ? '<img class="visitor-avatar" width="36" height="36" alt="" src="data:image/webp;base64,' + c.photo + '">' : '';
      var detail = [c.role, relationLabels[c.relation]].filter(Boolean).join(' · ');
      return '<article class="editor visitor-comment"><div class="edhead">' + avatar + '<b dir="auto">' + esc(c.name) + '</b><span class="hint" dir="auto">' + esc(detail) + '</span>' +
        '<time>' + esc(date) + '</time></div><p dir="auto">' + esc(c.text) + '</p>' +
        '<div class="edbtns">' + (commentState.deleteId === c.id
          ? '<button class="danger" data-act="comment-delete" data-comment-id="' + esc(c.id) + '">أكّد الحذف</button><button data-act="comment-cancel">إلغاء</button>'
          : '<button class="danger" data-act="comment-ask" data-comment-id="' + esc(c.id) + '">احذف التعليق</button>') + '</div></article>';
    }).join('');
    if (commentState.next !== null) h += '<div class="qa"><button data-act="comments-more">تعليقات أكتر</button></div>';
    return h + '</div>';
  }

  var VIEWS = { overview: viewOverview, projects: viewProjects, content: viewContent, comments: viewComments, seo: viewSeo, security: viewSecurity, settings: viewSettings };

  /* ---------- سحب المشاريع لتغيير الترتيب ---------- */
  var dragId = null;
  function clearDropMarks() {
    document.querySelectorAll('.editor.drop-before, .editor.drop-after').forEach(function (r) { r.classList.remove('drop-before', 'drop-after'); });
  }
  document.addEventListener('dragstart', function (e) {
    var h = e.target.closest && e.target.closest('[data-drag="project"]');
    if (!h) return;
    dragId = h.getAttribute('data-id');
    var row = h.closest('.editor');
    if (row) row.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; } catch (x) {}
  });
  document.addEventListener('dragend', function () {
    document.querySelectorAll('.editor.dragging').forEach(function (r) { r.classList.remove('dragging'); });
    clearDropMarks();
    dragId = null;
  });
  document.addEventListener('dragover', function (e) {
    var row = e.target.closest && e.target.closest('[data-drop="project"]');
    if (!row || !dragId) return;
    var id = row.querySelector('[data-drag="project"]');
    if (id && id.getAttribute('data-id') === dragId) return;
    e.preventDefault();
    var r = row.getBoundingClientRect();
    clearDropMarks();
    row.classList.add((e.clientY - r.top) > r.height / 2 ? 'drop-after' : 'drop-before');
  });
  document.addEventListener('drop', function (e) {
    var row = e.target.closest && e.target.closest('[data-drop="project"]');
    if (!row || !dragId) return;
    e.preventDefault();
    var handle = row.querySelector('[data-drag="project"]');
    var target = handle ? handle.getAttribute('data-id') : '';
    var after = row.classList.contains('drop-after');
    var ids = ((state.data && state.data.projects && state.data.projects.items) || []).map(function (it, i) { return it._id || ('p' + i); });
    var from = ids.indexOf(dragId);
    var moved = dragId;
    dragId = null;
    clearDropMarks();
    if (from < 0 || !target || from === ids.indexOf(target)) return;
    ids.splice(from, 1);
    var to = ids.indexOf(target) + (after ? 1 : 0);
    ids.splice(to, 0, moved);
    if (DEMO) { toast('ده عرض للشكل بس. الترتيب بيتحفظ في نسخة التنفيذ.'); return; }
    api('/api/projects', { method: 'POST', body: JSON.stringify({ version: state.data.version, action: 'reorder', order: ids }) })
      .then(function () { toast('اتحفظ الترتيب على فرع المراجعة.'); load(); })
      .catch(function (err) { toast(err.message); });
  });

  /* ---------- render ---------- */
  function render() {
    var sec = SECTIONS.filter(function (s) { return s.id === state.view; })[0] || SECTIONS[0];
    el('title').textContent = sec.title;
    var sub = sec.sub;
    if (state.data && state.data.projects && state.view === 'projects') {
      sub = state.data.projects.published + ' منشور · ' + state.data.projects.hidden + ' مخفي';
    }
    if (state.data && state.data.site && state.view !== 'projects') sub = state.data.site.host || sec.sub;
    el('subtitle').textContent = sub;
    el('chips').innerHTML = SECTIONS.map(function (s) {
      return '<div class="chip' + (s.id === state.view ? ' on' : '') + '" data-go="' + s.id + '">' + s.label + '</div>';
    }).join('');
    el('tabs').innerHTML = SECTIONS.map(function (s) {
      return '<div class="' + (s.id === state.view ? 'on' : '') + '" data-go="' + s.id + '"><span>' + s.icon + '</span>' + s.label + '</div>';
    }).join('');

    if (DEMO) {
      el('live').innerHTML = '<i class="dot"></i> عرض للشكل';
      el('live').className = 'live warn';
      el('footnote').textContent = 'بيانات تجريبية للشكل فقط · الأرقام الحقيقية بعد الربط';
    }

    if (state.loading) {
      el('view').innerHTML = '<div class="card"><div class="skeleton" style="width:60%;margin-bottom:10px"></div>' +
        '<div class="skeleton" style="width:90%;margin-bottom:10px"></div><div class="skeleton" style="width:75%"></div></div>';
      return;
    }
    if (state.error) {
      el('view').innerHTML = '<div class="card"><div class="sec"><h3>مشكلة في التحميل</h3></div>' +
        '<div class="hint">' + esc(state.error) + '</div><div class="qa"><button class="pri" data-act="reload">جرّب تاني</button></div></div>';
      return;
    }
    el('view').innerHTML = (VIEWS[state.view] || viewOverview)();
  }

  /* ---------- actions ---------- */
  var ACTIONS = {
    reload: function () { load(); },
    logout: function () {
      if (DEMO) return toast('ده عرض للشكل بس.');
      api('/api/logout', { method: 'POST' }).then(function () { location.replace(root); });
    },
    'revoke-all': function () {
      if (DEMO) return toast('ده عرض للشكل بس.');
      if (!confirm('تقفل كل الأجهزة؟ هتحتاج تدخل تاني بكلمة السر والكود.')) return;
      api('/api/security', { method: 'POST', body: JSON.stringify({ action: 'revoke-all' }) })
        .then(function () { toast('اتقفلت كل الجلسات.'); location.replace(root); })
        .catch(function (e) { toast(e.message); });
    },
    'backup-now': function () {
      if (DEMO) return toast('ده عرض للشكل بس.');
      api('/api/backup', { method: 'POST', body: JSON.stringify({ action: 'run' }) })
        .then(function () { toast('اتعملت نسخة.'); load(); })
        .catch(function (e) { toast(e.message); });
    },
    backup: function () { state.view = 'security'; render(); },
    'new-project': function () { toast(DEMO ? 'ده عرض للشكل بس.' : 'الفورم هتفتح في نسخة التنفيذ.'); },
    review: function () { toast(DEMO ? 'ده عرض للشكل بس.' : 'هيفتح طلب المراجعة على GitHub.'); },
    'edit-seo': function () { toast(DEMO ? 'ده عرض للشكل بس.' : 'محرر الصفحة في نسخة التنفيذ.'); },
    'save-project': function (el) {
      var id = el.getAttribute('data-id');
      var fields = collectFields(id);
      var file = document.getElementById('upload-' + id);
      var pending = file ? projectImages.get(file) : null;
      if (pending && pending.loading) return toast('استنى لما معاينة الصورة تجهز.');
      var payload = { id: id, fields: fields, version: state.data.version };
      if (pending && pending.base64) payload.imageUpload = pending.base64;
      saving(el, function () { return api('/api/projects', { method: 'PATCH', body: JSON.stringify(payload) }); });
    },
    'new-project': function (el) {
      saving(el, function () {
        return api('/api/projects', { method: 'POST', body: JSON.stringify({ version: state.data.version, action: 'create' }) });
      });
    },
    'dup-project': function (el) {
      saving(el, function () { return api('/api/projects', { method: 'POST', body: JSON.stringify({ version: state.data.version, action: 'duplicate', id: el.getAttribute('data-id') }) }); });
    },
    'del-project': function (el) {
      if (!confirm('تحذف المشروع ده من data.json؟ الحذف بيتم على فرع المراجعة ويرجع بالتراجع.')) return;
      saving(el, function () { return api('/api/projects', { method: 'POST', body: JSON.stringify({ version: state.data.version, action: 'delete', id: el.getAttribute('data-id') }) }); });
    },
    'move-project': function (el) {
      saving(el, function () {
        return api('/api/projects', { method: 'POST', body: JSON.stringify({ version: state.data.version, action: 'move', id: el.getAttribute('data-id'), dir: el.getAttribute('data-dir') }) });
      });
    },
    'bh-add': function (el) {
      saving(el, function () { return api('/api/behance', { method: 'POST', body: JSON.stringify({ version: state.data.version, action: 'add', id: el.getAttribute('data-id') }) }); });
    },
    'save-seo': function (el) {
      saving(el, function () { return api('/api/seo', { method: 'PATCH', body: JSON.stringify({ version: state.data.version, fields: collectFields('seo') }) }); });
    },
    'content-save': function (el) {
      var key = el.getAttribute('data-key');
      var payload = {}; payload[key] = cCollect(key);
      saving(el, function () { return api('/api/content', { method: 'PATCH', body: JSON.stringify({ version: state.data.contentVersion, patch: payload }) }); });
    },
    'content-add': function (el) {
      var key = el.getAttribute('data-key');
      contentMutate(key, function (arr) {
        var sample = arr[0], blank = {};
        if (sample && typeof sample === 'object') {
          Object.keys(sample).forEach(function (k) {
            blank[k] = (typeof sample[k] === 'boolean') ? false : (typeof sample[k] === 'number' ? 0 : (Array.isArray(sample[k]) ? [] : ''));
          });
        }
        arr.push(blank);
      });
    },
    'content-dup': function (el) {
      var key = el.getAttribute('data-key'), i = Number(el.getAttribute('data-i'));
      contentMutate(key, function (arr) { arr.splice(i + 1, 0, JSON.parse(JSON.stringify(arr[i]))); });
    },
    'content-del': function (el) {
      if (!confirm('تحذف العنصر ده؟ الحفظ بعدها هو اللي بيثبت الحذف.')) return;
      var key = el.getAttribute('data-key'), i = Number(el.getAttribute('data-i'));
      contentMutate(key, function (arr) { arr.splice(i, 1); });
    },
    'content-move': function (el) {
      var key = el.getAttribute('data-key'), i = Number(el.getAttribute('data-i'));
      var to = el.getAttribute('data-dir') === 'up' ? i - 1 : i + 1;
      contentMutate(key, function (arr) {
        if (to < 0 || to >= arr.length) return;
        var moved = arr.splice(i, 1)[0]; arr.splice(to, 0, moved);
      });
    },
    'comments-refresh': function () { getComments(0); },
    'comments-more': function () { if (commentState.next !== null) getComments(commentState.next); },
    'comment-ask': function (el) { commentState.deleteId = el.getAttribute('data-comment-id'); render(); },
    'comment-cancel': function () { commentState.deleteId = null; render(); },
    'comment-delete': function (el) {
      if (el.getAttribute('data-comment-id') !== commentState.deleteId) return;
      el.disabled = true;
      api('/api/comments', { method: 'DELETE', body: JSON.stringify({ id: el.getAttribute('data-comment-id') }) })
        .then(function () { toast('التعليق اتحذف من الموقع.'); commentState.deleteId = null; commentState.items = (commentState.items || []).filter(function(c){ return c.id !== el.getAttribute('data-comment-id'); }); render(); getComments(0); })
        .catch(function (e) { el.disabled = false; toast(e.message); });
    },
    gsc: function () { window.open('https://search.google.com/search-console', '_blank', 'noopener'); },
    'connect-analytics': function () { toast('الخطوات في الإعدادات وفي الـREADME.'); },
    'range': function (btn) {
      state.customOpen = false;
      setRange({ days: Number(btn.getAttribute('data-days')) || 30, since: '', until: '' });
    },
    'range-custom': function () { state.customOpen = !state.customOpen; render(); },
    'group': function (btn) { setRange({ group: btn.getAttribute('data-group') || 'day' }); },
    'apply-range': function () {
      var sIn = el('rgSince'), uIn = el('rgUntil');
      var since = sIn && sIn.value, until = uIn && uIn.value;
      if (!since || !until) return toast('اختار تاريخ البداية والنهاية.');
      if (since > until) return toast('تاريخ البداية بعد النهاية.');
      state.customOpen = false;
      setRange({ since: since, until: until });
    },
    'change-password': function () { toast('بيتعمل بسكربت على السيرفر — الخطوات في الـREADME.'); }
  };

  async function prepareImage(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      throw new Error('اختار JPG أو PNG أو WebP، لحد ٢٠ ميجابايت.');
    }
    var url = URL.createObjectURL(file);
    try {
      var image = new Image();
      await new Promise(function (resolve, reject) {
        image.onload = resolve; image.onerror = function () { reject(new Error('الصورة مش مقروءة. اختار ملف تاني.')); }; image.src = url;
      });
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 48 * 1024 * 1024) {
        throw new Error('أبعاد الصورة كبيرة. اختار صورة أصغر.');
      }
      var canvas = document.createElement('canvas');
      var ratio = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      var data = canvas.toDataURL('image/webp', 0.93);
      if (data.length > 2796200) data = canvas.toDataURL('image/webp', 0.78);
      if (data.length > 2796200 || data.indexOf(';base64,') < 0) throw new Error('الصورة بعد التصغير لسه كبيرة. اختار صورة أصغر.');
      return data;
    } finally { URL.revokeObjectURL(url); }
  }

  document.addEventListener('change', async function (e) {
    var input = e.target;
    if (!input.classList.contains('upload-file')) return;
    var wrap = input.closest('.upload-controls');
    var status = wrap.querySelector('.upload-status'), preview = wrap.querySelector('.upload-preview');
    var file = input.files[0];
    projectImages.delete(input);
    preview.hidden = true; preview.removeAttribute('src');
    if (!file) { status.textContent = 'مفيش صورة جديدة مختارة.'; return; }
    var pending = { loading: true };
    projectImages.set(input, pending);
    status.textContent = 'بجهّز المعاينة…';
    try {
      var data = await prepareImage(file);
      if (projectImages.get(input) !== pending) return;
      pending.loading = false;
      pending.base64 = data.split(';base64,')[1];
      preview.src = data; preview.hidden = false;
      status.textContent = 'الصورة جاهزة. احفظ المشروع عشان تروح لفرع المراجعة.';
    } catch (e) {
      if (projectImages.get(input) !== pending) return;
      projectImages.delete(input); input.value = '';
      status.textContent = (e && e.message) || 'الصورة مش مقروءة. اختار ملف تاني.';
    }
  });

  document.addEventListener('click', function (e) {
    var go = e.target.closest('[data-go]');
    if (go) { state.view = go.getAttribute('data-go'); history.replaceState(null, '', '#/' + state.view); render(); window.scrollTo(0, 0); return; }
    var act = e.target.closest('[data-act]');
    if (act) { var fn = ACTIONS[act.getAttribute('data-act')]; if (fn) fn(act); }
  });

  if (new URLSearchParams(location.search).has('measure')) {
    var t = setInterval(function () {
      if (!state.loading) { clearInterval(t); document.title = 'H=' + document.documentElement.scrollHeight; }
    }, 50);
  }

  var hash = (location.hash || '').replace('#/', '');
  if (SECTIONS.some(function (s) { return s.id === hash; })) state.view = hash;
  load();
})();
