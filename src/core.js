/* ============================================
   FileStore — IndexedDB لتخزين الملفات الكبيرة
   ============================================ */
var FileStore = (function () {
    var DB_NAME = 'amahdy_files';
    var STORE_NAME = 'blobs';
    var DB_VERSION = 1;
    var db = null;

    function open() {
        if (db) return Promise.resolve(db);
        return new Promise(function (resolve, reject) {
            var req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = function (e) {
                var d = e.target.result;
                if (!d.objectStoreNames.contains(STORE_NAME)) d.createObjectStore(STORE_NAME);
            };
            req.onsuccess = function (e) { db = e.target.result; resolve(db); };
            req.onerror = function (e) { reject(e.target.error); };
        });
    }

    function put(key, blob) {
        return open().then(function (d) {
            return new Promise(function (resolve, reject) {
                var tx = d.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put(blob, key);
                tx.oncomplete = function () { resolve(); };
                tx.onerror = function (e) { reject(e.target.error); };
            });
        });
    }

    function get(key) {
        return open().then(function (d) {
            return new Promise(function (resolve, reject) {
                var tx = d.transaction(STORE_NAME, 'readonly');
                var req = tx.objectStore(STORE_NAME).get(key);
                req.onsuccess = function (e) { resolve(e.target.result || null); };
                req.onerror = function (e) { reject(e.target.error); };
            });
        });
    }

    function del(key) {
        return open().then(function (d) {
            return new Promise(function (resolve, reject) {
                var tx = d.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).delete(key);
                tx.oncomplete = function () { resolve(); };
                tx.onerror = function (e) { reject(e.target.error); };
            });
        });
    }

    function getURL(key) {
        return get(key).then(function (blob) {
            if (!blob) return null;
            return URL.createObjectURL(blob);
        });
    }

    return { put: put, get: get, del: del, getURL: getURL };
})();

/* ============================================
   Data Manager — حفظ/تحميل من localStorage
   ============================================ */
var DataManager = (function () {
    var DATA_KEY = 'amahdy_site_data';
    var LOGO_KEY = 'amahdy_logo';
    var THEME_KEY = 'amahdy_theme';
    var LAYOUT_KEY = 'amahdy_layout';
    var DIRTY_KEY = 'amahdy_edited_at';
    var remote = null;

    function setRemote(d) { remote = d || null; }
    function getRemote() { return remote; }

    function stampTime(k) {
        try { var v = parseInt(localStorage.getItem(k), 10); return isNaN(v) ? 0 : v; } catch (e) { return 0; }
    }
    function stampSet(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
    function stampClear(k) { try { localStorage.removeItem(k); } catch (e) {} }

    function notifyChange() {
        if (typeof Publisher !== 'undefined' && Publisher && Publisher.schedule) Publisher.schedule();
    }

    var SITE_BASE = (typeof SITE_DATA !== 'undefined' && SITE_DATA) || {};

    function withDefaults(d) {
        var base = SITE_BASE;
        if (!d || typeof d !== 'object') d = {};
        if (!d.seo || typeof d.seo !== 'object') {
            d.seo = JSON.parse(JSON.stringify(base.seo || { title: '', description: '', keywords: '', ogImage: '' }));
        }
        var fb = base.features || {};
        if (!d.features || typeof d.features !== 'object') d.features = JSON.parse(JSON.stringify(fb));
        else Object.keys(fb).forEach(function (k) { if (typeof d.features[k] !== 'boolean') d.features[k] = fb[k]; });
        /* أغلفة المشاريع المستضافة كلها 808×632 — لو الratio اتغيّر (بيانات قديمة/يدوية،
           واللوحة مفيهاش حقل ratio) بنرجّعه لمقاس الملف الحقيقي، وإلا background-size: cover
           هيقصّ الصورة. بيتعمل مع كل load ⇒ العرض والنشر الجاي الاتنين موحّدين. */
        if (Array.isArray(d.projects)) {
            d.projects.forEach(function (p) {
                if (p && typeof p === 'object' && typeof p.image === 'string' &&
                    p.image.indexOf('assets/projects/') === 0) p.ratio = '808/632';
            });
        }
        return d;
    }

    function getDefault() {
        if (remote && remote.profile) return withDefaults(JSON.parse(JSON.stringify(remote)));
        return typeof SITE_DATA !== 'undefined' ? withDefaults(JSON.parse(JSON.stringify(SITE_DATA))) : null;
    }

    function load() {
        try {
            var raw = localStorage.getItem(DATA_KEY);
            if (raw) return withDefaults(JSON.parse(raw));
        } catch (e) {}
        return getDefault();
    }

    function save(data) {
        if (!lsSet(DATA_KEY, JSON.stringify(data))) {
            alert('خطأ في الحفظ — المساحة المحلية ممتلئة');
            return;
        }
        stampSet(DIRTY_KEY, Date.now());
        notifyChange();
    }

    function markPublished() { stampClear(DIRTY_KEY); }

    /* اعتماد النسخة المنشورة فورًا على المتصفح
       ------------------------------------------------------------
       بيحل مشكلة "النسخة المحلية القديمة بتتكتب فوق المنشور":
       بنحط data.json في localStorage + نمسح علامة التعديل المعلّقة
       + الثيم/اللايوت المحليين. الصورة بتفضل زي ما هي (لو محلية
       ولسه ما اتنشرتش). */
    function adoptRemote() {
        if (!remote) return false;
        var stored = false;
        try { stored = lsSet(DATA_KEY, JSON.stringify(remote)); } catch (e) { stored = false; }
        if (!stored) { try { localStorage.removeItem(DATA_KEY); } catch (e) {} }
        stampClear(DIRTY_KEY);
        stampClear(THEME_KEY);
        stampClear(LAYOUT_KEY);
        return true;
    }

    /* تعديل محلي لازم يبقى محفوظ—even لو اتنشر من جهاز تاني.
       بنقارن تاريخ آخر تعديل محلي بالتاريخ المنشور على السيرفر:
       لو المنشور أحدث ⇒ النسخة المحلية مجرد snapshot قديم وبنتبنّى المنشور.
       لو في تعديل محلي غير منشور ⇒ نحترمه ونسيبه زي ما هو. */
    function reconcile() {
        if (!remote) return false;
        var edited = stampTime(DIRTY_KEY);
        if (edited) return false;
        var pub = remote.updatedAt ? new Date(remote.updatedAt).getTime() : 0;
        if (isNaN(pub)) pub = 0;
        var local = null;
        try {
            var raw = localStorage.getItem(DATA_KEY);
            if (raw) local = JSON.parse(raw);
        } catch (e) {}
        var localPub = local && local.updatedAt ? new Date(local.updatedAt).getTime() : 0;
        if (isNaN(localPub)) localPub = 0;
        if (!pub || localPub >= pub) return false;

        /* المنشور أحدث ⇒ نحدّث النسخة المحلية ونمسح الصور/الثيم المخزّنة محليًا */
        var stored = false;
        try { stored = lsSet(DATA_KEY, JSON.stringify(remote)); } catch (e) { stored = false; }
        /* لو مقدرناش نخزن النسخة الجديدة (المساحة ممتلئة) بنمسح النسخة القديمة،
           وإ.loads() هيرجّع من getDefault() اللي بيرجّع remote — أحسن من إني
           أسيب الزائر يفضل شايف نسخة قديمة مخزّنة */
        if (!stored) {
            try { localStorage.removeItem(DATA_KEY); } catch (e) {}
        }
        stampClear(THEME_KEY);
        stampClear(LAYOUT_KEY);
        if (remote.photoUrl) {
            stampClear(LOGO_KEY);
            try {
                if (typeof FileStore !== 'undefined' && FileStore.del) {
                    FileStore.del('profile_logo').catch(function () {});
                }
            } catch (e) {}
        }
        return true;
    }

    /* كتابة آمنة — لو المساحة ممتلئة بتحاول تفضي مكان الصورة الكبيرة */
    function lsSet(key, value) {
        try { localStorage.setItem(key, value); return true; } catch (e) {}
        try {
            var v = localStorage.getItem(LOGO_KEY);
            if (key !== LOGO_KEY && v && v.length > 400000) localStorage.removeItem(LOGO_KEY);
            localStorage.setItem(key, value);
            return true;
        } catch (e2) { return false; }
    }

    /* الصورة محفوظة في IndexedDB — لو localStorage مليان نشيلها من هناك */
    function cleanupOversizedLogo() {
        try {
            var v = localStorage.getItem(LOGO_KEY);
            if (v && v.length > 400000) localStorage.removeItem(LOGO_KEY);
        } catch (e) {}
    }

    function hasLocalLogo() {
        try { return !!localStorage.getItem(LOGO_KEY); } catch (e) { return false; }
    }

    function getLogo() {
        try {
            var v = localStorage.getItem(LOGO_KEY);
            if (v) return v;
        } catch (e) {}
        if (remote && remote.photoUrl) return remote.photoUrl;
        return null;
    }

    function setLogo(dataUrl) {
        if (storeLogo(dataUrl)) {
            if (typeof Publisher !== 'undefined' && Publisher && Publisher.markPhoto) Publisher.markPhoto();
            notifyChange();
            return true;
        }
        return false;
    }

    /* حفظ بدون إشعار (مستخدم أثناء النشر عشان يمنع حلقة) */
    function storeLogo(dataUrl) { return lsSet(LOGO_KEY, dataUrl); }

    function getTheme() {
        try {
            var v = localStorage.getItem(THEME_KEY);
            if (v) return v;
        } catch (e) {}
        if (remote && remote.theme) return remote.theme;
        /* الـfallback لازم يطابق المنشور في data.json، وإلا أول رسم بيختلف
           عن الرسم النهائي = قفزة في الشكل (CLS) لكل زائر جديد */
        return SITE_BASE.theme || null;
    }

    function setTheme(theme) {
        try { localStorage.setItem(THEME_KEY, theme); notifyChange(); } catch (e) {}
    }

    function getLayout() {
        try {
            var raw = localStorage.getItem(LAYOUT_KEY);
            if (raw) return JSON.parse(raw);
        } catch (e) {}
        if (remote && remote.layout) return JSON.parse(JSON.stringify(remote.layout));
        if (SITE_BASE.layout) return JSON.parse(JSON.stringify(SITE_BASE.layout));
        return { cardStyle: 'rounded', heroStyle: 'split', sectionGap: 'md', animations: 'subtle' };
    }

    function setLayout(layout) {
        try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); notifyChange(); } catch (e) {}
    }

    function reset() {
        try {
            localStorage.removeItem(DATA_KEY);
            localStorage.removeItem(LOGO_KEY);
            localStorage.removeItem(LAYOUT_KEY);
            localStorage.removeItem(THEME_KEY);
        } catch (e) {}
    }

    return { load: load, save: save, reconcile: reconcile, markPublished: markPublished, adoptRemote: adoptRemote, getDefault: getDefault, setRemote: setRemote, getRemote: getRemote, hasLocalLogo: hasLocalLogo, getLogo: getLogo, setLogo: setLogo, storeLogo: storeLogo, cleanupOversizedLogo: cleanupOversizedLogo, getTheme: getTheme, setTheme: setTheme, getLayout: getLayout, setLayout: setLayout, reset: reset };
})();

/* ============================================
   RemoteData — يجلب data.json المنشور من الموقع
   ============================================ */
var RemoteData = (function () {
    function loadOnce() {
        if (!window.fetch || window.location.protocol === 'file:') return Promise.resolve(null);
        return new Promise(function (resolve) {
            var done = false;
            // مهلة 20 ثانية — لأن data.json بقى فيها الصورة وممكن يبطأ على النت البطيء
            var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 20000);
            fetch('data.json', { cache: 'no-cache' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (d) {
                    clearTimeout(timer);
                    if (!d || !d.profile) { if (!done) { done = true; resolve(null); } return; }
                    DataManager.setRemote(d);
                    var changed = DataManager.reconcile();
                    if (!done) { done = true; resolve(d); if (changed) applyRemoteData(); }
                    else { applyRemoteData(); } // وصلت بعد المهلة — طبّقها على أي حال
                })
                .catch(function () {
                    clearTimeout(timer);
                    if (!done) { done = true; resolve(null); }
                });
        });
    }

    /* محاولة تانية لو أول جلب فشل (شبكة ضعيفة/قطع مؤقت) — من غير كده
       الزائر بيحسّب نسخة index.html/data.js القديمة المدمجة في الصفحة */
    function load() {
        return loadOnce().then(function (d) {
            if (d) return d;
            return new Promise(function (r) { setTimeout(r, 1500); }).then(loadOnce);
        });
    }
    return { load: load };
})();

/* يبدأ جلب data.json المنشور فور تحميل السكربت */
var remoteReady = RemoteData.load();

/* إشارة "اللايوت اتطبق فعلاً" — الـpreloader بيستناها عشان ما يرسمش
   بقسم غلط الأول ويفتكر بعدين يغيّره (ده كان سبب layout shift كبير). */
var layoutReady = { done: false, cbs: [] };
function markLayoutReady() {
    layoutReady.done = true;
    var c = layoutReady.cbs; layoutReady.cbs = [];
    for (var i = 0; i < c.length; i++) { try { c[i](); } catch (e) {} }
}
function whenLayoutReady() {
    return new Promise(function (resolve) {
        if (layoutReady.done) resolve();
        else layoutReady.cbs.push(resolve);
    });
}

/* TokenVault: توكن GitHub بيتحفظ لجلسة التبويب فقط (sessionStorage). مفيش نسخ احتياطية. */
var TokenVault = (function () {
    /* التوكن بيتحفظ في مكان واحد بس: sessionStorage (بيتمسح لما التبويب يتقفل).
       مفيش نسخة IndexedDB ولا Gist ولا ملف استرجاع. */
    var TOKEN_KEY = 'amahdy_gh_token';

    function statusEl() { return document.getElementById('tokenVaultStatus'); }
    function setStatus(msg, cls) {
        var el = statusEl();
        if (!el) return;
        el.textContent = msg || '';
        el.className = 'admin-hint ' + (cls || '');
    }

    /* تنظيف أي نسخ قديمة من الإصدارات السابقة (localStorage / IndexedDB / معرّف الـGist) */
    function purgeLegacy() {
        try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
        try { localStorage.removeItem('amahdy_gh_gist'); } catch (e) {}
        try {
            if (typeof FileStore !== 'undefined' && FileStore.del) {
                var p = FileStore.del('gh_token_backup');
                if (p && p.catch) p.catch(function () {});
            }
        } catch (e) {}
    }

    function restore() { purgeLegacy(); return Promise.resolve(false); }
    function save() { return Promise.resolve({ ok: true, msg: 'التوكن محفوظ لهذه الجلسة فقط ✓ — هيتمسح لما تقفل التبويب.' }); }
    function clearLocal() {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
        purgeLegacy();
    }

    return { restore: restore, save: save, clearLocal: clearLocal, setStatus: setStatus };
})();

/* أول تحميل للصفحة: لو التوكن اتمسح من localStorage بالغلط
   نرجّعه من النسخة الاحتياطية الداخلية قبل ما اللوحة تتفتح */
TokenVault.restore();

/* ============================================
   Themes
   ============================================ */
(function () {
    var root = document.documentElement;
    var saved = DataManager.getTheme();
    if (saved) root.setAttribute('data-theme', saved);

    document.addEventListener('DOMContentLoaded', function () {
        function updateDots(theme) {
            document.querySelectorAll('.theme-dot, .admin-theme-btn').forEach(function (el) {
                el.classList.toggle('active', el.getAttribute('data-theme') === theme);
            });
        }
        updateDots(saved || root.getAttribute('data-theme') || 'mix');

        document.addEventListener('click', function (e) {
            var btn = e.target.closest('.theme-dot, .admin-theme-btn');
            if (!btn) return;
            var theme = btn.getAttribute('data-theme');
            if (!theme) return;
            root.setAttribute('data-theme', theme);
            DataManager.setTheme(theme);
            updateDots(theme);
            try { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#070a09'); } catch (ex) {}
        });
    });
})();

/* ============================================
   Layout Manager — أشكال الموقع
   ============================================ */
var LayoutManager = (function () {
    var layoutKeys = ['cardStyle', 'heroStyle', 'sectionGap', 'animations', 'font', 'bgPattern'];
    var layoutClasses = {
        cardStyle: { rounded: 'cards-rounded', square: 'cards-square', minimal: 'cards-minimal', glass: 'cards-glass', gradient: 'cards-gradient', compact: 'cards-compact', outline: 'cards-outline' },
        heroStyle: { split: 'hero-split', center: 'hero-center', minimal: 'hero-minimal' },
        sectionGap: { sm: 'gap-sm', md: 'gap-md', lg: 'gap-lg' },
        animations: { none: 'anim-none', subtle: 'anim-subtle', strong: 'anim-strong' },
        font: { cairo: 'font-cairo', noto: 'font-noto', tajawal: 'font-tajawal', almarai: 'font-almarai' },
        bgPattern: { none: 'bg-pattern-none', dots: 'bg-pattern-dots', lines: 'bg-pattern-lines', grid: 'bg-pattern-grid' }
    };

    function apply(layout) {
        var body = document.body;
        layoutKeys.forEach(function (key) {
            if (!layoutClasses[key]) return;
            Object.values(layoutClasses[key]).forEach(function (cls) { body.classList.remove(cls); });
            if (layoutClasses[key][layout[key]]) body.classList.add(layoutClasses[key][layout[key]]);
        });
        // custom accent
        if (layout.customAccent) {
            document.documentElement.style.setProperty('--custom-accent', layout.customAccent);
            document.documentElement.setAttribute('data-accent', 'custom');
        } else {
            document.documentElement.removeAttribute('data-accent');
            document.documentElement.style.removeProperty('--custom-accent');
        }
    }

    function init() {
        var saved = DataManager.getLayout();
        apply(saved);

        function setup() {
            // Layout choice buttons
            document.querySelectorAll('.admin-layout-choices').forEach(function (group) {
                var key = group.getAttribute('data-layout-key');
                if (key === 'customAccent') return;
                var btns = group.querySelectorAll('.admin-layout-btn');
                btns.forEach(function (btn) {
                    if (btn.getAttribute('data-value') === saved[key]) {
                        btn.classList.add('active');
                    } else {
                        btn.classList.remove('active');
                    }
                    btn.addEventListener('click', function () {
                        btns.forEach(function (b) { b.classList.remove('active'); });
                        btn.classList.add('active');
                        var layout = DataManager.getLayout();
                        layout[key] = btn.getAttribute('data-value');
                        DataManager.setLayout(layout);
                        apply(layout);
                    });
                });
            });

            // Custom accent color
            var accentInput = document.getElementById('customAccent');
            var applyBtn = document.getElementById('applyAccent');
            var resetBtn = document.getElementById('resetAccent');
            if (accentInput && applyBtn) {
                if (saved.customAccent) accentInput.value = saved.customAccent;
                applyBtn.addEventListener('click', function () {
                    var layout = DataManager.getLayout();
                    layout.customAccent = accentInput.value;
                    DataManager.setLayout(layout);
                    apply(layout);
                    var orig = applyBtn.textContent;
                    applyBtn.textContent = 'تم التطبيق ✓';
                    applyBtn.classList.add('saved');
                    setTimeout(function () { applyBtn.textContent = orig; applyBtn.classList.remove('saved'); }, 2000);
                });
            }
            if (resetBtn) {
                resetBtn.addEventListener('click', function () {
                    var layout = DataManager.getLayout();
                    delete layout.customAccent;
                    DataManager.setLayout(layout);
                    apply(layout);
                });
            }
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', setup);
        } else {
            setup();
        }
    }

    return { init: init, apply: apply };
})();

/* ============================================
   Scroll Reveal
   ============================================ */
var ScrollReveal = (function () {
    var obs = null;
    function bind() {
        if (!obs) return;
        document.querySelectorAll('.reveal, .reveal-stagger').forEach(function (el) {
            if (el.getAttribute('data-reveal-bound')) return;
            el.setAttribute('data-reveal-bound', '1');
            obs.observe(el);
        });
    }
    function init() {
        if (!('IntersectionObserver' in window)) {
            document.querySelectorAll('.reveal, .reveal-stagger').forEach(function (el) { el.classList.add('revealed'); });
            return;
        }
        obs = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('revealed');
                    obs.unobserve(entry.target);
                }
            });
        }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
        bind();
    }
    /* إعادة رصد بعد أي إعادة رسم للموقع (مثل صورة جديدة) */
    function rescan() { bind(); }
    /* كشف فوري لأي عنصر مرّ بالفعل فوق الشاشة (important عند القفز بالروابط) */
    function forceVisibleUpTo(limitY) {
        document.querySelectorAll('.reveal, .reveal-stagger').forEach(function (el) {
            var r = el.getBoundingClientRect();
            if (r.top < limitY) el.classList.add('revealed');
        });
    }

    return { init: init, rescan: rescan, forceVisibleUpTo: forceVisibleUpTo };
})();

/* ============================================
   Lazy Background Loader
   ------------------------------------------------------------
   صور المشاريع بتتعرض كـ background-image (مش <img>)، فالـ
   loading="lazy" مش شغّال معاها. هنا بنجهّزها بالتقاطري: أول
   ما الكارت يقرب من الشاشة بنحط الخلفية — توفّر تنزيل 6 صور
   دفعة واحدة وتحسّن LCP وINP.
   ============================================ */
var LazyBg = (function () {
    var obs = null;
    function load(el) {
        var src = el.getAttribute('data-bg');
        if (!src) return;
        el.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
        el.removeAttribute('data-bg');
        el.classList.remove('cover-lazy');
        el.classList.add('bg-in');
        if (obs) obs.unobserve(el);
    }
    function bind(scope) {
        var root = scope || document;
        var nodes = root.querySelectorAll ? root.querySelectorAll('[data-bg]') : [];
        if (!nodes.length) return;
        if (!obs) { nodes.forEach(load); return; }
        nodes.forEach(function (el) {
            if (el.getAttribute('data-bg-bound')) return;
            el.setAttribute('data-bg-bound', '1');
            obs.observe(el);
        });
    }
    function init() {
        if (!('IntersectionObserver' in window)) { bind(); return; }
        obs = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) load(entry.target);
            });
        }, { rootMargin: '300px 0px' }); /* نبدأ التنزيل قبل الظهور بـ300px */
        bind();
    }
    function rescan() {
        if (!obs && 'IntersectionObserver' in window) { init(); return; }
        bind();
    }
    return { init: init, rescan: rescan };
})();

/* ============================================
   Counter Animation
   ============================================ */
var CounterAnimation = (function () {
    function animate(el, target) {
        var start = 0;
        var duration = 1200;
        var startTime = null;
        var prefix = '';
        var suffix = '';
        var numStr = String(target).replace(/[^0-9]/g, '');
        var num = parseInt(numStr) || 0;
        prefix = String(target).split(numStr)[0] || '';
        suffix = String(target).split(numStr).slice(1).join('') || '';

        function step(ts) {
            if (!startTime) startTime = ts;
            var progress = Math.min((ts - startTime) / duration, 1);
            var eased = 1 - Math.pow(1 - progress, 3);
            var current = Math.round(eased * num);
            el.textContent = prefix + current + suffix;
            if (progress < 1) requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
    }

    function init() {
        if (!('IntersectionObserver' in window)) return;
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
var nums = entry.target.querySelectorAll('.hero-stat-num');
                    if (!nums.length) { observer.unobserve(entry.target); return; }
                    nums.forEach(function (el) {
                        var val = el.getAttribute('data-value') || el.textContent;
                        animate(el, val);
                    });
                    observer.unobserve(entry.target);
                }
            }, { threshold: 0.3 });

        var heroStats = document.getElementById('heroStats');
        if (heroStats) {
            if (heroStats.__obs) return;   /* مراقب اتربط قبل كده — متكررش */
            heroStats.__obs = 1;
            observer.observe(heroStats);
        }
    });
    }

    return { init: init };
})();

/* ============================================
   Render Site (من البيانات المحفوظة)
   ============================================ */

/* لو الصورة محفوظة في IndexedDB بس مش في localStorage (المساحة كانت ممتلئة) — رجّعها محليًا */
function hydratePhoto() {
    if (DataManager.hasLocalLogo()) return Promise.resolve(false);
    return FileStore.get('profile_logo').then(function (blob) {
        if (!blob) return false;
        return new Promise(function (resolve) {
            var reader = new FileReader();
            reader.onload = function (ev) {
                var dataUrl = ev.target.result;
                var img = new Image();
                function done(src) {
                    DataManager.storeLogo(src);
                    resolve(true);
                }
                img.onload = function () {
                    try {
                        var max = 1024;
                        var scale = Math.min(1, max / Math.max(img.width, img.height));
                        var c = document.createElement('canvas');
                        c.width = Math.max(1, Math.round(img.width * scale));
                        c.height = Math.max(1, Math.round(img.height * scale));
                        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                        done(c.toDataURL('image/jpeg', 0.85));
                    } catch (e) { done(dataUrl); }
                };
                img.onerror = function () { done(dataUrl); };
                img.src = dataUrl;
            };
            reader.onerror = function () { resolve(false); };
            reader.readAsDataURL(blob);
        });
    }).catch(function () { return false; });
}

/* يطبّق البيانات المنشورة (data.json) على شكل الموقع — الثيم واللايوت والمحتوى والصورة */
/* ============================================
   i18n — اللغة (إنجليزي افتراضي + عربي)
   القيم ممكن تكون نص عادي أو { en: '...', ar: '...' }
   ============================================ */
var Lang = (function () {
    var KEY = 'amahdy_lang';
    var cur = (typeof CFG !== 'undefined' && (CFG.defaultLang === 'en' || CFG.defaultLang === 'ar')) ? CFG.defaultLang : 'ar';
    var FORCED = (typeof document !== 'undefined' && document.documentElement.getAttribute('data-force-lang')) || '';
    if (FORCED === 'en' || FORCED === 'ar') cur = FORCED;
    else { try { var sv = localStorage.getItem(KEY); if (sv === 'en' || sv === 'ar') cur = sv; } catch (e) {} }

    function get() { return cur; }
    function isRTL() { return cur === 'ar'; }

    /* قراءة قيمة مترجمة من أي شكل بيانات */
    function t(v) {
        if (v == null) return '';
        if (typeof v === 'string') return v;
        if (typeof v === 'number' || typeof v === 'boolean') return String(v);
        if (Array.isArray(v)) return v.map(t).join(' · ');
        if (typeof v !== 'object') return String(v);
        var r = v[cur];
        if (r != null && r !== '') return (typeof r === 'object') ? t(r) : String(r);
        var fb = v.ar != null && v.ar !== '' ? v.ar : v.en;
        if (fb == null || fb === '') return '';
        return (typeof fb === 'object') ? t(fb) : String(fb);
    }
    /* مصفوفة عناصر مترجمة → مصفوفة نصوص */
    function list(v) {
        if (!v) return [];
        if (!Array.isArray(v)) return [t(v)];
        return v.map(function (x) { return t(x); }).filter(function (x) { return x !== ''; });
    }
    /* كتابة قيمة بلغة التحرير الحالية مع الحفاظ على اللغة الأخرى */
    function set(obj, key, val) {
        if (!obj) return;
        var cur2 = obj[key];
        if (cur2 == null) cur2 = '';
        if (typeof cur2 !== 'object' || cur2 === null || Array.isArray(cur2)) {
            if (Array.isArray(val)) { obj[key] = val; return; }
            obj[key] = { ar: cur2 === '' ? val : String(cur2), en: cur2 === '' ? val : String(cur2) };
        }
        obj[key][cur] = val;
    }
    /* النصوص الثابتة المكتوبة في HTML (data-en / data-ar / data-ph-* / data-*-label) */
    function applyStatic() {
        var L = cur;
        document.querySelectorAll('[data-en],[data-ar],[data-ph-en],[data-ph-ar],[data-en-label],[data-ar-label]').forEach(function (el) {
            var v = el.getAttribute('data-' + L);
            if (v != null) el.textContent = v;
            var ph = el.getAttribute('data-ph-' + L);
            if (ph != null) el.setAttribute('placeholder', ph);
            var al = el.getAttribute('data-' + L + '-label') || (L === 'ar' ? el.getAttribute('data-ar-label') : null);
            if (al != null) el.setAttribute('aria-label', al);
        });
        var sw = document.getElementById('langSwitch');
        if (sw) sw.querySelectorAll('.lang-btn').forEach(function (b) {
            var on = b.getAttribute('data-lang') === L;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }
    function applyDir() {
        var html = document.documentElement;
        html.setAttribute('lang', cur);
        html.setAttribute('dir', cur === 'ar' ? 'rtl' : 'ltr');
    }
    function setLang(l) {
        if (l !== 'en' && l !== 'ar') return;
        if (l === cur) return;
        cur = l;
        try { localStorage.setItem(KEY, l); } catch (e) {}
        applyDir();
        applyStatic();
        renderSite();
        renderComments();
        document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: l } }));
    }
    function init() {
        applyDir();
        applyStatic();
        var sw = document.getElementById('langSwitch');
        if (sw && !sw.__bound) {
            sw.__bound = 1;
            sw.addEventListener('click', function (e) {
                var b = e.target.closest('.lang-btn');
                if (!b) return;
                var want = b.getAttribute('data-lang');
                /* صفحة إنجليزية حقيقية /en/ (للـSEO) بدل تبديل جافاسكربت على نفس الرابط */
                if (want === 'en' && !FORCED) { try { localStorage.setItem(KEY, 'en'); } catch (er) {} location.href = '/en/' + location.hash; return; }
                if (want === 'ar' && FORCED === 'en') { try { localStorage.setItem(KEY, 'ar'); } catch (er) {} location.href = '/' + location.hash; return; }
                setLang(want);
            });
        }
    }
    return { get: get, t: t, list: list, set: set, isRTL: isRTL, applyStatic: applyStatic, applyDir: applyDir, setLang: setLang, init: init };
})();
function t(v) { return Lang.t(v); }

function applyRemoteData() {
    if (!DataManager.getRemote()) return;
    var root = document.documentElement;
    var t = DataManager.getTheme() || 'neon';
    root.setAttribute('data-theme', t);
    document.querySelectorAll('.theme-dot, .admin-theme-btn').forEach(function (el) {
        el.classList.toggle('active', el.getAttribute('data-theme') === t);
    });
    LayoutManager.apply(DataManager.getLayout());
    renderSite();
    ScrollReveal.init(); LazyBg.rescan();
    CounterAnimation.init();
}

function renderSite() {
    var d = DataManager.load();
    if (!d) return;

    function $(id) { return document.getElementById(id); }
    function fill(id, v) { var el = $(id); if (el && v != null && v !== '') { var out = t(v); if (out !== '') el.textContent = out; } }
    /* فقرات متعددة (مفصولة بسطر فاضي) → <p> لكل فقرة */
    function fillRich(id, v) {
        var el = $(id); if (!el) return;
        var out = v ? t(v) : '';
        if (!out) return;
        el.innerHTML = out.split(/\n\s*\n|\n/).map(function (para) {
            para = para.trim();
            return para ? '<p>' + escHtml(para) + '</p>' : '';
        }).join('');
    }

    var p = d.profile;
    var s = d.site || {};
    if (p.socialLabels) SiteControls.applySocialLabels(p.socialLabels);

    fill('heroName', p.name);
    fill('heroRole', p.role);
    fill('heroBadge', s.badge);
    fill('heroBtn1', s.heroBtn1);
    fill('heroBtn2', s.heroBtn2);

    /* إحصائيات الهيرو — بتتبني من d.stats بلغة العرض الحالية */
    var statsBox = $('heroStats');
    if (statsBox) {
        var statHtml = (d.stats || []).map(function (x) {
            var v = t(x.value);
            if (v === '') return '';
            return '<div class="hero-stat"><span class="hero-stat-num" data-value="' + escAttr(v) + '">' + escHtml(v) + '</span>' +
                '<span class="hero-stat-label">' + escHtml(t(x.label)) + '</span></div>';
        }).join('');
        statsBox.innerHTML = statHtml;
        statsBox.style.display = statHtml ? '' : 'none';
        statsBox.__obs = 0;
        if (typeof CounterAnimation !== 'undefined') CounterAnimation.init();
    }

    fillRich('aboutBio', p.bio);
    fill('aboutTitle', s.aboutTitle);
    fill('aboutDesc', s.aboutDesc);
    fill('contactTitle', s.contactTitle);
    fill('contactDesc', s.contactDesc);
    fill('contactCard1Title', s.contactCard1);
    fill('contactCard2Title', s.contactCard2);
    fill('contactCard3Title', s.contactCard3);
    fill('projectsTitle', s.projectsTitle);
    fill('projectsDesc', s.projectsDesc);
    fill('servicesTitle', s.servicesTitle);
    fill('servicesDesc', s.servicesDesc);
    fill('footerText', s.footerText);
    fill('footerYear', String(new Date().getFullYear()));

    // About — هوية + منهجية العمل (Think → Concept → Design → Refine)
    fill('aboutIdentityName', p.name);
    var ab = d.about || {};
    fillRich('aboutLead', ab.lead);
    var stepsEl = $('aboutSteps');
    if (stepsEl && ab.steps && ab.steps.length) {
        stepsEl.innerHTML = ab.steps.map(function (st, i) {
            return '<li class="about-step" data-step="' + (i + 1 < 10 ? '0' : '') + (i + 1) + '">' +
                '<span class="about-step-key">' + escHtml(t(st.key)) + '</span>' +
                '<p>' + escHtml(t(st.text)) + '</p></li>';
        }).join('');
    }

    // Profile photo — from localStorage, else IndexedDB, else published data.json
    var av = $('aboutAvatar');
    if (av) {
        (function () {
            function show(src) {
                if (!src) return;
                var cur = av.querySelector('img');
                if (cur && cur.getAttribute('src') === src) return;
                av.classList.remove('about-avatar-placeholder');
                av.classList.add('about-avatar');
                var img = document.createElement('img');
                var webpSrc = webpOf(src);
                img.src = webpSrc;
                /* صورة البروفايل بتتعرض ~320px: نسخة 512 بتوفر ~30KB على الشاشات العادية */
                if (webpSrc === 'assets/webp/profile.webp') {
                    img.srcset = 'assets/webp/profile-512.webp 512w, assets/webp/profile.webp 1024w';
                    img.sizes = '(max-width: 820px) 60vw, 360px';
                }
                img.alt = t(p.name) || 'A.M';
                img.decoding = 'async';
                img.loading = 'eager';
                av.innerHTML = '';
                av.appendChild(img);
                av.classList.add('has-logo');
            }
            var logoSrc = DataManager.getLogo();
            if (logoSrc) { show(logoSrc); return; }
            FileStore.getURL('profile_logo').then(show).catch(function () {});
        })();
    }

    var socials = d.profile.socials || {};

    // Make email card clickable
    var ce = $('contactEmail');
    if (ce && p.email) {
        ce.innerHTML = '<a href="mailto:' + escAttr(p.email) + '" class="contact-link">' + escHtml(p.email) + '</a>';
    }

    // Make socials clickable — أي رابط مكتوب في اللوحة بيظهر تلقائيًا
    var cs = $('contactSocials');
    if (cs) {
        var links = Object.keys(socials).map(function (key) {
            var url = String(socials[key] || '').trim();
            if (!url || !isValidURL(url)) return '';
            return '<a href="' + escAttr(url) + '" target="_blank" rel="noopener noreferrer" class="contact-link">' + escHtml(SiteControls.socialLabel(key)) + '</a>';
        }).filter(Boolean);
        cs.innerHTML = links.join(' · ') || '—';
    }

    // Make location card clickable (Google Maps)
    var cl = $('contactLocation');
    var loc = t(p.location);
    if (cl && loc) {
        cl.innerHTML = '<a href="https://maps.google.com/?q=' + encodeURIComponent(loc) + '" target="_blank" rel="noopener noreferrer" class="contact-link">' + escHtml(loc) + '</a>';
    }

    // Skills
    var sk = $('aboutSkills');
    if (sk && d.skills) {
        sk.innerHTML = Lang.list(d.skills).map(function (s) {
            return '<span class="skill-tag">' + escHtml(s) + '</span>';
        }).join('');
    }

    // Filter toolbar
    var cats = {};
    (d.projects || []).forEach(function (p) { if (p.category) cats[p.category] = p.categoryLabel; });
    var tb = $('projectsToolbar');
    if (tb) {
        var fb = '<button type="button" class="filter-btn active" data-filter="all" aria-pressed="true">' + escHtml(t({ en: 'All', ar: 'الكل' })) + '</button>';
        Object.keys(cats).forEach(function (k) {
            fb += '<button type="button" class="filter-btn" data-filter="' + escAttr(k) + '" aria-pressed="false">' + escHtml(t(cats[k])) + '</button>';
        });
        tb.innerHTML = fb;
        tb.querySelectorAll('.filter-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                tb.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.remove('active'); });
                btn.classList.add('active');
                var filter = btn.getAttribute('data-filter');
                document.querySelectorAll('.project-card').forEach(function (card) {
                    card.classList.toggle('hide', filter !== 'all' && card.getAttribute('data-filter') !== filter);
                });
                syncFilters();
            });
        });
    }

    // Projects — كارت قابل للفتح (لايت بوكس) لو الميزة مفعّلة
    var grid = $('projectsGrid');
    if (grid && d.projects) {
        var lb = SiteControls.features(d).lightbox;
        var shown = (d.projects || []).filter(function (pr) { return !pr.status || pr.status === 'published'; });
        grid.innerHTML = shown.map(function (p, i) {
            var label = t(p.categoryLabel) || p.category;
            var ratio = p.ratio || '16/9';
            var img = p.image && isValidImgSrc(p.image)
                ? '<div class="project-cover' + (typeof window !== 'undefined' && 'IntersectionObserver' in window ? ' cover-lazy' : '') + '" data-bg="' + escAttr(webpOf(p.image)) + '" style="--ratio:' + escAttr(ratio) + '"></div>'
                : '<div class="project-cover project-cover-art"><span class="project-art-label">' + escHtml(label) + '</span></div>';
            var attrs = ' id="project-' + i + '" data-idx="' + i + '"';
            if (lb) attrs += ' role="button" tabindex="0" aria-label="' + escAttr(t({ en: 'Open project: ', ar: 'عرض مشروع: ' }) + (t(p.title) || '')) + '"';
            var meta = '<span class="project-tag">' + escHtml(label) + '</span><span class="project-year">' + escHtml(p.year || '') + '</span>';
            if (p.featured) meta += '<span class="project-featured-flag" title="' + escAttr(t({ en: 'Featured', ar: 'مميّز' })) + '">★</span>';
            /* حقول المشروع كشيبس (مثل بطاقة Behance) — الوصف الطويل في اللايت بوكس */
            var fieldChips = Lang.list(p.tags).slice(0, 3).map(function (g) {
                return '<span class="project-tag-mini">' + escHtml(g) + '</span>';
            }).join('');
            var fields = fieldChips ? '<div class="project-tags">' + fieldChips + '</div>' : '';
            return '<article class="project-card reveal' + (p.featured ? ' is-featured' : '') + '"' + attrs + ' data-filter="' + escAttr(p.category) + '">' + img + '<div class="project-body"><div class="project-meta">' + meta + '</div><h3 class="project-title">' + escHtml(t(p.title)) + '</h3>' + fields + '</div></article>';
        }).join('');
    }

    // Services — الخدمات الأساسية ثم الباقات
    var sg = $('servicesGrid');
    var pg = document.getElementById('pricingGrid');
    if (sg && d.services) {
        var kinds = (d.services || []).filter(function (x) { return !x.status || x.status === 'published'; });
        var core = kinds.filter(function (x) { return x.kind !== 'pricing'; });
        var packs = kinds.filter(function (x) { return x.kind === 'pricing'; });
        if (!core.length && packs.length) { core = packs; packs = []; }
        sg.innerHTML = core.map(function (s, i) {
            var feats = Lang.list(s.features);
            return '<div class="service-card' + (s.featured ? ' featured' : '') + ' reveal">' +
                (s.featured ? '<div class="service-badge">' + escHtml(t({ en: 'Most requested', ar: 'الأكثر طلباً' })) + '</div>' : '') +
                '<span class="service-index" aria-hidden="true">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>' +
                '<h3 class="service-name">' + escHtml(t(s.name)) + '</h3>' +
                (s.price ? '<div class="service-price">' + escHtml(t(s.price)) + '</div>' : '') +
                (s.description ? '<p class="service-desc">' + escHtml(t(s.description)) + '</p>' : '') +
                (feats.length ? '<ul class="service-features">' + feats.map(function (f) { return '<li>' + escHtml(f) + '</li>'; }).join('') + '</ul>' : '') +
                (s.delivery ? '<div class="service-delivery">' + escHtml(t(s.delivery)) + '</div>' : '') +
                '</div>';
        }).join('');
        var pw = document.getElementById('pricingWrap');
        if (pg) {
            pg.innerHTML = packs.map(function (s) {
                var feats = Lang.list(s.features);
                return '<div class="service-card pricing-card' + (s.featured ? ' featured' : '') + '">' +
                    (s.featured ? '<div class="service-badge">' + escHtml(t({ en: 'Most popular', ar: 'الأكثر طلباً' })) + '</div>' : '') +
                    '<h3 class="service-name">' + escHtml(t(s.name)) + '</h3>' +
                    (s.price ? '<div class="service-price">' + escHtml(t(s.price)) + '</div>' : '') +
                    (feats.length ? '<ul class="service-features">' + feats.map(function (f) { return '<li>' + escHtml(f) + '</li>'; }).join('') + '</ul>' : '') +
                    (s.delivery ? '<div class="service-delivery">' + escHtml(t(s.delivery)) + '</div>' : '') +
                    '</div>';
            }).join('');
        }
        if (pw) pw.hidden = !packs.length;
        var pn = document.getElementById('pricingNote');
        if (pn) { var note = t(d.contactNote); pn.textContent = note || ''; if (pn.parentElement) pn.parentElement.hidden = !note; }
    }

    // Add reveal classes to sections
    document.querySelectorAll('.section').forEach(function (sec) {
        if (!sec.classList.contains('reveal')) sec.classList.add('reveal');
    });

    // Dynamic sections + their nav links
    renderDynamicSections();
    renderNavLinks();
    // تحكم(features + SEO + Structured Data) — instant apply
    SiteControls.applyFeatures(d);
    SiteControls.applySeo(d);
    SiteControls.applyStructuredData(d);
    /* ترتيب الأقسام وترقيمها + ترتيب روابط القائمة — بعد applyFeatures
       عشان الترقيم يعرف الأقسام المقفولة */
    SiteControls.applySectionOrder(d);
    syncFilters();
    if (document.documentElement.getAttribute('data-reveal-ready')) ScrollReveal.rescan();
}

/* يحدّث aria-pressed على أزرار الفلترة عشان قارئات الشاشة تعرف الفلتر الحالي */
function syncFilters() {
    var btns = document.querySelectorAll('#projectsToolbar .filter-btn');
    if (!btns.length) return;
    btns.forEach(function (b) {
        b.setAttribute('aria-pressed', b.classList.contains('active') ? 'true' : 'false');
    });
}

/* ============================================
   SiteControls — تحكم أدق في الموقع: SEO + المزايا
   ============================================ */
var SiteControls = (function () {
    var FEATURE_DEFAULTS = { ticker: true, cursor: true, comments: true, backToTop: true, scrollProgress: true, lightbox: true, hero: true, about: true, projects: true, services: true, contact: true };
    /* الأقسام المدمجة — ترتيبها الافتراضي في الصفحة (الأقسام المخصّصة بتيجي بعدها) */
    var BUILTIN_SECTIONS = ['hero', 'about', 'projects', 'services', 'contact', 'comments'];
    var root = document.documentElement;
    var CFG = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG) ? SITE_CONFIG : {
        siteUrl: 'https://ahmedmahdyportofolio.vercel.app/', siteName: 'A.Mahdy', author: 'أحمد مهدي',
        locale: 'ar_AR', ogImage: 'assets/og-image.png', ogImageAlt: 'شعار A.Mahdy',
        ogImageWidth: 1200, ogImageHeight: 630, ogImageType: 'image/png', twitterCard: 'summary_large_image'
    };
    var SOCIAL_LABELS = {
        behance: 'Behance', github: 'GitHub', linkedin: 'LinkedIn', instagram: 'Instagram',
        facebook: 'Facebook', whatsapp: 'WhatsApp', twitter: 'X', x: 'X', tiktok: 'TikTok',
        dribbble: 'Dribbble', youtube: 'YouTube', telegram: 'Telegram', pinterest: 'Pinterest'
    };

    /* رابط كامل (absolute) لأي مسار داخلي أو رابط خارجي */
    function absoluteUrl(v) {
        var s = String(v || '').trim();
        if (!s) return '';
        if (/^https?:\/\//i.test(s)) return s;
        if (/^\/\//.test(s)) return window.location.protocol + s;
        return String(CFG.siteUrl || '').replace(/\/$/, '') + '/' + s.replace(/^\//, '');
    }

    /* يقبل رابط http(s) أو مسار داخلي بال/assets — ويرفض أي نص تاني */
    function usableImage(v) {
        var s = String(v || '').trim();
        if (!s) return '';
        if (/^https?:\/\//i.test(s)) return s;
        if (/^[\w./-]+\.(png|jpe?g|webp|avif|gif|svg)$/i.test(s)) return s;
        return '';
    }

    function features(d) {
        var f = (d && d.features) || {};
        var out = {};
        Object.keys(FEATURE_DEFAULTS).forEach(function (k) {
            out[k] = typeof f[k] === 'boolean' ? f[k] : FEATURE_DEFAULTS[k];
        });
        return out;
    }

    function applyFeatures(d) {
        var f = features(d);
        root.setAttribute('data-f-ticker', f.ticker ? 'on' : 'off');
        root.setAttribute('data-f-cursor', f.cursor ? 'on' : 'off');
        root.setAttribute('data-f-comments', f.comments ? 'on' : 'off');
        root.setAttribute('data-f-backtotop', f.backToTop ? 'on' : 'off');
        root.setAttribute('data-f-progress', f.scrollProgress ? 'on' : 'off');
        root.setAttribute('data-f-lightbox', f.lightbox ? 'on' : 'off');
        root.setAttribute('data-f-hero', f.hero ? 'on' : 'off');
        root.setAttribute('data-f-about', f.about ? 'on' : 'off');
        root.setAttribute('data-f-projects', f.projects ? 'on' : 'off');
        root.setAttribute('data-f-services', f.services ? 'on' : 'off');
        root.setAttribute('data-f-contact', f.contact ? 'on' : 'off');
        return f;
    }

    /* ============================================
       ترتيب الأقسام — d.sectionOrder هو مصدر الحقيقة
       ============================================ */
    function sectionOrder(d) {
        var natural = BUILTIN_SECTIONS.slice();
        ((d && d.sections) || []).forEach(function (s) { if (s && s.id) natural.push(s.id); });
        var seen = {};
        var order = ((d && d.sectionOrder) || []).filter(function (id) {
            if (!id || seen[id] || natural.indexOf(id) < 0) return false;
            seen[id] = 1;
            return true;
        });
        /* أي قسم اتضاف جديد (أو أول تشغيل بعد التحديث) بيجي في مكانه الطبيعي */
        natural.forEach(function (id) { if (!seen[id]) { seen[id] = 1; order.push(id); } });
        return order;
    }

    /* خريطة الأقسام المقفولة: المدمجة من المزايا، والمخصّصة من sec.hidden */
    function hiddenSections(d) {
        var f = features(d), out = {};
        BUILTIN_SECTIONS.forEach(function (id) { out[id] = !f[id]; });
        ((d && d.sections) || []).forEach(function (s) { if (s && s.id) out[s.id] = !!s.hidden; });
        return out;
    }

    /* يرتّب عناصر الصفحة + روابط القائمة، ويعيد ترقيم الأقسام */
    function applySectionOrder(d) {
        var main = document.getElementById('main');
        if (!main) return;
        var order = sectionOrder(d);
        order.forEach(function (id) {
            var node = document.getElementById(id);
            /* appendChild هنا ينقّل العقدة الموجودة (مش بينشئ واحدة جديدة) */
            if (node && node.parentNode === main) main.appendChild(node);
        });
        /* الشريط المتحرك جزء من مظهر الهيرو — يظل تحته مباشرة مهما تغيّر الترتيب */
        var hero = document.getElementById('hero');
        var ticker = document.getElementById('siteTicker');
        if (hero && ticker && hero.parentNode === main && ticker.parentNode === main && ticker.previousElementSibling !== hero) {
            main.insertBefore(ticker, hero.nextSibling);
        }
        renumberSections(hiddenSections(d));
        orderNav(order);
    }

    /* ترقيم متسلسل 01، 02… حسب الترتيب الجديد — الأقسام المقفولة ما بتحسبش */
    function renumberSections(hidden) {
        var main = document.getElementById('main');
        if (!main) return;
        var n = 0;
        Array.prototype.forEach.call(main.children, function (node) {
            if (!node.id || hidden[node.id]) return;
            var num = node.querySelector ? node.querySelector('.section-number') : null;
            if (!num) return;
            n++;
            num.textContent = (n < 10 ? '0' : '') + n;
        });
    }

    /* روابط القائمة تتبع ترتيب الصفحة نفسه */
    function orderNav(order) {
        var links = document.getElementById('navLinks');
        if (!links) return;
        var map = {};
        Array.prototype.forEach.call(links.querySelectorAll('li'), function (li) {
            var a = li.querySelector('a[data-section]');
            if (a) map[a.getAttribute('data-section')] = li;
        });
        order.forEach(function (id) { if (map[id]) links.appendChild(map[id]); });
    }

    function meta(id, value) {
        var el = document.getElementById(id);
        if (el && value) el.setAttribute('content', value);
    }

    function setAttr(sel, name, value) {
        var el = document.querySelector(sel);
        if (el && value) el.setAttribute(name, value);
        }

    /* زي setAttr بس بيمسح القيمة لو فاضية (عشان متقولش رقم غلط) */
    function metaOrClear(id, value) {
        var el = document.getElementById(id);
        if (!el) return;
        if (value) el.setAttribute('content', value);
        else el.removeAttribute('content');
        }


    function applySeo(d) {
        var s = (d && d.seo) || {};
        var en = document.documentElement.getAttribute('data-force-lang') === 'en';
        var title = String((en && s.titleEn) || s.title || '').trim();
        var desc = String((en && s.descriptionEn) || s.description || '').trim();
        var keys = String((en && s.keywordsEn) || s.keywords || '').trim();
        /* صورة المشاركة: العربي من الداتا، والإنجليزي نسخة إنجليزية بنفس التصميم */
        var seoImg = usableImage(s.ogImage);
        var imgPath = en ? (CFG.ogImageEn || seoImg || CFG.ogImage) : (seoImg || CFG.ogImage);
        var img = absoluteUrl(imgPath);
        var knownSize = imgPath === CFG.ogImage || imgPath === CFG.ogImageEn;
        var imgAlt = String((en && CFG.ogImageAltEn) || CFG.ogImageAlt || '');
        if (title) document.title = title;
        meta('metaDescription', desc);
        meta('metaKeywords', keys);
        meta('ogTitle', title || document.title);
        meta('ogDesc', desc);
        meta('ogImage', img);
        setAttr('meta[property="og:image:secure_url"]', 'content', /^https:/.test(img) ? img : '');
        setAttr('meta[property="og:image:alt"]', 'content', imgAlt);
        /* الأبعاد معروفة لصور الموقع نفسه — لو اللوحة حطت صورة من بره
           مش عارفين مقاسها، فبنشيل الأبعاد بدل ما نقول رقم غلط. */
        metaOrClear('ogImageType', knownSize ? (CFG.ogImageType || 'image/png') : '');
        metaOrClear('ogImageW', knownSize ? String(CFG.ogImageWidth || '') : '');
        metaOrClear('ogImageH', knownSize ? String(CFG.ogImageHeight || '') : '');
        meta('twTitle', title || document.title);
        meta('twDesc', desc);
        meta('twImage', img);
        setAttr('meta[name="twitter:image:alt"]', 'content', imgAlt);
        /* canonical + og:url دايمًا على الدومين الحقيقي */
        var pageUrl = en ? String(CFG.siteUrl).replace(/\/?$/, '/') + 'en/' : CFG.siteUrl;
        setAttr('link[rel="canonical"]', 'href', pageUrl);
        setAttr('meta[property="og:url"]', 'content', pageUrl);
    }

    function socialLabel(key) { return SOCIAL_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1); }
    function setSocialLabel(key, label) { if (label) SOCIAL_LABELS[key] = label; }
    function applySocialLabels(map) {
        if (!map) return;
        Object.keys(map).forEach(function (k) { if (map[k]) SOCIAL_LABELS[k] = map[k]; });
    }

    function imageMeta(url) {
        if (!url) return undefined;
        return { '@type': 'ImageObject', url: url, caption: CFG.ogImageAlt, width: Number(CFG.ogImageWidth) || 1200, height: Number(CFG.ogImageHeight) || 630 };
    }

    /* روابط التواصل موجودة كـobject map (المفتاح = اسم الشبكة) */
    function socialUrls(profile) {
        var out = [];
        var s = profile && profile.socials;
        if (!s) return out;
        if (Array.isArray(s)) {
            s.forEach(function (o) { if (o && o.url && /^https?:\/\//i.test(String(o.url))) out.push(String(o.url)); });
            return out;
        }
        if (typeof s === 'object') {
            Object.keys(s).forEach(function (k) {
                if (k === 'whatsapp') return; /* wa.me is a contact link, not a profile */
                var v = s[k];
                var url = (v && typeof v === 'object') ? v.url : v;
                if (url && /^https?:\/\//i.test(String(url))) out.push(String(url));
            });
        }
        return out;
    }

    /* يبني Structured Data (JSON-LD) من بيانات الموقع الحقيقية */
    function buildStructuredData(d, forceLang) {
        var p = (d && d.profile) || {};
        var s = (d && d.seo) || {};
        /* الحقول بقت ثنائية اللغة {en,ar} — لازم نطلع نص واحد بدل [object Object] */
        function txt(v) {
            if (v == null) return '';
            if (typeof v === 'object' && !Array.isArray(v)) {
                var lang = forceLang || ((typeof Lang !== 'undefined' && Lang.get) ? Lang.get() : 'en');
                return String(v[lang] || v.ar || v.en || '');
            }
            return String(v);
        }
        var base = String(CFG.siteUrl || '').replace(/\/$/, '');
        var en = forceLang === 'en' && document.documentElement.getAttribute('data-force-lang') === 'en';
        var url = en ? base + '/en/' : CFG.siteUrl;
        var name = txt(p.name || CFG.author || '').trim();
        var desc = String((en && s.descriptionEn) || s.description || CFG.defaultDescription || '').trim();
        var title = String((en && s.titleEn) || s.title || document.title || '').trim();
        var img = absoluteUrl(en ? (CFG.ogImageEn || usableImage(s.ogImage) || CFG.ogImage)
                                 : (usableImage(s.ogImage) || CFG.ogImage));

        var sameAs = socialUrls(p);
        var skills = Array.isArray(d && d.skills) && d.skills.length ? d.skills
            : (Array.isArray(p.skills) ? p.skills : []);
        var skillText = skills.map(txt).filter(function (x) { return !!x; });

        var person = {
            '@type': 'Person', '@id': base + '/#person',
            name: name, url: url,
            jobTitle: txt(p.role).trim() || undefined,
            image: img, description: desc,
            knowsAbout: skillText.length ? skillText.slice(0, 12) : undefined,
            knowsLanguage: ['ar', 'en'],
            sameAs: sameAs.length ? sameAs : undefined,
            alternateName: ['Ahmed Mahdy', 'Ahmed Mahmoud Mahdy', 'أحمد مهدي', 'أحمد محمود مهدي', 'A.Mahdy'].filter(function (n) { return n !== name; }),
            givenName: en ? 'Ahmed' : 'أحمد',
            familyName: en ? 'Mahdy' : 'مهدي',
            nationality: { '@type': 'Country', name: 'Egypt' },
            hasOccupation: { '@type': 'Occupation', name: en ? 'Graphic Designer' : 'جرافيك ديزاينر (مصمم جرافيك)', occupationLocation: { '@type': 'Country', name: 'Egypt' }, skills: skillText.length ? skillText.slice(0, 12).join(', ') : undefined },
            mainEntityOfPage: { '@id': base + '/#webpage' }
        };
        if (p.email) person.email = 'mailto:' + String(p.email).replace(/^mailto:/, '');
        if (p.location) person.address = { '@type': 'PostalAddress', addressLocality: txt(p.location), addressCountry: 'EG' };

        var website = {
            '@type': 'WebSite', '@id': base + '/#website',
            url: url, name: CFG.siteName, alternateName: name, description: desc, inLanguage: en ? 'en' : (CFG.lang || 'ar'),
            publisher: { '@id': base + '/#person' }
        };

        var page = {
            '@type': 'ProfilePage', '@id': base + '/#webpage',
            url: url, name: title, description: desc, inLanguage: en ? 'en' : (CFG.lang || 'ar'),
            dateModified: d && d.updatedAt ? String(d.updatedAt) : undefined,
            isPartOf: { '@id': base + '/#website' }, about: { '@id': base + '/#person' },
            mainEntity: { '@id': base + '/#person' },
            primaryImageOfPage: img ? { '@id': base + '/#logo' } : undefined
        };
        if (img) page.image = img;

        var graph = [person, website, page];
        if (img) graph.push({ '@type': 'ImageObject', '@id': base + '/#logo', url: img, caption: (en && CFG.ogImageAltEn) || CFG.ogImageAlt });

        /* قائمة المشاريع كـItemList من CreativeWork — بتتولّد من الداتا الحقيقية */
        var projects = (d && d.projects) || [];
        if (projects.length) {
            var items = projects.filter(function (pr) { return !pr.status || pr.status === 'published'; }).map(function (pr, i) {
                var imgAbs = pr.image && isValidImgSrc(pr.image) && !/^data:/i.test(pr.image) ? absoluteUrl(pr.image) : '';
                var ext = pr.link && /^https:\/\//i.test(String(pr.link)) ? String(pr.link) : '';
                var work = {
                    '@type': 'CreativeWork',
                    position: i + 1,
                    name: txt(pr.title),
                    description: txt(pr.desc || pr.description) || undefined,
                    url: url + '#project-' + (pr.id != null ? pr.id : i),
                    sameAs: ext || undefined,
                    genre: txt(pr.categoryLabel) || undefined,
                    creator: { '@id': base + '/#person' },
                    inLanguage: 'ar',
                    dateCreated: pr.year ? String(pr.year) : undefined,
                    keywords: Array.isArray(pr.tags) && pr.tags.length
                        ? pr.tags.map(txt).filter(function (x) { return !!x; }).join(', ') || undefined
                        : undefined
                };
                if (imgAbs) work.image = { '@type': 'ImageObject', url: imgAbs, name: txt(pr.title), caption: txt(pr.title) };
                return work;
            });
            graph.push({
                '@type': 'ItemList', '@id': base + '/#projects',
                name: 'أعمالي', numberOfItems: items.length, itemListElement: items
            });
            page.hasPart = { '@id': base + '/#projects' };
        }

        return { '@context': 'https://schema.org', '@graph': graph };
    }

    /* نسخة ثابتة من قائمة الأعمال للزواحف اللي مابتشغّلش JavaScript (بتتكتب في index.html مع كل نشر) */
    function buildStaticFallback(d, lang) {
        function esc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
        var EN = lang === 'en';
        function tx(v) { if (v == null) return ''; if (typeof v === 'object' && !Array.isArray(v)) return String(EN ? (v.en || v.ar || '') : (v.ar || v.en || '')); return String(v); }
        var p = (d && d.profile) || {};
        var list = ((d && d.projects) || []).filter(function (pr) { return !pr.status || pr.status === 'published'; });
        var html = '<noscript><section aria-label="' + esc(tx(p.name)) + '"><h2>' + esc(tx(p.name)) + ' — ' + esc(tx(p.role)) + '</h2><p>' + esc(tx(p.tagline)) + '</p><h2>' + (EN ? 'Selected work' : 'أعمال مختارة') + '</h2><ul>';
        list.forEach(function (pr) {
            var ext = pr.link && /^https:\/\//i.test(String(pr.link)) ? String(pr.link) : '';
            var t = esc(tx(pr.title));
            html += '<li>' + (ext ? '<a href="' + esc(ext) + '" rel="noopener">' + t + '</a>' : t) + (tx(pr.categoryLabel) ? ' — ' + esc(tx(pr.categoryLabel)) : '') + '</li>';
        });
        var so = p.socials || {}, links = ['behance', 'linkedin', 'facebook', 'instagram', 'github'].filter(function (k) { return /^https?:\/\//i.test(String(so[k] || '')); });
        html += '</ul><h2>' + (EN ? 'About' : 'نبذة سريعة') + '</h2><ul>';
        html += EN
            ? '<li>Name: Ahmed Mahdy (full name Ahmed Mahmoud Mahdy)</li><li>Profession: graphic designer (social media design, brand identity, posters, ad campaigns)</li><li>Location: Egypt</li><li>Languages: Arabic, English</li>'
            : '<li>الاسم: أحمد مهدي (الاسم الكامل أحمد محمود مهدي)</li><li>المهنة: جرافيك ديزاينر (مصمم جرافيك): تصميم سوشيال ميديا، هوية بصرية، بوسترات، حملات إعلانية</li><li>المكان: مصر</li><li>اللغات: العربية والإنجليزية</li>';
        links.forEach(function (k) { html += '<li><a href="' + esc(so[k]) + '" rel="me noopener">' + k.charAt(0).toUpperCase() + k.slice(1) + '</a></li>'; });
        return html + '</ul></section></noscript>';
    }

    function applyStructuredData(d) {
        var el = document.getElementById('ldSeo');
        if (!el) return;
        try {
            el.textContent = JSON.stringify(buildStructuredData(d), null, 2);
        } catch (e) { /* Structured data مايلعبش دور في باقي الصفحة */ }
    }

    return {
        features: features, applyFeatures: applyFeatures, applySeo: applySeo,
        buildStructuredData: buildStructuredData, buildStaticFallback: buildStaticFallback, applyStructuredData: applyStructuredData,
        socialLabel: socialLabel, setSocialLabel: setSocialLabel, applySocialLabels: applySocialLabels,
        sectionOrder: sectionOrder, applySectionOrder: applySectionOrder, hiddenSections: hiddenSections,
        BUILTIN_SECTIONS: BUILTIN_SECTIONS,
        DEFAULTS: FEATURE_DEFAULTS
    };
})();

/* ============================================
   ProjectLightbox — عرض أي مشروع بالتفصيل
   ============================================ */
var ProjectLightbox = (function () {
    var items = [], idx = 0, lastFocus = null, prevOverflow = '';
    var el = {};

    function cache() {
        el.overlay = document.getElementById('projectLightbox');
        el.figure = el.overlay ? el.overlay.querySelector('.lb-figure') : null;
        el.media = document.getElementById('lbMedia');
        el.title = document.getElementById('lbTitle');
        el.desc = document.getElementById('lbDesc');
        el.cat = document.getElementById('lbCategory');
        el.year = document.getElementById('lbYear');
        el.stats = document.getElementById('lbStats');
        el.tags = document.getElementById('lbTags');
        el.link = document.getElementById('lbLink');
    }

    function enabled() {
        try {
            var d = DataManager.load();
            var f = SiteControls.features(d);
            return !!f.lightbox;
        } catch (e) { return true; }
    }

    function collect() {
        items = ((DataManager.load() || {}).projects || []).filter(function (p) {
            return !p.status || p.status === 'published';
        });
    }

    function render() {
        var p = items[idx];
        if (!p || !el.overlay) return;
        var img = p.image && isValidImgSrc(p.image);
        var fallbackLabel = t({ en: 'Project', ar: 'مشروع' });
        el.media.innerHTML = img
            ? '<div class="lb-img" style="background-image:url(\'' + escAttr(webpOf(p.image)) + '\')"></div>'
            : '<div class="lb-art"><span>' + escHtml(t(p.categoryLabel) || p.category || fallbackLabel) + '</span></div>';
        el.title.textContent = t(p.title) || '';
        el.desc.textContent = t(p.description) || '';
        el.cat.textContent = t(p.categoryLabel) || p.category || '';
        el.year.textContent = p.year || '';
        /* إحصائيات Behance (مشاهدات / إعجابات) */
        if (el.stats) {
            var st = p.stats || {};
            var statParts = [];
            if (st.views) statParts.push(escHtml(t({ en: 'Views', ar: 'مشاهدات' })) + ' ' + Number(st.views));
            if (st.likes) statParts.push(escHtml(t({ en: 'Appreciations', ar: 'إعجابات' })) + ' ' + Number(st.likes));
            el.stats.innerHTML = statParts.join(' · ');
            el.stats.classList.toggle('hidden', !statParts.length);
        }
        var chips = [];
        Lang.list(p.tags).forEach(function (tg) { if (tg) chips.push('<span class="lb-chip">' + escHtml(tg) + '</span>'); });
        String(t(p.tools) || '').split(/[,،]/).forEach(function (tool) {
            tool = tool.trim();
            if (tool) chips.push('<span class="lb-chip lb-chip--tool">' + escHtml(tool) + '</span>');
        });
        el.tags.innerHTML = chips.join('');
        if (p.link && isValidURL(p.link)) {
            el.link.href = p.link;
            /* تسمية الزر حسب الوجهة: Behance أو رابط عام */
            var onBehance = /behance\.net/i.test(p.link);
            var lbl = onBehance
                ? { en: 'View on Behance ↗', ar: 'عرض على Behance ↗' }
                : { en: 'View project ↗', ar: 'زيارة المشروع ↗' };
            el.link.setAttribute('data-en', lbl.en);
            el.link.setAttribute('data-ar', lbl.ar);
            el.link.textContent = t(lbl);
            el.link.classList.remove('hidden');
        } else {
            el.link.classList.add('hidden');
            el.link.removeAttribute('href');
        }
        var multi = items.length > 1;
        el.overlay.querySelector('.lb-counter').textContent = multi ? (idx + 1) + ' / ' + items.length : '';
    }

    /* ============================================
       تقليب المشاريع (التالي/السابق) — لوح 3D
       المحتوى بينبدّل وهو مخفي تمامًا في وسط التقليب
       ============================================ */
    var flipSwap = null, flipEnd = null;
    var FLIP_SWAP_MS = 300,  /* لحظة تبديل المحتوى (من 620ms) */
        FLIP_END_MS = 660;    /* إزالة الكلاس بعد نهاية الحركة */

    /* الحركة مقفولة؟ (وضع الأنيميشن "معطّل" أو تفضيل النظام لتقليل الحركة) */
    function motionOff() {
        try {
            var b = document.body;
            if (b && b.classList.contains('anim-none')) return true;
            return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch (e) { return false; }
    }

    /* يلغي أي تقليب شغّال (مؤقتات + كلاسات) — والـ reflow يضمن أن أي كلاس جديد يبدأ من أوله */
    function clearFlip() {
        if (flipSwap) { clearTimeout(flipSwap); flipSwap = null; }
        if (flipEnd) { clearTimeout(flipEnd); flipEnd = null; }
        if (!el.figure) return;
        var f = el.figure.classList;
        if (f.contains('lb-enter') || f.contains('lb-flip-next') || f.contains('lb-flip-prev')) {
            f.remove('lb-enter', 'lb-flip-next', 'lb-flip-prev');
            void el.figure.offsetWidth; /* إعادة حساب الأنماط قبل إضافة كلاس جديد */
        }
    }

    /* دخول اللوحة عند الفتح — كلاس مستقل (مش على .lb-figure) عشان ما يرجّعش بعد كل تقليب */
    function enterFigure() {
        if (!el.figure) return;
        clearFlip();
        if (!motionOff()) el.figure.classList.add('lb-enter');
    }

    function open(i) {
        if (!enabled()) return;
        collect();
        if (!items.length) return;
        idx = (i + items.length) % items.length;
        if (!el.overlay) cache();
        if (!el.overlay) return;
        lastFocus = document.activeElement;
        render();
        el.overlay.classList.remove('hidden');
        enterFigure();
        prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        try { document.getElementById('lbClose').focus(); } catch (e) {}
    }

    function close() {
        if (!el.overlay) return;
        clearFlip();
        el.overlay.classList.add('hidden');
        document.body.style.overflow = prevOverflow;
        if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    }

    function step(dir) {
        if (!items.length) return;
        /* idx بيتحدّث فورًا — كده الضغطات السريعة بتتراكم وما تضيّعش واحدة */
        idx = (idx + dir + items.length) % items.length;
        /* حركة مقفولة أو اللوحة مش موجودة — تبديل فوري بدون تقليب */
        if (!el.figure || motionOff()) {
            render();
            return;
        }
        clearFlip();
        /* اتجاه التقليب حسب السهم: التالي يمين→شمال والسابق العكس */
        el.figure.classList.add(dir > 0 ? 'lb-flip-next' : 'lb-flip-prev');
        /* المحتوى بينبدّل وهو مخفي تمامًا في وسط التقليب (300 من 620ms) */
        flipSwap = setTimeout(function () {
            flipSwap = null;
            render();
        }, FLIP_SWAP_MS);
        flipEnd = setTimeout(function () {
            flipEnd = null;
            if (el.figure) el.figure.classList.remove('lb-flip-next', 'lb-flip-prev');
        }, FLIP_END_MS);
    }

    function cardIndex(node) {
        var cards = document.querySelectorAll('#projectsGrid .project-card');
        for (var i = 0; i < cards.length; i++) if (cards[i] === node) return i;
        return -1;
    }

    function bind() {
        if (!document.getElementById('projectLightbox')) return;
        cache();
        var counter = document.createElement('span');
        counter.className = 'lb-counter';
        el.overlay.appendChild(counter);
        document.getElementById('lbClose').addEventListener('click', close);
        document.getElementById('lbPrev').addEventListener('click', function () { step(-1); });
        document.getElementById('lbNext').addEventListener('click', function () { step(1); });
        el.overlay.addEventListener('click', function (e) { if (e.target === el.overlay) close(); });
        document.addEventListener('keydown', function (e) {
            if (el.overlay.classList.contains('hidden')) return;
            var rtl = document.documentElement.getAttribute('dir') === 'rtl';
            if (e.key === 'Escape') close();
            else if (e.key === 'ArrowLeft') step(rtl ? 1 : -1);
            else if (e.key === 'ArrowRight') step(rtl ? -1 : 1);
        });
        /* أعد رسم اللايت بوكس لو اللغة اتغيّرت وهو مفتوح */
        document.addEventListener('langchange', function () {
            if (el.overlay && !el.overlay.classList.contains('hidden')) render();
        });
        document.addEventListener('click', function (e) {
            if (!enabled()) return;
            var card = e.target.closest && e.target.closest('#projectsGrid .project-card');
            if (!card) return;
            var i = cardIndex(card);
            if (i > -1) { e.preventDefault(); open(i); }
        });
        document.addEventListener('keydown', function (e) {
            if (!enabled()) return;
            if (e.key !== 'Enter' && e.key !== ' ') return;
            var card = document.activeElement;
            if (!card || !card.classList || !card.classList.contains('project-card')) return;
            e.preventDefault();
            open(cardIndex(card));
        });
    }

    return { bind: bind, open: open, close: close, enabled: enabled };
})();

/* ============================================
   Dynamic Sections (من لوحة التحكم — تبويب الأقسام)
   ============================================ */
function renderDynamicSections() {
    var main = document.getElementById('main');
    if (!main) return;
    var d = DataManager.load();
    var secs = (d && d.sections) || [];
    /* امسح المخصّصة المرسومة قبل كده — الترتيب النهائي بعدها في applySectionOrder */
    Array.prototype.forEach.call(main.querySelectorAll('[data-dynamic-sec]'), function (node) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
    });
    secs.forEach(function (sec) {
        if (!sec || !sec.title || sec.hidden) return;
        /* رقم مؤقت — الرقم الحقيقي بيتحدد في applySectionOrder حسب الترتيب الجديد */
        var n = '00';
        var bg = '<div class="hero-bg"><div class="hero-pattern"></div></div>';
        var html = '<section class="section" id="' + escAttr(sec.id || '') + '">' + bg +
            '<div class="container">' +
            '<div class="section-header reveal"><span class="section-number">' + n + '</span>' +
            '<h2 class="section-title">' + escHtml(sec.title) + '</h2>' +
            (sec.desc ? '<p class="section-desc">' + escHtml(sec.desc) + '</p>' : '') +
            '</div>';
        var items = sec.items || [];
        if (sec.kind === 'text') {
            html += '<div class="dynamic-text-blocks">' + (items.map(function (it) {
                return '<div class="dynamic-text-block reveal"><h3 class="dynamic-text-title">' + escHtml(it.t) + '</h3>' + (it.d ? '<p class="dynamic-text-desc">' + escHtml(it.d) + '</p>' : '') + '</div>';
            }).join('') || '<p class="admin-hint">لا توجد أجزاء بعد — أضف أجزاء من لوحة التحكم.</p>') + '</div>';
        } else {
            html += '<div class="dynamic-card-grid">' + (items.map(function (it) {
                return '<div class="dynamic-card reveal"><h3 class="dynamic-card-title">' + escHtml(it.t) + '</h3>' + (it.d ? '<p class="dynamic-card-desc">' + escHtml(it.d) + '</p>' : '') + '</div>';
            }).join('') || '<p class="admin-hint">لا توجد أجزاء بعد — أضف أجزاء من لوحة التحكم.</p>') + '</div>';
        }
        html += '</div></section>';
        /* عنصر وسيط بدل innerHTML += على main عشان ما ندمّرش مستمعي الأحداث */
        var tpl = document.createElement('div');
        tpl.innerHTML = html;
        if (tpl.firstElementChild) main.appendChild(tpl.firstElementChild);
    });
}

function renderNavLinks() {
    var links = document.getElementById('navLinks');
    if (!links) return;
    var d = DataManager.load();
    var secs = (d && d.sections) || [];
    links.querySelectorAll('li.nav-custom').forEach(function (li) {
        if (li.parentNode) li.parentNode.removeChild(li);
    });
    secs.forEach(function (sec) {
        if (!sec || !sec.title || sec.hidden) return;
        var li = document.createElement('li');
        li.className = 'nav-custom';
        var a = document.createElement('a');
        a.href = '#' + escAttr(sec.id || '');
        a.className = 'nav-link';
        a.setAttribute('data-section', sec.id || '');
        a.textContent = sec.title;
        li.appendChild(a);
        links.appendChild(li);
    });
}

/* ============================================
   Preloader — opening shot of the site
   ============================================ */
(function () {
    var pre = document.getElementById('preloader');
    if (!pre) return;
    var bar = document.getElementById('preBar');
    var pct = document.getElementById('prePct');
    var v = 0, done = false;
    var winReady = false, dataReady = false;
    function finish() {
        if (done) return;
        done = true;
        clearInterval(iv);
        if (bar) bar.style.width = '100%';
        if (pct) pct.textContent = '100';
        setTimeout(function () {
            pre.classList.add('hide');
            setTimeout(function () { if (pre.parentNode) pre.parentNode.removeChild(pre); }, 700);
        }, 300);
    }
    /* ماينفعش الستار ينزل قبل ما اللايوت المنشور يتطبق — غير كده الهيرو
       بيرسم بنسخة غلط وبعدين بيتحوّل للقسم كله وبيعمل layout shift كبير.
       بنستنى الـload واللايوت، بس مع سقف زمني قصير حفاظًا على سرعة الفتح. */
    function settle() { if (winReady && dataReady) finish(); }
    var iv = setInterval(function () {
        v += Math.random() * 13 + 4;
        if (v > 96) v = 96;
        if (bar) bar.style.width = v + '%';
        if (pct) pct.textContent = String(Math.round(v));
    }, 120);

    function markWin() { winReady = true; setTimeout(settle, 250); }
    if (document.readyState === 'complete') markWin();
    else window.addEventListener('load', markWin);

    if (typeof whenLayoutReady === 'function') {
        whenLayoutReady().then(function () { dataReady = true; settle(); }, function () { dataReady = true; settle(); });
    } else dataReady = true;
    settle();

    setTimeout(function () { clearInterval(iv); finish(); }, 2600); // أمان: سقف أقصى عشان ما نفضلش مستنيين
})();

/* ============================================
   Motion UI — خلفية موشن + تفاعلات
   ============================================ */
var MotionUI = (function () {
    function reduced() { try { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
    function enabled() { try { var l = DataManager.getLayout(); return !(l && l.animations === 'none'); } catch (e) { return true; } }

    function hexA(hex, al) {
        if (!hex) return 'rgba(0,0,0,0)';
        var h = String(hex).replace('#', '');
        if (h.length === 3) h = h.split('').map(function (ch) { return ch + ch; }).join('');
        var n = parseInt(h, 16);
        return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + al + ')';
    }

    /* خلفية كانفس متحركة مستمرة ورا كل الأقسام */
    function initBackground() {
        var c = document.getElementById('bgCanvas');
        if (!c || !c.getContext) return;
        if (reduced() || !enabled()) { c.style.display = 'none'; return; }
        var ctx = c.getContext('2d');
        var W = 0, H = 0, DPR = 1, pts = [], orbs = [], raf = null, running = true;

        function colors() {
            var cs = getComputedStyle(document.documentElement);
            return [cs.getPropertyValue('--accent').trim() || '#8b5cf6', cs.getPropertyValue('--accent-2').trim() || '#06b6d4'];
        }

        function resize() {
            DPR = Math.min(window.devicePixelRatio || 1, 1.25);
            W = window.innerWidth; H = window.innerHeight;
            c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
            c.style.width = W + 'px'; c.style.height = H + 'px';
            ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
            var count = Math.min(40, Math.floor(W * H / 38000));
            pts = [];
            for (var i = 0; i < count; i++) {
                pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: Math.random() * 1.6 + 0.6 });
            }
            var m = Math.max(W, H);
            orbs = [
                { x: W * 0.22, y: H * 0.22, r: m * 0.34, vx: 0.16, vy: 0.12, a: 0.13, col: 0 },
                { x: W * 0.8, y: H * 0.68, r: m * 0.4, vx: -0.13, vy: -0.1, a: 0.1, col: 1 }
            ];
        }

        function step() {
            if (!running) return;
            raf = requestAnimationFrame(step);
            ctx.clearRect(0, 0, W, H);
            var cols = colors();
            var i, j, o, p;
            for (i = 0; i < orbs.length; i++) {
                o = orbs[i];
                o.x += o.vx; o.y += o.vy;
                if (o.x < -o.r) o.x = W + o.r; if (o.x > W + o.r) o.x = -o.r;
                if (o.y < -o.r) o.y = H + o.r; if (o.y > H + o.r) o.y = -o.r;
                var g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
                g.addColorStop(0, hexA(cols[o.col], o.a));
                g.addColorStop(1, hexA(cols[o.col], 0));
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill();
            }
            for (i = 0; i < pts.length; i++) {
                p = pts[i];
                p.x += p.vx; p.y += p.vy;
                if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
                if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;
            }
            // خطوط وصل الجزيئات = الأقسام متصلة ببعضها
            ctx.lineWidth = 1;
            var max2 = 120 * 120;
            for (i = 0; i < pts.length; i++) {
                for (j = i + 1; j < pts.length; j++) {
                    var dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
                    var d2 = dx * dx + dy * dy;
                    if (d2 < max2) {
                        ctx.strokeStyle = hexA(cols[0], (1 - d2 / max2) * 0.14);
                        ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke();
                    }
                }
            }
            ctx.fillStyle = hexA(cols[1], 0.55);
            for (i = 0; i < pts.length; i++) { p = pts[i]; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
        }

        window.addEventListener('resize', resize, { passive: true });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) { running = false; }
            else { running = true; resize(); requestAnimationFrame(step); }
        });
        resize();
        step();
    }

    /* ميلان 3D + توهج على الكروت (بالماوس فقط) */
    function initTilt() {
        var sel = '.project-card, .service-card, .contact-card, .dynamic-card, .about-card';
        document.addEventListener('pointermove', function (e) {
            var el = e.target.closest(sel);
            if (!el || e.pointerType !== 'mouse') { if (el) el.style.transform = ''; return; }
            var r = el.getBoundingClientRect();
            var px = (e.clientX - r.left) / r.width - 0.5;
            var py = (e.clientY - r.top) / r.height - 0.5;
            el.style.transform = 'perspective(900px) rotateY(' + (px * 8).toFixed(2) + 'deg) rotateX(' + (-py * 8).toFixed(2) + 'deg) translateY(-3px)';
            el.style.setProperty('--mx', ((px + 0.5) * 100).toFixed(1) + '%');
            el.style.setProperty('--my', ((py + 0.5) * 100).toFixed(1) + '%');
        });
        document.addEventListener('pointerout', function (e) {
            var el = e.target.closest(sel);
            if (el) { el.style.transform = ''; }
        });
    }

    /* تموجة على الأزرار عند الضغط */
    function initRipple() {
        var sel = '.btn, .filter-btn, .nav-toggle';
        document.addEventListener('click', function (e) {
            var btn = e.target.closest(sel);
            if (!btn) return;
            var r = btn.getBoundingClientRect();
            var s = document.createElement('span');
            s.className = 'btn-ripple';
            var d = Math.max(r.width, r.height);
            s.style.width = s.style.height = d + 'px';
            s.style.left = (e.clientX - r.left - d / 2) + 'px';
            s.style.top = (e.clientY - r.top - d / 2) + 'px';
            btn.appendChild(s);
            setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 620);
        });
    }

    /* بارالاكس بسيط على كرات الهيرو */
    function initParallax() {
        var a = document.querySelector('.orb-a'), b = document.querySelector('.orb-b');
        if (!a && !b) return;
        var on = function () {
            var y = window.scrollY || 0;
            if (a) a.style.transform = 'translate3d(0,' + (-y * 0.06).toFixed(1) + 'px,0)';
            if (b) b.style.transform = 'translate3d(0,' + (y * 0.05).toFixed(1) + 'px,0)';
        };
        window.addEventListener('scroll', on, { passive: true });
        on();
    }

    /* شريط التقدم + زر الرجوع لأعلى */
    function featureOn(key) {
        try { return SiteControls.features(DataManager.load())[key]; } catch (e) { return true; }
    }

    function initScrollChrome() {
        var bar = document.getElementById('scrollProgress');
        var btn = document.getElementById('backToTop');
        if (bar && !featureOn('scrollProgress')) bar = null;
        if (btn && !featureOn('backToTop')) btn = null;
        var on = function () {
            var h = document.documentElement.scrollHeight - window.innerHeight;
            var y = window.scrollY || document.documentElement.scrollTop || 0;
            if (bar) bar.style.width = (h > 0 ? Math.min(100, (y / h) * 100) : 0) + '%';
            if (btn) btn.classList.toggle('show', y > 420);
        };
        window.addEventListener('scroll', on, { passive: true });
        on();
        if (btn) btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    }

    /* أزرار مغناطيسية — تتبع المؤشر بخفة */
    function initMagnetic() {
        if (!(window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches)) return;
        document.addEventListener('pointermove', function (e) {
            var b = e.target && e.target.closest && e.target.closest('.btn');
            if (!b || e.pointerType !== 'mouse') return;
            var r = b.getBoundingClientRect();
            var dx = (e.clientX - r.left - r.width / 2) / (r.width / 2);
            var dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
            var tx = (dx * 7).toFixed(1);
            var ty = (dy * 4 - 3).toFixed(1);
            b.style.transform = 'translate(' + tx + 'px,' + ty + 'px)';
        });
        document.addEventListener('pointerout', function (e) {
            var b = e.target && e.target.closest && e.target.closest('.btn');
            if (!b || e.pointerType !== 'mouse') return;
            var rt = e.relatedTarget;
            if (!rt || !b.contains(rt)) b.style.transform = '';
        });
    }

    /* كيرسور مخصص: نقطة فورية + حلقة بتتابع بنعومة، تكبر فوق العناصر التفاعلية */
    function initCursor() {
        if (reduced()) return;
        if (!featureOn('cursor')) return;
        if (!(window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches)) return;
        var dot = document.getElementById('curDot'), ring = document.getElementById('curRing');
        if (!dot || !ring) return;
        var x = window.innerWidth / 2, y = window.innerHeight / 2, rx = x, ry = y;
        document.documentElement.classList.add('cur-on');
        window.addEventListener('pointermove', function (e) {
            if (e.pointerType && e.pointerType !== 'mouse') return;
            x = e.clientX; y = e.clientY;
            dot.style.transform = 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px)';
            var hover = e.target && e.target.closest && e.target.closest('a, button, .btn, .nav-link, .filter-btn, .project-card, .service-card, .contact-card, .dynamic-card, .about-card, .back-to-top');
            if (hover) document.documentElement.classList.add('cur-hover');
            else document.documentElement.classList.remove('cur-hover');
        }, { passive: true });
        (function loop() {
            rx += (x - rx) * 0.16;
            ry += (y - ry) * 0.16;
            ring.style.transform = 'translate(-50%,-50%) translate(' + rx.toFixed(2) + 'px,' + ry.toFixed(2) + 'px)';
            requestAnimationFrame(loop);
        })();
    }

    /* أمان: أي عنصر عدّى فوق الشاشة يتكشف فورًا (خصوصًا بعد القفز بالروابط) */
    function initRevealSafety() {
        var t = null;
        function run() {
            t = null;
            try { ScrollReveal.forceVisibleUpTo(window.innerHeight * 0.98); } catch (e) {}
        }
        window.addEventListener('scroll', function () { if (!t) t = setTimeout(run, 180); }, { passive: true });
        window.addEventListener('hashchange', function () { setTimeout(run, 80); });
        setTimeout(run, 500);
    }

    function init() {
        initBackground();
        initScrollChrome();
        initCursor();
        initRevealSafety();
        if (reduced() || !enabled()) return;
        try { if (window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches) initTilt(); } catch (e) {}
        initMagnetic();
        initRipple();
        initParallax();
    }

    return { init: init };
})();

/* ============================================
   Navigation + Init
   ============================================ */
document.addEventListener('DOMContentLoaded', function () {
    // فضّي أي صورة كبيرة من localStorage (موجودة في IndexedDB أصلًا) عشان المساحة تكفي لباقي البيانات
    try { DataManager.cleanupOversizedLogo(); } catch (e) {}

    // Init layout
    LayoutManager.init();

    // اللغة (إنجليزي افتراضي) — قبل أي رسم
    Lang.init();

    // Render site
    renderSite();

    // لو الصورة في IndexedDB بس — رجّعها للـ localStorage ثم ارسم الموقع تاني
    hydratePhoto().then(function (changed) {
        if (changed) renderSite();
    });

    // Init scroll reveal & counters
    ScrollReveal.init(); LazyBg.rescan();
    document.documentElement.setAttribute('data-reveal-ready', '1');
    CounterAnimation.init();

    // Motion background + interactive elements
    MotionUI.init();

    // لايت بوكس المشاريع
    ProjectLightbox.bind();

    // لو وصل data.json المنشور بعدها — طبّق الثيم واللايوت والبيانات وارسم من جديد
    // نطبّق الثيم/اللايوت في أبكر وقت ممكن (وقت ما الـfetch يخلص) عشان
    // ما يحصلش قفزة في الشكل (CLS) قدام المستخدم.
    remoteReady.then(function (d) {
        if (!d) { markLayoutReady(); return; }
        if (document.body) {
            var rt = DataManager.getTheme();
            if (rt) {
                document.documentElement.setAttribute('data-theme', rt);
                document.querySelectorAll('.theme-dot, .admin-theme-btn').forEach(function (el) {
                    el.classList.toggle('active', el.getAttribute('data-theme') === rt);
                });
            }
            LayoutManager.apply(DataManager.getLayout());
        }
        applyRemoteData();
        markLayoutReady();
    }, function () { markLayoutReady(); });

    var nav = document.getElementById('mainNav');
    var toggle = document.getElementById('navToggle');
    var links = document.getElementById('navLinks');

    if (toggle && links) {
        function navLabel(open) {
            return t(open
                ? { en: 'Close navigation menu', ar: 'إغلاق قائمة التنقل' }
                : { en: 'Open navigation menu', ar: 'فتح قائمة التنقل' });
        }
        toggle.addEventListener('click', function () {
            var open = links.classList.toggle('open');
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            toggle.setAttribute('aria-label', navLabel(open));
        });
        links.addEventListener('click', function (e) {
            if (e.target.closest('a')) {
                links.classList.remove('open');
                toggle.setAttribute('aria-expanded', 'false');
                toggle.setAttribute('aria-label', navLabel(false));
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' || !links.classList.contains('open')) return;
            links.classList.remove('open');
            toggle.setAttribute('aria-expanded', 'false');
            toggle.setAttribute('aria-label', 'فتح قائمة التنقل');
            toggle.focus();
        });
    }

    if (nav) {
        window.addEventListener('scroll', function () {
            nav.classList.toggle('scrolled', window.scrollY > 50);
        }, { passive: true });
    }

    // Active nav on scroll
    var sections = document.querySelectorAll('.hero, .section');
    window.addEventListener('scroll', function () {
        var scrollPos = window.scrollY + 100;
        sections.forEach(function (sec) {
            if (sec.offsetTop <= scrollPos && sec.offsetTop + sec.offsetHeight > scrollPos) {
                var id = sec.getAttribute('id');
                document.querySelectorAll('.nav-link').forEach(function (l) {
                    l.classList.toggle('active', l.getAttribute('data-section') === id);
                });
            }
        });
    }, { passive: true });

    var form = document.getElementById('commentForm');
    var photoInput = document.getElementById('commentPhoto');
    if (photoInput) photoInput.addEventListener('change', function () {
        var selected = photoInput.files[0];
        commentPhoto = null;
        var preview = document.getElementById('commentPhotoPreview');
        preview.hidden = true; preview.removeAttribute('src');
        if (!selected) return;
        photoInput.setCustomValidity(t({en:'Preparing photo…',ar:'بنجهز الصورة…'}));
        makeCommentPhoto(selected).then(function (value) {
            if (photoInput.files[0] !== selected) return;
            commentPhoto = value; preview.src = 'data:image/webp;base64,' + value; preview.hidden = false;
            photoInput.setCustomValidity('');
        }).catch(function () {
            if (photoInput.files[0] !== selected) return;
            photoInput.value = ''; photoInput.setCustomValidity('');
            commentNotice(t({en:'Could not read the photo. Use JPG, PNG or WebP, up to 10 MB.',ar:'مقدرناش نقرأ الصورة. اختار JPG أو PNG أو WebP لحد ١٠ ميجابايت.'}));
        });
    });
    if (form) form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var name = document.getElementById('commentName');
        var text = document.getElementById('commentText');
        var button = form.querySelector('button[type=submit]');
        if (!name.value.trim() || !text.value.trim()) return;
        button.disabled = true;
        try {
            var response = await fetch('/api/comments', { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: name.value, role: document.getElementById('commentRole').value, relation: document.getElementById('commentRelation').value, photo: commentPhoto, text: text.value }) });
            if (response.status === 429) {
                commentNotice(t({ en: 'Too many comments. Please try later.', ar: 'تعليقات كتير. جرّب تاني بعد شوية.' })); return;
            }
            if (response.status === 400) { commentNotice(t({en:'Use plain text without links and fill the required fields.',ar:'كمّل الخانات المطلوبة واكتب من غير روابط.'})); return; }
            if (!response.ok) throw new Error('post failed');
            form.reset(); commentPhoto = null;
            var preview = document.getElementById('commentPhotoPreview'); preview.hidden = true; preview.removeAttribute('src');
            commentNotice(t({ en: 'Comment posted.', ar: 'تم نشر التعليق.' }));
            renderComments();
        } catch (e) { commentNotice(t({ en: 'Could not post your comment. Try again later.', ar: 'مقدرناش ننشر التعليق. جرّب تاني بعد شوية.' })); }
        finally { button.disabled = false; }
    });
    var more = document.getElementById('commentsMore');
    if (more) more.addEventListener('click', function () { if (commentOffset !== null) renderComments(commentOffset); });
    /* التعليقات بتتحمّل لما القسم يقرّب للشاشة، مش مع أول تحميل */
    (function () {
        var sec = document.getElementById('comments');
        if (!sec || !('IntersectionObserver' in window)) { renderComments(); return; }
        var io = new IntersectionObserver(function (entries) {
            if (!entries.some(function (e) { return e.isIntersecting; })) return;
            io.disconnect();
            renderComments();
        }, { rootMargin: '400px 0px' });
        io.observe(sec);
    })();
});

var commentOffset = null, commentRequest = 0, commentPhoto = null;
var commentRelations = {
    client: {en:'Client', ar:'عميل'}, collaborator: {en:'Worked together', ar:'اشتغلنا سوا'},
    friend: {en:'Friend', ar:'صديق'}, supporter: {en:'Supporter', ar:'متابع وداعم'}
};
async function makeCommentPhoto(file) {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error('photo type or size');
    var url = URL.createObjectURL(file);
    try {
        var im = new Image();
        await new Promise(function (yes,no) { im.onload = yes; im.onerror = no; im.src = url; });
        var edge = Math.min(im.naturalWidth,im.naturalHeight);
        if (!edge || im.naturalWidth * im.naturalHeight > 40 * 1024 * 1024) throw new Error('photo dimensions');
        var c = document.createElement('canvas'); c.width = c.height = Math.min(edge, 192);
        c.getContext('2d').drawImage(im,(im.naturalWidth-edge)/2,(im.naturalHeight-edge)/2,edge,edge,0,0,c.width,c.height);
        var data = c.toDataURL('image/webp',0.78);
        if (!data.startsWith('data:image/webp;base64,') || data.length > 98304) throw new Error('photo conversion');
        return data.split(',')[1];
    } finally { URL.revokeObjectURL(url); }
}
function commentNotice(message) {
    var status = document.getElementById('commentStatus');
    if (status) status.textContent = message;
}
async function renderComments(offset) {
    var list = document.getElementById('commentsList');
    if (!list) return;
    var more = document.getElementById('commentsMore');
    var id = ++commentRequest;
    if (more) more.disabled = true;
    try {
        var response = await fetch('/api/comments?offset=' + (offset || 0), { cache: 'no-store' });
        if (!response.ok) throw new Error('list failed');
        var page = await response.json();
        if (id !== commentRequest) return;
        var comments = page.items || [];
        commentOffset = page.next == null ? null : page.next;
        if (more) { more.hidden = commentOffset === null; more.disabled = false; }
        var loc = t({ en: 'en-GB', ar: 'ar-EG' });
        var html = comments.map(function (c) {
            var initial = (c.name || '?')[0];
            var dateStr = new Date(c.date).toLocaleDateString(loc, { year: 'numeric', month: 'short', day: 'numeric' });
            var safePhoto = typeof c.photo === 'string' && /^[a-zA-Z0-9+/]+={0,2}$/.test(c.photo) && c.photo.length < 22000;
            var avatar = safePhoto ? '<img width="48" height="48" decoding="async" loading="lazy" alt="" src="data:image/webp;base64,' + c.photo + '">' : escHtml(initial);
            var relation = Object.prototype.hasOwnProperty.call(commentRelations,c.relation) ? '<span class="testimonial-relation">' + escHtml(t(commentRelations[c.relation])) + '</span>' : '';
            return '<article class="comment-card testimonial-card"><div class="testimonial-mark" aria-hidden="true">❝</div><blockquote class="comment-text" dir="auto">' + escHtml(c.text) + '</blockquote><div class="comment-header"><div class="comment-avatar">' + avatar + '</div><div class="testimonial-person"><b class="comment-name" dir="auto">' + escHtml(c.name) + '</b><span dir="auto">' + escHtml(c.role || '') + '</span></div>' + relation + '</div><time class="comment-date" datetime="' + escAttr(c.date) + '">' + escHtml(dateStr) + '</time></article>';
        }).join('');
        if (offset) list.insertAdjacentHTML('beforeend', html);
        else list.innerHTML = html || '<div class="comments-empty">' + escHtml(t({ en: 'No comments yet. Be the first to leave one!', ar: 'لا توجد تعليقات بعد. كن أول من يعلّق!' })) + '</div>';
    } catch (e) {
        if (id !== commentRequest) return;
        if (more) more.disabled = false;
        if (!offset) list.textContent = t({ en: 'Comments are temporarily unavailable.', ar: 'التعليقات مش متاحة مؤقتاً.' });
    }
}

function escHtml(s) {
    var div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
}

function escAttr(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sanitizeInput(str) {
    return String(str || '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<iframe[\s\S]*?<\/iframe>/gi, '').replace(/on\w+="[^"]*"/gi, '').replace(/on\w+='[^']*'/gi, '').trim();
}

function isValidURL(str) {
    try { var u = new URL(str); return u.protocol === 'http:' || u.protocol === 'https:'; } catch (e) { return false; }
}

/* صورة مشروع: رابط http(s) أو ملف محلي داخل assets/ (مسار نسبي يعمل محليًا وعلى أي نطاق) */
/* نسخ WebP مولّدة وقت البناء (خريطة jpg → webp). أي صورة جديدة مش في الخريطة بتتعرض بأصلها */
var WEBP_MAP = __WEBP_MAP__;
function webpOf(src) { return (typeof src === 'string' && WEBP_MAP[src]) || src; }

function isValidImgSrc(str) {
    if (!str || typeof str !== 'string') return false;
    str = str.trim();
    if (!str || /\s/.test(str) || str.indexOf('..') > -1) return false;
    if (/^https?:\/\//i.test(str)) return isValidURL(str);
    return /^(?:\.\/|\/)?assets\//.test(str);
}

/* ---- Depth effects: loaded on idle, fine pointers only, skipped for reduced motion ---- */
(function () {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!fine || calm) return;
    var run = function () {
        var raf = 0, card = null, px = 0, py = 0;
        var grid = document.getElementById('projectsGrid');
        if (grid) {
            grid.addEventListener('pointermove', function (e) {
                var c = e.target.closest && e.target.closest('.project-card');
                if (card && card !== c) card.classList.remove('is-tilting');
                card = c; px = e.clientX; py = e.clientY;
                if (!c || raf) return;
                raf = requestAnimationFrame(function () {
                    raf = 0; if (!card) return;
                    var r = card.getBoundingClientRect();
                    var x = (px - r.left) / r.width, y = (py - r.top) / r.height;
                    card.style.setProperty('--ry', ((x - 0.5) * 10).toFixed(2) + 'deg');
                    card.style.setProperty('--rx', ((0.5 - y) * 8).toFixed(2) + 'deg');
                    card.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
                    card.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
                    card.classList.add('is-tilting');
                });
            });
            grid.addEventListener('pointerleave', function () { if (card) card.classList.remove('is-tilting'); card = null; });
        }
        var hero = document.getElementById('hero'), name = document.getElementById('heroName'), hr = 0;
        if (hero && name) hero.addEventListener('pointermove', function (e) {
            if (hr) return;
            hr = requestAnimationFrame(function () {
                hr = 0; var r = hero.getBoundingClientRect();
                name.style.setProperty('--hx', (((e.clientX - r.left) / r.width - 0.5) * -3).toFixed(2));
                name.style.setProperty('--hy', (2.2 + ((e.clientY - r.top) / r.height - 0.5) * 2).toFixed(2));
            });
        });
    };
    (window.requestIdleCallback || function (f) { setTimeout(f, 800); })(run);
})();

/* ---- design pass 3: mobile bottom bar, active section, stat count-up, service numerals ---- */
(function () {
    try {
        var links = Array.prototype.slice.call(document.querySelectorAll('#navLinks .nav-link'));
        if (links.length && !document.querySelector('.m-bar')) {
            var ico = {
                hero: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
                about: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
                projects: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
                services: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
                contact: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'
            };
            var bar = document.createElement('nav');
            bar.className = 'm-bar';
            bar.setAttribute('aria-label', 'Sections');
            links.forEach(function (a) {
                var k = a.getAttribute('data-section');
                var b = document.createElement('a');
                b.href = a.getAttribute('href');
                b.setAttribute('data-section', k);
                b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ico[k] || ico.hero) + '</svg><span></span>';
                b.lastChild.textContent = a.textContent;
                bar.appendChild(b);
            });
            document.body.appendChild(bar);
            var setOn = function () {
                var cur = (document.querySelector('#navLinks .nav-link.active') || {}).getAttribute && document.querySelector('#navLinks .nav-link.active').getAttribute('data-section');
                Array.prototype.forEach.call(bar.children, function (b, i) {
                    b.classList.toggle('on', b.getAttribute('data-section') === cur);
                    var src = links[i]; if (src && b.lastChild.textContent !== src.textContent) b.lastChild.textContent = src.textContent;
                });
            };
            new MutationObserver(setOn).observe(document.getElementById('navLinks'), { attributes: true, subtree: true, childList: true, characterData: true });
            window.addEventListener('scroll', setOn, { passive: true });
            setOn();
        }
        var n = 0;
        var tagSv = function () { document.querySelectorAll('.services-grid .service-card:not([data-n])').forEach(function (c) { n++; c.setAttribute('data-n', ('0' + n).slice(-2)); }); };
        new MutationObserver(function () { n = 0; document.querySelectorAll('.services-grid .service-card').forEach(function (c) { n++; c.setAttribute('data-n', ('0' + n).slice(-2)); }); }).observe(document.body, { childList: true, subtree: true });
        tagSv();
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
            var done = false;
            var io = new IntersectionObserver(function (es) {
                es.forEach(function (e) {
                    if (!e.isIntersecting || done) return; done = true; io.disconnect();
                    e.target.querySelectorAll('.hero-stat-num').forEach(function (el) {
                        var raw = el.getAttribute('data-value') || el.textContent; var m = raw.match(/^(\D*)(\d+)(\D*)$/); if (!m) return;
                        var to = +m[2], t0 = performance.now();
                        (function step(t) { var p = Math.min(1, (t - t0) / 1200); el.textContent = m[1] + Math.round(to * (1 - Math.pow(1 - p, 3))) + m[3]; if (p < 1) requestAnimationFrame(step); })(t0);
                    });
                });
            }, { threshold: 0.4 });
            var hs = document.getElementById('heroStats'); if (hs) io.observe(hs);
        }
    } catch (e) { }
})();
;(function(){
  try{
    var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;
    // section crosshair divider
    var secs=[].slice.call(document.querySelectorAll('section.section'));
    if('IntersectionObserver' in window){
      var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('p4-in');io.unobserve(e.target);}});},{threshold:.05});
      secs.forEach(function(s){io.observe(s);});
    } else secs.forEach(function(s){s.classList.add('p4-in');});
    // hero spotlight follows pointer (desktop) 
    var hero=document.getElementById('hero');
    if(hero&&!rm&&matchMedia('(hover:hover)').matches){
      hero.addEventListener('pointermove',function(e){var r=hero.getBoundingClientRect();hero.style.setProperty('--mx',(e.clientX-r.left)+'px');hero.style.setProperty('--my',(e.clientY-r.top)+'px');},{passive:true});
    }
    // project index chips + mobile swipe hint/progress
    var grid=document.getElementById('projectsGrid');
    if(grid){
      var tag=function(){var n=0;[].forEach.call(grid.children,function(c){if(c.classList&&c.classList.contains('project-card')){n++;var sp=c.querySelector('.p4-idx');if(!sp){sp=document.createElement('span');sp.className='p4-idx';sp.setAttribute('aria-hidden','true');c.insertBefore(sp,c.firstChild);}sp.textContent=(n<10?'0':'')+n;}});};
      new MutationObserver(tag).observe(grid,{childList:true});tag();
      var hint=document.createElement('div');hint.className='p4-hint';hint.setAttribute('aria-hidden','true');
      hint.innerHTML='<span></span><i><b></b></i>';
      var lbl=function(){var ar=(document.documentElement.lang||'ar').indexOf('ar')===0;hint.firstChild.textContent=ar?'اسحب لمشاهدة الأعمال':'Swipe through the work';};
      lbl();new MutationObserver(lbl).observe(document.documentElement,{attributes:true,attributeFilter:['lang','dir']});
      grid.parentNode.insertBefore(hint,grid);
      var bar=hint.querySelector('b');
      grid.addEventListener('scroll',function(){var m=grid.scrollWidth-grid.clientWidth;if(m<=0)return;var p=Math.abs(grid.scrollLeft)/m;bar.style.setProperty('--p4x',(p*300)+'%');bar.style.transform='translateX('+((document.dir==='rtl'||document.documentElement.dir==='rtl')?-1:1)*p*300+'%)';},{passive:true});
    }
  }catch(e){}
})();
;(function(){
  try{
    var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;
    // renumber chips in visible order (filters)
    var grid=document.getElementById('projectsGrid');
    var renum=function(){if(!grid)return;var n=0;[].forEach.call(grid.querySelectorAll('.project-card'),function(c){if(c.offsetParent===null)return;n++;var s=c.querySelector('.p4-idx');if(s)s.textContent=(n<10?'0':'')+n;});};
    var tb=document.getElementById('projectsToolbar');
    if(tb)tb.addEventListener('click',function(){setTimeout(renum,60);setTimeout(renum,500);if(grid)setTimeout(function(){grid.scrollLeft=0;},80);});
    // carousel active card
    if(grid&&'IntersectionObserver' in window){
      var act=new IntersectionObserver(function(es){es.forEach(function(e){e.target.classList.toggle('is-active',e.isIntersecting);});},{root:grid,threshold:.75});
      var watch=function(){[].forEach.call(grid.querySelectorAll('.project-card'),function(c){if(!c.__p4){c.__p4=1;act.observe(c);}});};
      watch();new MutationObserver(watch).observe(grid,{childList:true});
    }
    if(rm)return;
    // hero parallax
    var hero=document.getElementById('hero'),tick=false;
    if(hero){addEventListener('scroll',function(){if(tick)return;tick=true;requestAnimationFrame(function(){tick=false;var y=scrollY,h=hero.offsetHeight;if(y>h){return;}hero.style.setProperty('--hp',(y*.18).toFixed(1)+'px');hero.style.setProperty('--ho',Math.max(.15,1-y/(h*.9)).toFixed(2));});},{passive:true});}
    // cursor ring + magnetic buttons (mouse only)
    if(matchMedia('(hover:hover) and (pointer:fine)').matches){
      var c=document.createElement('div');c.className='p4-cursor';c.setAttribute('aria-hidden','true');document.body.appendChild(c);
      var x=0,y2=0,tx=0,ty=0,run=false;
      var loop=function(){x+=(tx-x)*.22;y2+=(ty-y2)*.22;c.style.transform='translate3d('+x+'px,'+y2+'px,0)';if(Math.abs(tx-x)>.1||Math.abs(ty-y2)>.1)requestAnimationFrame(loop);else run=false;};
      addEventListener('pointermove',function(e){tx=e.clientX;ty=e.clientY;c.classList.add('on');if(!run){run=true;requestAnimationFrame(loop);}
        var t=e.target.closest&&e.target.closest('.project-card,a,button,.btn');
        var work=t&&t.classList.contains('project-card');
        c.classList.toggle('work',!!work);c.classList.toggle('link',!!t&&!work);
        c.textContent=work?((document.documentElement.lang||'ar').indexOf('ar')===0?'عرض':'View'):'';
      },{passive:true});
      document.addEventListener('pointerleave',function(){c.classList.remove('on');});
      [].forEach.call(document.querySelectorAll('.btn-primary,.btn-ghost'),function(b){
        b.addEventListener('pointermove',function(e){var r=b.getBoundingClientRect();b.style.transform='translate('+((e.clientX-r.left-r.width/2)*.18).toFixed(1)+'px,'+((e.clientY-r.top-r.height/2)*.25).toFixed(1)+'px)';});
        b.addEventListener('pointerleave',function(){b.style.transform='';});
      });
    }
  }catch(e){}
})();
;(function(){try{
  var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;if(rm)return;
  var go=function(id){var s=document.getElementById(id);if(!s)return;setTimeout(function(){s.classList.remove('p4-focus');void s.offsetWidth;s.classList.add('p4-focus');setTimeout(function(){s.classList.remove('p4-focus');},1300);},450);};
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;var id=a.getAttribute('href').slice(1);if(id)go(id);});
}catch(e){}})();
