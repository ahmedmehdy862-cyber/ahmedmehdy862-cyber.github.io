/* لوحة التحكم + النشر: بتتحمّل عند الطلب فقط (مش للزوار) */
function onReady(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }

var Publisher = (function () {
    var TOKEN_KEY = 'amahdy_gh_token';
    var AUTO_KEY = 'amahdy_auto_publish';
    var REPO = 'ahmedmehdy862-cyber/ahmedmehdy862-cyber.github.io';
    var FILE_PATH = 'data.json';
    var HTML_PATH = 'index.html';
    var BRANCH = 'main';
    var API = 'https://api.github.com/repos/' + REPO + '/contents/' + FILE_PATH;
    var HTML_API = 'https://api.github.com/repos/' + REPO + '/contents/' + HTML_PATH;
    var timer = null;
    var publishing = false;
    var queued = false;
    var lastPublishAt = 0;
    var MIN_PUBLISH_GAP = 20000;

    function getToken() { try { return (sessionStorage.getItem(TOKEN_KEY) || '').trim(); } catch (e) { return ''; } }
    function setToken(v) { try { if (v) sessionStorage.setItem(TOKEN_KEY, v.trim()); else sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} }
    function isAuto() { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch (e) { return true; } }
    function setAuto(v) { try { localStorage.setItem(AUTO_KEY, v ? '1' : '0'); } catch (e) {} }

    function statusEl() { return document.getElementById('publishStatus'); }

    /* شارة حالة النشر في أعلى اللوحة (ظاهرة دايمًا) */
    function badgeEl() { return document.getElementById('adminPublishBadge'); }
    function setBadge(text, cls) {
        var b = badgeEl();
        if (!b) return;
        b.textContent = text;
        b.className = 'admin-publish-badge ' + (cls || '');
    }

    function setStatus(state, extra) {
        var badge = {
            noToken: ['النشر: يحتاج GitHub Token', 'badge-idle'],
            autoOff: ['النشر التلقائي: متوقف', 'badge-off'],
            publishing: ['جاري النشر…', 'badge-work'],
            ok: ['تم النشر ✓', 'badge-ok'],
            idleReady: ['النشر التلقائي مفعّل', 'badge-ok'],
            photoPending: ['الصورة لم تُنشر بعد', 'badge-warn'],
            error: ['فشل النشر', 'badge-err'],
            checking: ['بنتأكد إن التحديث وصل للجمهور…', 'badge-work'],
            liveOk: ['تم التحديث للجمهور ✓', 'badge-ok'],
            livePending: ['تم النشر — التحديث بيوصل خلال دقائق', 'badge-warn'],
            pulled: ['تم تحديث النسخة المحلية من الموقع ✓', 'badge-ok']
        }[state];
        if (badge) setBadge(badge[0], badge[1]);
        var el = statusEl();
        if (!el) return;
        var map = {
            noToken: ['status-warn', 'أدخل GitHub Token واحفظه — عشان أي تعديل يوصل للجمهور تلقائيًا.'],
            autoOff: ['status-warn', 'النشر التلقائي متوقف — التعديلات محفوظة محليًا فقط.'],
            publishing: ['', 'جاري النشر إلى الموقع...'],
            ok: ['status-ok', 'تم النشر ✓ — الموقع هيتحدث خلال دقيقة تقريبًا.'],
            idleReady: ['status-ok', 'النشر التلقائي مفعّل — أي تعديل تحفظه هيتنشر تلقائيًا.'],
            photoPending: ['status-warn', 'صورتك لسه محليًا بس — اضغط «انشر الآن» عشان تظهر للزوار في كل الأجهزة.'],
            error: ['status-err', 'فشل النشر: ' + (/not accessible|forbidden|Bad credentials|Not Found/i.test(String(extra || '')) ? 'التوكن مش مسموح له يكتب على الريبو (Contents = Read and write) أو منتهي. (' + extra + ')' : (extra || 'خطأ غير معروف'))],
            checking: ['', 'جاري التحقق من وصول التحديث إلى الموقع الحي…'],
            liveOk: ['status-ok', 'تم التحديث للجمهور ✓ — الزوار شايفين أحدث نسخة من الموقع.'],
            livePending: ['status-warn', 'تم النشر — Vercel بياخد دقيقة تقريبًا لبناء التحديث، جرّب تحديث الصفحة بعد شوية.'],
            pulled: ['status-ok', 'تم سحب النسخة المنشورة واعتمادها على المتصفح ✓ — أي تعديل جديد هينشر من عليها.']
        };
        var m = map[state] || ['', extra || ''];
        el.className = 'admin-hint ' + m[0];
        el.textContent = m[1];
    }

    function refreshStatus() {
        if (!getToken()) { setStatus('noToken'); return; }
        if (!isAuto()) { setStatus('autoOff'); return; }
        var rem = DataManager.getRemote();
        var localPhoto = false;
        try { localPhoto = !!localStorage.getItem('amahdy_logo'); } catch (e) {}
        if (localPhoto && !(rem && rem.photoUrl)) { setStatus('photoPending'); return; }
        setStatus('idleReady');
    }

    function b64encode(str) {
        return btoa(unescape(encodeURIComponent(str)));
    }

    function headers(extra) {
        var h = {
            'Authorization': 'Bearer ' + getToken(),
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28'
        };
        if (extra) for (var k in extra) h[k] = extra[k];
        return h;
    }

    function api(url, method, body) {
        return fetch(url, {
            method: method,
            headers: headers(body ? { 'Content-Type': 'application/json' } : null),
            body: body ? JSON.stringify(body) : undefined
        });
    }

    function shrinkImage(src, maxSide, quality, cb) {
        var img = new Image();
        img.onload = function () {
            try {
                var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
                var w = Math.max(1, Math.round(img.width * scale));
                var h = Math.max(1, Math.round(img.height * scale));
                var c = document.createElement('canvas');
                c.width = w; c.height = h;
                var ctx = c.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                cb(c.toDataURL('image/jpeg', quality));
            } catch (e) { cb(src); }
        };
        img.onerror = function () { cb(src); };
        img.src = src;
    }

    function withShrink(src, cb) {
        if (src && src.indexOf('data:') === 0 && src.length > 400000) shrinkImage(src, 1024, 0.85, cb);
        else cb(src);
    }

    function buildPayload(cb) {
        var d = DataManager.load() || {};
        var payload = {
            profile: d.profile || {},
            site: d.site || {},
            stats: d.stats || [],
            skills: d.skills || [],
            projects: d.projects || [],
            services: d.services || [],
            sections: d.sections || [],
            sectionOrder: d.sectionOrder || [],
            seo: d.seo || {},
            features: d.features || {},
            contactNote: d.contactNote || '',
            theme: DataManager.getTheme() || 'neon',
            layout: DataManager.getLayout(),
            photoUrl: null,
            updatedAt: new Date().toISOString()
        };

        function remotePhoto() {
            var rem = DataManager.getRemote();
            return (rem && rem.photoUrl) || null;
        }

        function finish(photo) { payload.photoUrl = photo; cb(payload); }

        // 1) الصورة في localStorage
        var logo = DataManager.getLogo();
        if (DataManager.hasLocalLogo() && logo && logo.indexOf('data:') === 0) {
            withShrink(logo, finish);
            return;
        }
        // 2) لو مش موجودة — جيبها من IndexedDB واحفظها محليًا
        FileStore.get('profile_logo').then(function (blob) {
            if (!blob) { finish(remotePhoto()); return; }
            var reader = new FileReader();
            reader.onload = function (ev) {
                var dataUrl = ev.target.result;
                DataManager.storeLogo(dataUrl);
                withShrink(dataUrl, finish);
            };
            reader.onerror = function () { finish(remotePhoto()); };
            reader.readAsDataURL(blob);
        }).catch(function () { finish(remotePhoto()); });
    }

    /* نسخ من الـSHA المعروف — بتتجدّد من ردّ الـPUT نفسها.
       العميل الوحيد هو اللوحة، والـ409 (حد تاني عدّل) بي force-refresh. */
    var _shaCache = { data: null, html: null, seoSig: null };

    function getSha(force) {
        if (!force && _shaCache.data) return Promise.resolve(_shaCache.data);
        return api(API + '?ref=' + BRANCH, 'GET').then(function (r) {
            if (r.status === 404) return null;
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json().then(function (j) { _shaCache.data = j.sha || null; return _shaCache.data; });
        });
    }

    function put(content, sha, attempt) {
        var body = {
            message: 'publish: تحديث محتوى الموقع ' + new Date().toISOString(),
            content: content,
            branch: BRANCH
        };
        if (sha) body.sha = sha;
        return api(API, 'PUT', body).then(function (r) {
            if (r.status === 409 && !attempt) {
                return getSha(true).then(function (newSha) { return put(content, newSha, true); });
            }
            if (!r.ok) {
                return r.json().catch(function () { return {}; }).then(function (j) {
                    throw new Error((j && j.message) || ('HTTP ' + r.status));
                });
            }
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (j && j.content && j.content.sha) _shaCache.data = j.content.sha;
                return true;
            });
        });
    }

    function ensureRemote(done) {
        if (DataManager.getRemote()) { done(); return; }
        fetch('data.json', { cache: 'no-cache' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) { if (d && d.profile) DataManager.setRemote(d); })
            .catch(function () {})
            .then(done, done);
    }

    /* ============================================
       مزامنة وسوم الـSEO مع وسوم index.html
       ------------------------------------------------------------
       واتساب/فيسبوك/تويتر **مش بيشغلوا JavaScript** — بيقرا
       الـHTML الستاتيك بس. يعني لو الـtitle متغيّرش في index.html
       الـpreview هيبان بالعنوان القديم.

       الحل: مع كل نشر بنكتب وسوم الـSEO الإضافية جوه index.html
       كمان، عشان اللي بيقرا الملف يلقا نفس الكلام.
       ============================================ */
    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /* بيلاقي التاج بالـmarker (زي property="og:title") ويغيّر الـcontent بتاعه */
    function setTag(html, marker, value) {
        var low = html.toLowerCase();
        var i = low.indexOf(marker.toLowerCase());
        if (i < 0) return html;
        var start = html.lastIndexOf('<', i);
        var end = html.indexOf('>', i);
        if (start < 0 || end < 0) return html;
        var tag = html.slice(start, end + 1);
        var next;
        if (/\scontent\s*=\s*["'][^"']*["']/i.test(tag)) {
            next = tag.replace(/\scontent\s*=\s*["'][^"']*["']/i, ' content="' + escHtml(value) + '"');
        } else {
            next = tag.replace(/>$/, ' content="' + escHtml(value) + '">');
        }
        return html.slice(0, start) + next + html.slice(end + 1);
    }

    function setTitleTag(html, title) {
        return html.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + escHtml(title) + '</title>');
    }

    function buildHtmlSeo(payload, current) {
        var CFG = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG) || {};
        var base = CFG.siteUrl || '';
        function abs(v) {
            var s = String(v || '').trim();
            if (!s) return '';
            if (/^https?:\/\//i.test(s)) return s;
            if (/^[\w./-]+\.(png|jpe?g|webp|avif|gif|svg)$/i.test(s)) return base.replace(/\/$/, '') + '/' + s.replace(/^\//, '');
            return '';
        }
        var seo = payload.seo || {};
        var title = String(seo.title || '').trim() || String(CFG.defaultTitle || current.title || '').trim();
        var desc = String(seo.description || '').trim();
        var img = abs(seo.ogImage) || abs(CFG.ogImage);
        var alt = String(seo.ogImageAlt || CFG.ogImageAlt || '').trim();
        var out = current.html;
        /* JSON-LD + نسخة ثابتة لقائمة الأعمال: بتتحدّث مع كل نشر عشان الزواحف بدون JS تشوفها */
        try {
            if (typeof SiteControls !== 'undefined' && SiteControls.buildStructuredData) {
                var ld = JSON.stringify(SiteControls.buildStructuredData(payload, 'ar')).replace(/</g, '\\u003c');
                out = out.replace(/(<script type="application\/ld\+json" id="ldSeo">)[\s\S]*?(<\/script>)/, function (m, a1, a2) { return a1 + ld + a2; });
                var fb = SiteControls.buildStaticFallback(payload);
                out = out.replace(/<!--seo-static:start-->[\s\S]*?<!--seo-static:end-->/, function () { return '<!--seo-static:start-->' + fb + '<!--seo-static:end-->'; });
            }
        } catch (e) { /* مانوقفش النشر بسبب الـSEO */ }
        out = setTitleTag(out, title);
        out = setTag(out, 'name="description"', desc);
        out = setTag(out, 'property="og:title"', title);
        out = setTag(out, 'property="og:description"', desc);
        if (img) {
            out = setTag(out, 'property="og:image"', img);
            out = setTag(out, 'property="og:image:secure_url"', img);
            out = setTag(out, 'name="twitter:image"', img);
        }
        if (alt) {
            out = setTag(out, 'property="og:image:alt"', alt);
            out = setTag(out, 'name="twitter:image:alt"', alt);
        }
        return out;
    }

    function fetchIndexHtml() {
        return api(HTML_API + '?ref=' + BRANCH, 'GET').then(function (r) {
            if (!r.ok) throw new Error('index.html HTTP ' + r.status);
            return r.json();
        }).then(function (j) {
            var bin = String(j.content || '').replace(/\s/g, '');
            var bytes = Uint8Array.from(atob(bin), function (c) { return c.charCodeAt(0); });
            return { html: new TextDecoder('utf-8').decode(bytes), sha: j.sha || null };
        });
    }

    /* لو مش قادر يعدّل الـHTML هنكمل نشر الداتا عادي من غير ما هنشرعتمد */
    function putIndexHtml(html, sha) {
        var body = {
            message: 'publish: تحديث وسوم SEO في index.html ' + new Date().toISOString(),
            content: b64encode(html),
            branch: BRANCH
        };
        if (sha) body.sha = sha;
        return api(HTML_API, 'PUT', body).then(function (r) { return r.ok; });
    }

    /* بصمة وسوم الـSEO — لو مافيش تغيّر فيها مانعملش لا GET ولا PUT للـHTML (أوفر رحلة) */
    function seoSignature(payload) {
        var s = (payload && payload.seo) || {};
        var c = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG) || {};
        return JSON.stringify([
            String(s.title || ''), String(s.description || ''), String(s.keywords || ''),
            String(s.ogImage || ''), String(s.ogImageAlt || ''),
            String(c.defaultTitle || ''), String(c.ogImage || ''), String(c.ogImageAlt || ''),
            JSON.stringify(((payload && payload.projects) || []).map(function (p) { return [p.title, p.image, p.link, p.status, p.categoryLabel, p.year]; })),
            JSON.stringify((payload && payload.profile) || {})
        ]);
    }

    function syncStaticSeo(payload) {
        var sig = seoSignature(payload);
        if (_shaCache.seoSig && _shaCache.seoSig === sig && _shaCache.html) return Promise.resolve(true);
        return fetchIndexHtml().then(function (cur) {
            if (sig === _shaCache.seoSig && cur.sha === _shaCache.html) return true;
            var next = buildHtmlSeo(payload, cur);
            if (next === cur.html) { _shaCache.seoSig = sig; _shaCache.html = cur.sha; return true; }
            return putIndexHtml(next, cur.sha).then(function (ok) {
                if (ok) { _shaCache.seoSig = sig; _shaCache.html = cur.sha; }
                return ok;
            });
        }).catch(function () { return false; });
    }

    /* ============================================
       data.js — نسخة الرسم الأولي والاحتياط
       ------------------------------------------------------------
       أول رسم للزائر الجديد بييجي من data.js قبل ما data.json يوصل،
       ولو الجلب فشل (شبكة ضعيفة/حجب) data.js هي المصدر الوحيد.
       لو الملف ده يفضل قديم (مثلاً 22 مشروع بدل 4 المنشورة) أول رسم
       بيعرض محتوى غلط ~300ms ثم الصفحة تتقلّص = قفزة تخطيط ومشاريع
       مخفية تتعرض. عشان كده مع كل نشر بنزامنه مع data.json.
       ============================================ */
    var JS_PATH = 'data.js';
    var JS_API = 'https://api.github.com/repos/' + REPO + '/contents/' + JS_PATH;

    function dataJsContent(payload) {
        return '/* ============================================\n' +
            '   Portfolio data - edit this file only\n' +
            '   Name | Projects | Services | Numbers\n' +
            '   Values may be a plain string, or { "en": "...", "ar": "..." }\n' +
            '   (يُحدَّث تلقائيًا مع كل نشر — نفس محتوى data.json)\n' +
            '   ============================================ */\n' +
            'const SITE_DATA = ' + JSON.stringify(payload, null, 2) + ';\n\n' +
            'if (typeof module !== \'undefined\' && module.exports) module.exports = SITE_DATA;\n';
    }

    function fetchDataJs() {
        return api(JS_API + '?ref=' + BRANCH, 'GET').then(function (r) {
            if (r.status === 404) return { text: null, sha: null };
            if (!r.ok) throw new Error('data.js HTTP ' + r.status);
            return r.json().then(function (j) {
                var bin = String(j.content || '').replace(/\s/g, '');
                var text = null;
                try {
                    var bytes = Uint8Array.from(atob(bin), function (c) { return c.charCodeAt(0); });
                    text = new TextDecoder('utf-8').decode(bytes);
                } catch (e) {}
                return { text: text, sha: j.sha || null };
            });
        });
    }

    function putDataJs(content, sha, retried) {
        var body = {
            message: 'publish: مزامنة data.js مع المحتوى المنشور ' + new Date().toISOString(),
            content: content,
            branch: BRANCH
        };
        if (sha) body.sha = sha;
        return api(JS_API, 'PUT', body).then(function (r) {
            if (r.status === 409 && !retried) {
                return fetchDataJs().then(function (f) { return putDataJs(content, f.sha, true); });
            }
            if (!r.ok) {
                return r.json().catch(function () { return {}; }).then(function (j) {
                    throw new Error((j && j.message) || ('data.js HTTP ' + r.status));
                });
            }
            return true;
        });
    }

    /* أفضل جهد: لو الكتابة فشلت ما نوقفش النشر — ده مجرد تزامن لنسخة الرسم الأولي.
       بنتخطّى updatedAt عشان نمنع كوميت فاضي لو المحتوى نفسه ما اتغيّرش. */
    function syncDataJs(payload) {
        var next = dataJsContent(payload);
        var strip = function (s) {
            return String(s).replace(/\r\n/g, '\n').replace(/"updatedAt":\s*"[^"]*"/g, '"updatedAt": ""');
        };
        return fetchDataJs().then(function (cur) {
            if (cur.text !== null && strip(cur.text) === strip(next)) return true;
            return putDataJs(next, cur.sha, false);
        }).catch(function () { return false; });
    }

    /* محاولة مع إعادة محاولة تلقائية (أخطاء الشبكة / 5xx بتتكرر) */
    function attempt(content, tries) {
        tries = tries || 0;
        return getSha().then(function (sha) {
            return put(content, sha, false);
        }).catch(function (err) {
            var msg = (err && err.message) || '';
            var retryable = /network|failed to fetch|HTTP 5|timeout/i.test(msg);
            if (tries < 2 && retryable) {
                setBadge('إعادة محاولة النشر…', 'badge-work');
                return new Promise(function (r) { setTimeout(r, 2500 * (tries + 1)); }).then(function () {
                    return attempt(content, tries + 1);
                });
            }
            throw err;
        });
    }

    /* ============================================
       التأكد إن التحديث وصل للجمهور فعلًا
       ------------------------------------------------------------
       بعد ما data.json يتكتب على GitHub، Vercel لازم يعيد البناء
       (دقيقة تقريبًا). بنجيب نسخة من الموقع الحي بـcache-buster
       ونقارن updatedAt لحد ما يطابق اللي اتنشر — عشان الشارة
       تقول الحقيقة بدل ما نفترض إن النشر نجح والجمهور لسه شايف
       النسخة القديمة.
       ============================================ */
    var VERIFY_TRIES = 24;   // 24 محاولة × 5 ثواني = دقيقتين
    var verifyTimer = null;

    function liveDataUrl() {
        var CFG = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG) || {};
        var base = String(CFG.siteUrl || window.location.origin || '').replace(/\/+$/, '');
        if (!base) return '';
        return base + '/data.json?_=' + Date.now();
    }

    function verifyLive(want, tries) {
        tries = tries || 0;
        clearTimeout(verifyTimer);
        var url = liveDataUrl();
        if (!url || !want) return;
        setStatus('checking');
        fetch(url, { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) {
                if (j && j.updatedAt && String(j.updatedAt) === String(want)) {
                    setStatus('liveOk');
                    return;
                }
                if (tries < VERIFY_TRIES) {
                    verifyTimer = setTimeout(function () { verifyLive(want, tries + 1); }, 5000);
                } else {
                    setStatus('livePending');
                }
            })
            .catch(function () {
                if (tries < VERIFY_TRIES) {
                    verifyTimer = setTimeout(function () { verifyLive(want, tries + 1); }, 5000);
                } else {
                    setStatus('livePending');
                }
            });
    }

    /* ============================================
       سحب النسخة المنشورة وفرضها على المتصفح
       ------------------------------------------------------------
       بيحل حالة "النسخة المحلية القديمة بتكتب فوق المنشور":
       لو المتصفح فيه نسخة قديمة + علامة تعديل معلّقة، reconcile()
       بيحترم المحلي، وأول حفظ بينشر القديم ويمسح الجديد.
       الزر ده بيعكس الاتجاه: بيجيب أحدث data.json من الموقع الحي،
       بيمسح أي تعديل محلي معلّق، وبيقرا النسخة المنشورة.
       ============================================ */
    function pullFromRemote() {
        var CFG = (typeof SITE_CONFIG !== 'undefined' && SITE_CONFIG) || {};
        var base = String(CFG.siteUrl || window.location.origin || '').replace(/\/+$/, '');
        if (!base) { setStatus('error', 'مفيش رابط موقع محدد في config.js'); return Promise.resolve(false); }
        setBadge('جاري جلب النسخة المنشورة…', 'badge-work');
        return fetch(base + '/data.json?_=' + Date.now(), { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) {
                if (!d || !d.profile) throw new Error('رد غير متوقع من الموقع');
                DataManager.setRemote(d);
                DataManager.adoptRemote();
                applyRemoteData();
                setStatus('pulled');
                return true;
            })
            .catch(function (e) {
                setStatus('error', 'تعذّر جلب النسخة المنشورة: ' + ((e && e.message) || 'خطأ'));
                return false;
            });
    }

    function publish() {
        var token = getToken();
        if (!token) { setStatus('noToken'); return Promise.resolve(false); }
        if (publishing) { queued = true; return Promise.resolve(false); }
        publishing = true;
        lastPublishAt = Date.now();
        setStatus('publishing');
        return new Promise(function (resolve) {
            ensureRemote(function () {
                buildPayload(function (payload) {
                    var json = JSON.stringify(payload, null, 2);
                    var content = b64encode(json);
                    attempt(content, 0).then(function () {
                        publishing = false;
                        DataManager.setRemote(payload);
                        DataManager.markPublished();
                        setStatus('ok');
                        resolve(true);
                        /* تأكد إن الزوار فعلاً بياجروا أحدث نسخة من الموقع الحي */
                        verifyLive(payload.updatedAt, 0);
                        /* وسوم الـSEO الستاتيك — بعد ما الداتا تتنشر عشان الـcrawlers */
                        syncStaticSeo(payload);
                        /* data.js (نسخة الرسم الأولي) — عشان أول رسم ما يعرضش محتوى قديم */
                        syncDataJs(payload);
                        if (queued) { queued = false; setTimeout(publish, 800); }
                    }).catch(function (err) {
                        publishing = false;
                        setStatus('error', err && err.message);
                        resolve(false);
                        if (queued) { queued = false; }
                    });
                });
            });
        });
    }

    function schedule() {
        clearTimeout(timer);
        if (!isAuto() || !getToken()) return;
        var wait = 1500;
        // مانعة تكرار: كحد أدنى 20 ثانية بين عملية نشر
        if (lastPublishAt) {
            var since = Date.now() - lastPublishAt;
            if (since < MIN_PUBLISH_GAP) wait = Math.max(wait, MIN_PUBLISH_GAP - since);
        }
        timer = setTimeout(publish, wait);
    }

    /* آخر تعديل اتحفظ — بيقارن بالداتا المنشورة ويقرر يتنشر لو فيه فرق */
    function hasPendingChanges() {
        try {
            var local = DataManager.load();
            var rem = DataManager.getRemote();
            if (!rem) return true;
            /* لازم نقارن نفس الحقول اللي buildPayload بينشرها — غير كده تعديل
               الثيم/اللايوت/ملاحظة التواصل كان بيتحفظ محليًا من غير ما يتنشر
               للجمهور، والشارة كانت بتقول "لا حاجة للنشر" غلط */
            var a = JSON.stringify({
                p: local.profile, s: local.site, pr: local.projects, sv: local.services,
                sk: local.skills, st: local.stats, se: local.seo, f: local.features,
                sec: local.sections, so: local.sectionOrder || [], cn: local.contactNote || '',
                th: DataManager.getTheme() || '', ly: DataManager.getLayout()
            });
            var b = JSON.stringify({
                p: rem.profile, s: rem.site, pr: rem.projects, sv: rem.services,
                sk: rem.skills, st: rem.stats, se: rem.seo, f: rem.features,
                sec: rem.sections, so: rem.sectionOrder || [], cn: rem.contactNote || '',
                th: rem.theme || '', ly: rem.layout || null
            });
            return a !== b;
        } catch (e) { return true; }
    }

    /* أي تعديل = حفظ واحد بنفسي + نشر تلقائي بعده */
    function saveAndPublish(data) {
        DataManager.save(data);
        try {
            /* من غير توكن/نشر تلقائي التعديل بيفضل محلي — قولها بصراحة
               بدل شارة "لا حاجة للنشر" اللي كانت بتضيّع التعديلات */
            if (!getToken()) { setStatus('noToken'); return; }
            if (!isAuto()) { setStatus('autoOff'); return; }
            if (hasPendingChanges()) {
                setBadge('التعديلات جاهزة للنشر…', 'badge-work');
                schedule();
            } else if (!publishing) {
                setBadge('محفوظ — لا حاجة للنشر', 'badge-ok');
            }
        } catch (e) {}
    }

    /* لو فاضل تعديلات ما اتنشرتش (النشر فشل وقتها / مكنش فيه توكن /
       الثيم أو اللايوت اتغيّروا لوحدهم) — نجرّب تاني أول ما اللوحة تتفتح */
    function retryPending() {
        try {
            if (!getToken() || !isAuto() || publishing) return;
            var dirty = false;
            try { dirty = !!localStorage.getItem('amahdy_edited_at'); } catch (e) {}
            var rem = DataManager.getRemote();
            if (!dirty && !(rem && hasPendingChanges())) return;
            setBadge('في تعديلات لم تُنشر بعد — جاري النشر…', 'badge-work');
            schedule();
        } catch (e) {}
    }

    function markPhoto() { /* الصورة جت مع أي نشر تلقائي */ }

    /* لو الصورة موجودة في IndexedDB بس مش في localStorage — انشرها للجمهور أول ما اللوحة تتفتح */
    function maybeAutoPublishPhoto() {
        if (!getToken() || !isAuto()) return;
        var rem = DataManager.getRemote();
        if (rem && rem.photoUrl) return;
        try {
            if (localStorage.getItem('amahdy_logo')) { schedule(); return; }
        } catch (e) {}
        FileStore.get('profile_logo').then(function (blob) { if (blob) schedule(); }).catch(function () {});
    }

    return {
        getToken: getToken, setToken: setToken, isAuto: isAuto, setAuto: setAuto,
        publish: publish, schedule: schedule, setStatus: setStatus, refreshStatus: refreshStatus,
        markPhoto: markPhoto, maybeAutoPublishPhoto: maybeAutoPublishPhoto,
        saveAndPublish: saveAndPublish, hasPendingChanges: hasPendingChanges, setBadge: setBadge,
        retryPending: retryPending, verifyLive: verifyLive, pullFromRemote: pullFromRemote
    };
})();


(function () {
    /* لا توجد بيانات دخول في الكود. الدخول للوحة شكلي فقط؛ الحماية الحقيقية هي توكن GitHub (محفوظ في الجلسة فقط) */
    /* ا ل دخول مطلوب في كل مرة — مفيش حفظ ولا كوكيز، مجرد ذكرى مؤقتة في الصفحة نفسها */
    var sessionAuthed = false;
    function setAuthed(on) { sessionAuthed = !!on; }
    function isAuthed() { return sessionAuthed; }

    /* ننضّف أي أثر قديم للحفظ */
    function clearLegacyAuth() {
        try { localStorage.removeItem('amahdy_admin_ok'); } catch (e) {}
        try { sessionStorage.removeItem('amahdy_admin_ok'); } catch (e) {}
        try { document.cookie = 'amahdy_admin_ok=; path=/; max-age=0; SameSite=Lax'; } catch (e) {}
    }

    onReady(function () {
        clearLegacyAuth();
        var overlay = document.getElementById('adminOverlay');
        var closeBtn = document.getElementById('adminClose');
        var loginSection = document.getElementById('adminLoginSection');
        var dashboard = document.getElementById('adminDashboard');
        var form = document.getElementById('adminForm');
        var errorEl = document.getElementById('adminError');
        var logoutBtn = document.getElementById('adminLogout');
        if (!overlay || !form) return;

        function showLogin() {
            loginSection.classList.remove('hidden');
            dashboard.classList.add('hidden');
        }

        var lockY = 0;
        function lockScroll() {
            lockY = window.scrollY || 0;
            document.body.style.overflow = 'hidden';
            document.body.style.position = 'fixed';
            document.body.style.top = '-' + lockY + 'px';
            document.body.style.width = '100%';
        }
        function unlockScroll() {
            document.body.style.overflow = '';
            document.body.style.position = '';
            document.body.style.top = '';
            document.body.style.width = '';
            window.scrollTo(0, lockY);
        }

        function openPanel() {
            overlay.classList.remove('hidden');
            lockScroll();
            if (isAuthed()) showDashboard();
            else showLogin();
        }

        window.__openAdmin = openPanel;

        /* السر الأول: اكتب "amahdy" في أي مكان بالصفحة (مش جوه خانة كتابة) */
        var typed = '';
        document.addEventListener('keydown', function (e) {
            var t = e.target;
            if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
            var k = (e.key || '').toLowerCase();
            if (k.length === 1) {
                typed = (typed + k).slice(-6);
                if (typed === 'amahdy') { typed = ''; openPanel(); }
            }
        });

        /* السر التاني: 3 لمسات سريعة على اللوجو (في الشريط أو في الهيرو).
           مفيش زر ظاهر، فبنعرض التلميح من أول لمسة عشان الواحد يعرف إن في لوحة تحكم. */
        var taps = [];
        var hintTimer = null;
        function showAdminHint() {
            var hint = document.getElementById('adminTapHint');
            if (!hint) return;
            hint.classList.add('show');
            clearTimeout(hintTimer);
            hintTimer = setTimeout(function () { hint.classList.remove('show'); }, 2600);
        }
        document.addEventListener('click', function (e) {
            var logo = e.target.closest('.nav-logo, .hero-logo');
            if (!logo) return;
            var now = Date.now();
            taps.push(now);
            while (taps.length && now - taps[0] > 3000) taps.shift();
            if (taps.length >= 3) {
                taps = [];
                openPanel();
                setTimeout(function () {
                    var u = document.getElementById('adminUser');
                    if (u && !u.value) u.focus();
                }, 120);
            } else if (taps.length === 1) {
                showAdminHint();
            }
        });

        function closePanel() {
            overlay.classList.add('hidden');
            unlockScroll();
            setAuthed(false); // تسجيل دخول من جديد في كل مرة
            clearLegacyAuth();
        }
        closeBtn.addEventListener('click', closePanel);
        overlay.addEventListener('click', function (e) { if (e.target === overlay) closePanel(); });

        /* دخول حقيقي: التوكن لازم يتحقق منه GitHub ويملك صلاحية النشر على الريبو */
        var loginFails = 0, lockedUntil = 0;
        var LOGIN_REPO = 'ahmedmehdy862-cyber/ahmedmehdy862-cyber.github.io';
        function verifyToken(token) {
            return fetch('https://api.github.com/repos/' + LOGIN_REPO, {
                headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json' }
            }).then(function (r) {
                if (r.status === 401) return { ok: false, msg: 'GitHub رفض التوكن (غير صحيح أو منتهي). تأكد إنك نسخته كاملًا.' };
                if (r.status === 403 || r.status === 404) return { ok: false, msg: 'التوكن مش واصل للريبو ahmedmehdy862-cyber.github.io. اختر الريبو ده في Repository access.' };
                if (!r.ok) return { ok: false, msg: 'تعذر التحقق الآن (رد GitHub ' + r.status + '). جرّب بعد قليل.' };
                return r.json().then(function (j) {
                    var noWrite = { ok: false, msg: 'التوكن يقرأ الريبو بس مش يكتب. اجعل Contents = Read and write.' };
                    if (!(j && j.permissions && j.permissions.push === true)) return noWrite;
                    /* GitHub بيرجع push=true حسب صلاحية صاحب الحساب مش التوكن. فنجرّب كتابة بـsha غلط:
                       التوكن اللي يكتب بيرد 409 (من غير أي تعديل)، واللي للقراءة بس بيرد 403/404. */
                    return fetch('https://api.github.com/repos/' + LOGIN_REPO + '/contents/data.json', {
                        method: 'PUT',
                        headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' },
                        body: JSON.stringify({ message: 'access check', content: 'e30=', sha: '0000000000000000000000000000000000000000', branch: 'main' })
                    }).then(function (w) {
                        if (w.status === 409 || w.status === 422) return { ok: true };
                        if (w.status === 403 || w.status === 404) return noWrite;
                        return { ok: false, msg: 'تعذر التأكد من صلاحية الكتابة (رد GitHub ' + w.status + ').' };
                    });
                });
            }).catch(function () { return { ok: false, msg: 'تعذر الاتصال بـ GitHub. تأكد من الإنترنت وجرّب تاني.' }; });
        }
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            errorEl.classList.remove('show');
            var input = document.getElementById('adminTokenLogin');
            var token = input ? (input.value || '').replace(/[^\x21-\x7E]/g, '') : '';
            if (Date.now() < lockedUntil) { errorEl.textContent = 'محاولات كثيرة. انتظر نصف دقيقة وجرّب تاني.'; errorEl.classList.add('show'); return; }
            if (!token) { errorEl.classList.add('show'); return; }
            verifyToken(token).then(function (res) {
                if (!res.ok) {
                    loginFails += 1;
                    if (loginFails >= 3) { lockedUntil = Date.now() + 30000; loginFails = 0; }
                    errorEl.textContent = res.msg;
                    errorEl.classList.add('show');
                    return;
                }
                loginFails = 0;
                Publisher.setToken(token);
                if (input) input.value = '';
                if (tokenInput) tokenInput.value = token;
                setAuthed(true);
                showDashboard();
            });
        });

        if (logoutBtn) logoutBtn.addEventListener('click', function () {
            setAuthed(false);
            clearLegacyAuth();
            showLogin();
        });

        /* --- Auto publish (GitHub) --- */
        var tokenInput = document.getElementById('ghTokenInput');
        var saveTokenBtn = document.getElementById('saveGhToken');
        var autoChk = document.getElementById('autoPublishChk');
        var publishNowBtn = document.getElementById('publishNowBtn');

        if (tokenInput) tokenInput.value = Publisher.getToken();

        function refreshTokenState() {
            var el = document.getElementById('tokenState');
            if (!el) return;
            var has = !!Publisher.getToken();
            el.textContent = has ? 'محفوظ ✓ — مخفي بشكل افتراضي' : 'لم يُحفظ بعد';
            el.classList.toggle('is-set', has);
        }
        refreshTokenState();

        /* إظهار/إخفاء التوكن (افتراضيًا مخفي) */
        var toggleTokenBtn = document.getElementById('toggleTokenShow');
        if (toggleTokenBtn) toggleTokenBtn.addEventListener('click', function () {
            var show = tokenInput.type === 'password';
            tokenInput.type = show ? 'text' : 'password';
            toggleTokenBtn.textContent = show ? 'إخفاء' : 'إظهار';
        });

        if (saveTokenBtn) saveTokenBtn.addEventListener('click', function () {
            var v = (tokenInput.value || '').trim();

            /* حذف غلط = أكتر حاجة بتوقف النشر — لازم تأكيد */
            if (!v && Publisher.getToken()) {
                if (!confirm('التوكن الحالي هيتمسح والنشر التلقائي هيتوقف. متأكد؟')) {
                    tokenInput.value = Publisher.getToken();
                    return;
                }
                Publisher.setToken('');
                TokenVault.clearLocal();
                refreshTokenState();
                Publisher.refreshStatus();
                TokenVault.setStatus('تم حذف التوكن من المتصفح ✓', 'status-warn');
                return;
            }
            if (!v) {
                TokenVault.setStatus('التوكن فاضي — الصق التوكن الأول.', 'status-warn');
                return;
            }

            Publisher.setToken(v);
            tokenInput.value = Publisher.getToken();
            refreshTokenState();
            Publisher.refreshStatus();
            showSaved(saveTokenBtn);

            TokenVault.setStatus('جارٍ حفظ النسخ الاحتياطية…');
            TokenVault.save(v).then(function (r) {
                if (r && r.msg) TokenVault.setStatus(r.msg, r.ok ? 'status-ok' : 'status-warn');
                else TokenVault.setStatus('تم الحفظ في المتصفح + النسخة الداخلية ✓', 'status-ok');
            });
        });

        var forgetBtn = document.getElementById('forgetToken');
        if (forgetBtn) forgetBtn.addEventListener('click', function () {
            Publisher.setToken('');
            TokenVault.clearLocal();
            tokenInput.value = '';
            refreshTokenState();
            Publisher.refreshStatus();
            TokenVault.setStatus('تم مسح التوكن من المتصفح ✓', 'status-ok');
        });

        var pullRemoteBtn = document.getElementById('pullRemote');
        if (pullRemoteBtn) pullRemoteBtn.addEventListener('click', function () {
            pullRemoteBtn.disabled = true;
            Publisher.pullFromRemote().then(function (ok) {
                pullRemoteBtn.disabled = false;
                if (ok) {
                    try {
                        var inp = document.getElementById('ghTokenInput');
                        if (inp) inp.value = Publisher.getToken();
                        var el = document.getElementById('tokenState');
                        if (el) { el.textContent = Publisher.getToken() ? 'محفوظ ✓ — مخفي بشكل افتراضي' : 'لم يُحفظ بعد'; el.classList.toggle('is-set', !!Publisher.getToken()); }
                    } catch (e) {}
                    /* أعد تحميل نماذج اللوحة بالنسخة الجديدة */
                    try {
                        loadProfileForm(); loadStatsForm(); loadSkillsForm(); loadProjectsForm();
                        loadServicesForm(); loadLayoutForm(); loadFeaturesForm(); loadSeoForm();
                        loadContentForm(); loadAboutForm(); loadSectionsForm(); renderAdminStats();
                    } catch (e) {}
                }
            });
        });
        if (autoChk) autoChk.checked = Publisher.isAuto();
        if (autoChk) autoChk.addEventListener('change', function () {
            Publisher.setAuto(autoChk.checked);
            Publisher.refreshStatus();
        });
        if (publishNowBtn) publishNowBtn.addEventListener('click', function () {
            Publisher.publish();
        });

        function showDashboard() {
            loginSection.classList.add('hidden');
            dashboard.classList.remove('hidden');
            initTabs();
            initAdminLang();
            loadProfileForm();
            loadStatsForm();
            loadSkillsForm();
            loadProjectsForm();
            loadServicesForm();
            loadPhoto();
            loadLayoutForm();
            loadFeaturesForm();
            loadSeoForm();
            loadContentForm();
            loadAboutForm();
            loadSectionsForm();
            loadCommentsAdmin();
            renderAdminStats();
            if (typeof Publisher !== 'undefined') {
                Publisher.refreshStatus();
                Publisher.maybeAutoPublishPhoto();
                Publisher.retryPending();
            }
        }

        /* --- Sections (أقسام ديناميكية) --- */
        function newSectionId() { return 'sec-' + Date.now().toString(36); }

        function loadSectionsForm() {
            var d = DataManager.load();
            var list = document.getElementById('sectionsList');
            if (!list) return;
            list.innerHTML = '';
            (d.sections || []).forEach(function (sec, i) {
                if (!sec) return;
                var itemsHtml = (sec.items || []).map(function (it, ii) {
                    return '<div class="admin-dynamic-item admin-sec-item">' +
                        '<input class="admin-input admin-input-sm" data-sec="' + i + '" data-item="' + ii + '" data-field="t" value="' + esc(it.t) + '" placeholder="اسم الجزء">' +
                        '<input class="admin-input admin-input-sm" data-sec="' + i + '" data-item="' + ii + '" data-field="d" value="' + esc(it.d || '') + '" placeholder="وصف الجزء">' +
                        '<span class="admin-row-actions"><button class="admin-mini-btn admin-dup-item" data-sec="' + i + '" data-item="' + ii + '" title="تكرار الجزء">⧉</button>' +
                        '<button class="admin-remove-btn admin-remove-item" data-sec="' + i + '" data-item="' + ii + '" title="حذف الجزء">✕</button></span>' +
                    '</div>';
                }).join('');
                var kindGrid = sec.kind !== 'text' ? ' selected' : '';
                var kindText = sec.kind === 'text' ? ' selected' : '';
                list.innerHTML += '<div class="admin-section-card" data-sec="' + i + '" data-secid="' + esc(sec.id || '') + '">' +
                    '<div class="admin-section-title-row"><strong>قسم رقم ' + (i + 1) + '</strong>' +
                    '<span class="admin-row-actions"><button class="admin-mini-btn admin-dup-section" data-sec="' + i + '" title="تكرار القسم">⧉ تكرار</button>' +
                    '<button class="admin-mini-btn admin-move-section" data-sec="' + i + '" data-dir="-1" title="تحريك لأعلى">↑</button>' +
                    '<button class="admin-mini-btn admin-move-section" data-sec="' + i + '" data-dir="1" title="تحريك لأسفل">↓</button>' +
                    '<button class="admin-remove-btn admin-remove-section" data-sec="' + i + '">✕ حذف القسم</button></span></div>' +
                    '<input class="admin-input" data-sec="' + i + '" data-field="title" value="' + esc(sec.title) + '" placeholder="اسم القسم">' +
                    '<input class="admin-input" data-sec="' + i + '" data-field="desc" value="' + esc(sec.desc || '') + '" placeholder="وصف القسم">' +
                    '<select class="admin-input" data-sec="' + i + '" data-field="kind">' +
                    '<option value="grid"' + kindGrid + '>كروت (شبكة)</option>' +
                    '<option value="text"' + kindText + '>نصوص متتالية</option>' +
                    '</select>' +
                    '<div class="admin-sec-items">' + itemsHtml + '</div>' +
                    '<button class="admin-add-btn admin-add-item" data-sec="' + i + '" style="align-self:flex-start;">+ إضافة جزء</button>' +
                '</div>';
            });
        }

        document.getElementById('addSection').addEventListener('click', function () {
            var d = DataManager.load();
            d.sections = d.sections || [];
            d.sections.push({ id: newSectionId(), title: 'قسم جديد', desc: 'اكتب وصف مختصر لهذا القسم', kind: 'grid', items: [{ t: 'اسم الجزء', d: 'وصف الجزء' }] });
            DataManager.save(d);
            loadSectionsForm();
        });

        /* تفويض الأحداث داخل قائمة الأقسام */
        var sectionsListEl = document.getElementById('sectionsList');
        if (sectionsListEl) {
            sectionsListEl.addEventListener('click', function (e) {
                var d, idx, iid;

                var addItem = e.target.closest('.admin-add-item');
                if (addItem) {
                    idx = parseInt(addItem.getAttribute('data-sec'), 10);
                    d = DataManager.load();
                    d.sections = d.sections || [];
                    if (!d.sections[idx]) return;
                    d.sections[idx].items = d.sections[idx].items || [];
                    d.sections[idx].items.push({ t: '', d: '' });
                    DataManager.save(d);
                    loadSectionsForm();
                    return;
                }

                /* تكرار قسم كامل (مع كل أجزائه) */
                var dupSection = e.target.closest('.admin-dup-section');
                if (dupSection) {
                    idx = parseInt(dupSection.getAttribute('data-sec'), 10);
                    d = DataManager.load();
                    d.sections = d.sections || [];
                    if (!d.sections[idx]) return;
                    var src = JSON.parse(JSON.stringify(d.sections[idx]));
                    src.id = newSectionId();
                    src.title = (src.title || 'قسم') + ' (نسخة)';
                    d.sections.splice(idx + 1, 0, src);
                    DataManager.save(d);
                    loadSectionsForm();
                    renderAdminStats();
                    return;
                }

                /* تكرار جزء جوا قسم */
                var dupItem = e.target.closest('.admin-dup-item');
                if (dupItem) {
                    idx = parseInt(dupItem.getAttribute('data-sec'), 10);
                    iid = parseInt(dupItem.getAttribute('data-item'), 10);
                    d = DataManager.load();
                    d.sections = d.sections || [];
                    if (!d.sections[idx] || !d.sections[idx].items[iid]) return;
                    var it = JSON.parse(JSON.stringify(d.sections[idx].items[iid]));
                    d.sections[idx].items.splice(iid + 1, 0, it);
                    DataManager.save(d);
                    loadSectionsForm();
                    return;
                }

                /* تحريك قسم فوق/تحت */
                var moveSection = e.target.closest('.admin-move-section');
                if (moveSection) {
                    idx = parseInt(moveSection.getAttribute('data-sec'), 10);
                    var dir = parseInt(moveSection.getAttribute('data-dir'), 10);
                    d = DataManager.load();
                    d.sections = d.sections || [];
                    var to = idx + dir;
                    if (to < 0 || to >= d.sections.length) return;
                    var moved = d.sections.splice(idx, 1)[0];
                    d.sections.splice(to, 0, moved);
                    /* زامن الترتيب العام: خانات الأقسام المخصّصة في sectionOrder
                       بتاخد الترتيب الجديد، وما دامش بيتأثر بترتيب المدمجة */
                    var order = SiteControls.sectionOrder(d);
                    var customIds = d.sections.map(function (s) { return s && s.id; }).filter(Boolean);
                    var slots = [];
                    order.forEach(function (id, oi) { if (customIds.indexOf(id) >= 0) slots.push(oi); });
                    customIds.forEach(function (id, k) { if (slots[k] !== undefined) order[slots[k]] = id; });
                    d.sectionOrder = order;
                    DataManager.save(d);
                    loadSectionsForm();
                    SiteControls.applySectionOrder(d);
                    return;
                }

                var rmItem = e.target.closest('.admin-remove-item');
                if (rmItem) {
                    idx = parseInt(rmItem.getAttribute('data-sec'), 10);
                    iid = parseInt(rmItem.getAttribute('data-item'), 10);
                    d = DataManager.load();
                    d.sections = d.sections || [];
                    if (d.sections[idx] && d.sections[idx].items) d.sections[idx].items.splice(iid, 1);
                    DataManager.save(d);
                    loadSectionsForm();
                    return;
                }

                var rmSection = e.target.closest('.admin-remove-section');
                if (rmSection) {
                    idx = parseInt(rmSection.getAttribute('data-sec'), 10);
                    d = DataManager.load();
                    d.sections = d.sections || [];
                    d.sections.splice(idx, 1);
                    DataManager.save(d);
                    loadSectionsForm();
                    return;
                }
            });
        }

        document.getElementById('saveSections').addEventListener('click', function () {
            var list = document.getElementById('sectionsList');
            var d = DataManager.load();
            d.sections = [];
            list.querySelectorAll('.admin-section-card').forEach(function (card) {
                var sid = card.getAttribute('data-secid') || newSectionId();
                var sec = { id: sid, title: '', desc: '', kind: 'grid', items: [] };
                var titleEl = card.querySelector('[data-field="title"]');
                var descEl = card.querySelector('[data-field="desc"]');
                var kindEl = card.querySelector('[data-field="kind"]');
                if (titleEl) sec.title = titleEl.value.trim();
                if (descEl) sec.desc = descEl.value.trim();
                if (kindEl) sec.kind = kindEl.value;
                card.querySelectorAll('.admin-sec-item').forEach(function (item) {
                    var tEl = item.querySelector('[data-field="t"]');
                    var dEl = item.querySelector('[data-field="d"]');
                    var t = tEl ? tEl.value.trim() : '';
                    if (t) sec.items.push({ t: t, d: dEl ? dEl.value.trim() : '' });
                });
                if (sec.title) d.sections.push(sec);
            });
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            showSaved(this);
        });

        /* --- Tabs --- */
        /* ===== لغة التحرير =====
           المبدّل في رأس اللوحة = لغة الموقع نفسها؛ أي حقل نصي بيتحفظ بلغة التحرير
           الحالية والغة التانية بتفضل زي ما هي (مفيش أي نص بيضيع). */
        function syncAdminLang() {
            var box = document.getElementById('adminLangSwitch');
            if (box) {
                box.querySelectorAll('.lang-btn').forEach(function (b) {
                    b.classList.toggle('active', b.getAttribute('data-lang') === Lang.get());
                });
            }
            var sub = document.getElementById('adminSidebarSub');
            if (sub) sub.textContent = 'الحقول دي بلغة ' + (Lang.get() === 'ar' ? 'عربي' : 'English') + ' — اختار القسم اللي تعدّله';
        }

        function initAdminLang() {
            var box = document.getElementById('adminLangSwitch');
            if (box && !box.__bound) {
                box.__bound = '1';
                box.addEventListener('click', function (e) {
                    var b = e.target.closest('.lang-btn');
                    if (b) Lang.setLang(b.getAttribute('data-lang'));
                });
            }
            if (!window.__adminLangBound) {
                window.__adminLangBound = '1';
                document.addEventListener('langchange', function () {
                    syncAdminLang();
                    if (!document.getElementById('adminDashboard') || document.getElementById('adminDashboard').classList.contains('hidden')) return;
                    var active = document.querySelector('.admin-tab.active');
                    if (!active) return;
                    var key = active.getAttribute('data-tab');
                    if (typeof TAB_RELOAD[key] === 'function') { try { TAB_RELOAD[key](); } catch (e) {} }
                });
            }
            syncAdminLang();
        }

        function initTabs() {
            document.querySelectorAll('.admin-tab').forEach(function (tab) {
                if (tab.dataset.tabBound) return;
                tab.dataset.tabBound = '1';
                tab.addEventListener('click', function () {
                    document.querySelectorAll('.admin-tab').forEach(function (t) { t.classList.remove('active'); });
                    document.querySelectorAll('.admin-tab-panel').forEach(function (p) { p.classList.remove('active'); });
                    tab.classList.add('active');
                    var key = tab.getAttribute('data-tab');
                    var panel = document.querySelector('[data-panel="' + key + '"]');
                    if (panel) panel.classList.add('active');
                    if (typeof TAB_RELOAD[key] === 'function') { try { TAB_RELOAD[key](); } catch (e) {} }
                    var main = document.querySelector('.admin-main');
                    if (main) main.scrollTop = 0;
                });
            });
        }

        /* إعادة رسم الليستة قبل ما التاب ينعرض (عشان_changes الجديدة تبان فورًا) */
        var TAB_RELOAD = {
            profile: loadProfileForm, stats: loadStatsForm, skills: loadSkillsForm,
            projects: loadProjectsForm, services: loadServicesForm, sections: loadSectionsForm,
            appearance: loadLayoutForm, content: function () { loadContentForm(); loadAboutForm(); }, features: loadFeaturesForm,
            seo: loadSeoForm, comments: loadCommentsAdmin
        };

        /* --- Profile --- */
        function loadProfileForm() {
            var d = DataManager.load();
            if (!d) return;
            setVal('editName', t(d.profile.name));
            setVal('editRole', t(d.profile.role));
            setVal('editTagline', t(d.profile.tagline));
            setVal('editBio', t(d.profile.bio));
            setVal('editLocation', t(d.profile.location));
            setVal('editEmail', d.profile.email);
            setVal('editGithub', d.profile.socials.github);
            setVal('editBehance', d.profile.socials.behance);
            setVal('editInstagram', d.profile.socials.instagram);
            setVal('editLinkedin', d.profile.socials.linkedin);
            setVal('editFacebook', d.profile.socials.facebook);
            setVal('editWhatsapp', d.profile.socials.whatsapp);
            loadSocialList();
        }

        /* روابط التواصل الإضافية — اسم + رابط، وبتظهر في الموقع لو فيها رابط */
        var EXTRA_SOCIALS = ['tiktok', 'telegram', 'youtube', 'twitter', 'dribbble', 'pinterest', 'threads', 'snapchat'];

        function loadSocialList() {
            var box = document.getElementById('adminSocialList');
            if (!box) return;
            var prof = (DataManager.load() || {}).profile || {};
            var s = prof.socials || {};
            var labels = prof.socialLabels || {};
            box.innerHTML = EXTRA_SOCIALS.map(function (key) {
                var name = labels[key] || SOCIAL_NAMES[key] || '';
                return '<div class="admin-social-row"><input class="admin-input admin-input-sm" data-social-name="' + key + '" placeholder="الاسم الظاهر" value="' + esc(name) + '" style="max-width:130px"><input type="url" class="admin-input admin-input-sm" data-social="' + key + '" dir="ltr" placeholder="https://..." value="' + esc(s[key] || '') + '"></div>';
            }).join('');
        }

        var SOCIAL_NAMES = {
            tiktok: 'تيك توك', telegram: 'تيليجرام', youtube: 'يوتيوب', twitter: 'X',
            dribbble: 'دريف ببل', pinterest: 'بنترست', threads: 'ثريدز', snapchat: 'سناب شات'
        };

        document.getElementById('saveProfile').addEventListener('click', function () {
            var d = DataManager.load();
            Lang.set(d.profile, 'name', getVal('editName'));
            d.profile.brand = t(d.profile.name);
            Lang.set(d.profile, 'role', getVal('editRole'));
            Lang.set(d.profile, 'tagline', getVal('editTagline'));
            Lang.set(d.profile, 'bio', getVal('editBio'));
            Lang.set(d.profile, 'location', getVal('editLocation'));
            d.profile.email = getVal('editEmail');
            d.profile.socials.github = getVal('editGithub');
            d.profile.socials.behance = getVal('editBehance');
            d.profile.socials.instagram = getVal('editInstagram');
            d.profile.socials.linkedin = getVal('editLinkedin');
            d.profile.socials.facebook = getVal('editFacebook');
            d.profile.socials.whatsapp = getVal('editWhatsapp');
            // روابط إضافية: الاسم المخصص + الرابط (الفاضي بيتشال)
            document.querySelectorAll('[data-social]').forEach(function (urlEl) {
                var key = urlEl.getAttribute('data-social');
                var url = urlEl.value.trim();
                var nameEl = document.querySelector('[data-social-name="' + key + '"]');
                var custom = nameEl ? nameEl.value.trim() : '';
                if (url) {
                    d.profile.socials[key] = url;
                    if (custom) { d.profile.socialLabels = d.profile.socialLabels || {}; d.profile.socialLabels[key] = custom; }
                    SiteControls.setSocialLabel(key, custom);
                } else {
                    delete d.profile.socials[key];
                    if (d.profile.socialLabels) delete d.profile.socialLabels[key];
                }
            });
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            CounterAnimation.init();
            showSaved(this);
        });

        /* ===== أدوات تكرار/إعادة تسمية لكل القوائم =====
           dupKey: الحقل اللي بيتكرر • nameKey: الحقل اللي بيتغيّر */
        function uniqueName(base, taken) {
            var name = String(base || 'بدون اسم');
            if (taken.indexOf(name) === -1) return name;
            var n = 2;
            while (taken.indexOf(name + ' ' + n) !== -1) n++;
            return name + ' ' + n;
        }

        /* نص واحد للمقارنة سواء الحقل نص أو ثنائي اللغة {en,ar} */
        function biText(v) {
            if (v == null) return '';
            if (typeof v === 'object' && !Array.isArray(v)) return String(v.en || v.ar || '');
            return String(v);
        }
        function dupItem(listName, i, dupKey, nameKey) {
            var d = DataManager.load();
            var arr = d[listName] || [];
            if (!arr[i]) return;
            var copy = JSON.parse(JSON.stringify(arr[i]));
            var src = arr[i][nameKey];
            var taken = arr.map(function (x) { return biText(x[nameKey]); });
            if (src && typeof src === 'object' && !Array.isArray(src)) {
                /* حقل ثنائي اللغة: نضيف الرقم للاتنين مع بعض بدل ما يطلع [object Object] */
                var b = asBi(src);
                var en = String(b.en || '').replace(/\s+\d+$/, '');
                var ar = String(b.ar || '').replace(/\s+\d+$/, '');
                var n = 2;
                while (taken.indexOf((en || 'بدون اسم') + ' ' + n) !== -1 ||
                       taken.indexOf((ar || 'بدون اسم') + ' ' + n) !== -1) n++;
                copy[nameKey] = { en: (en || 'بدون اسم') + ' ' + n, ar: (ar || 'بدون اسم') + ' ' + n };
            } else {
                copy[nameKey] = uniqueName(String(src || 'بدون اسم').replace(/\s+\d+$/, ''), taken);
            }
            arr.splice(i + 1, 0, copy);
            DataManager.save(d);
        }

        /* ضمان اسم فريد: لو الاسم موجود بنضيف رقم (٢، ٣…) */
        function ensureUniqueName(takenNames, next) {
            var taken = takenNames.slice();
            return uniqueName(next, taken);
        }

        /* ملاحظة: الربط بيتم مرة واحدة بس على الحاوية (تفويض الأحداث) —
           عشان إعادة رسم الليستة ما duplicatش المستمعات */
        function bindOnce(container, key, handler) {
            if (!container || container.dataset[key]) return;
            container.dataset[key] = '1';
            container.addEventListener('click', handler);
        }

        /* ✎ =ظهور/تعديل الاسم، ⧉ = تكرار فوري */
        function rowIndexOf(btn) {
            var card = btn.closest('[data-idx]');
            return card ? parseInt(card.getAttribute('data-idx'), 10) : -1;
        }

        function focusNameField(btn, nameKey) {
            var card = btn.closest('[data-idx]');
            /* الزر نفسه عليه data-idx، فالمطلوب الحاوية اللي فيها الحقول */
            while (card && !card.querySelector('[data-field="' + nameKey + '"]')) {
                card = card.parentElement ? card.parentElement.closest('[data-idx]') : null;
            }
            if (!card) return;
            var field = card.querySelector('[data-field="' + nameKey + '"]');
            if (field) { field.focus(); field.select(); field.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        }

        function collectStats() {
            var old = (DataManager.load().stats) || [];
            var out = [];
            document.querySelectorAll('#statsList .admin-dynamic-item').forEach(function (item, i) {
                var vEl = item.querySelector('[data-field="value"]');
                var lEl = item.querySelector('[data-field="label"]');
                var prev = old[i] || {};
                out.push({
                    value: biVal(prev.value, vEl ? vEl.value : ''),
                    label: biVal(prev.label, lEl ? lEl.value : '')
                });
            });
            return out;
        }

        function collectSkills() {
            var old = (DataManager.load().skills) || [];
            var vals = [];
            document.querySelectorAll('#skillsList .admin-dynamic-item input').forEach(function (inp) {
                if (inp.value.trim()) vals.push(inp.value.trim());
            });
            return biList(old, vals);
        }

        /* قراءة DOM → بيانات محفوظة قبل أي عملية صف (تكرار/حذف/تحريك)
           عشان التعديلات اللي لسه ما اتحفظتش ضايشش */
        var LIST_FLUSH = {
            stats: collectStats,
            skills: collectSkills,
            projects: collectProjects,
            services: collectServices
        };
        function flushList(listName) {
            var fn = LIST_FLUSH[listName];
            if (!fn) return;
            try {
                var d = DataManager.load();
                var next = fn();
                if (next) { d[listName] = next; DataManager.save(d); }
            } catch (e) {}
        }

        function bindRowTools(container, listName, dupKey, nameKey, reload, after) {
            if (!container) return;
            bindOnce(container, 'rowTools', function (e) {
                var mv = e.target.closest('[data-move]');
                if (mv) {
                    var mi = rowIndexOf(mv);
                    var to = mv.getAttribute('data-move') === 'up' ? mi - 1 : mi + 1;
                    if (mi > -1) {
                        flushList(listName);
                        var md = DataManager.load();
                        var marr = md[listName] || [];
                        if (to >= 0 && to < marr.length) {
                            var moved = marr.splice(mi, 1)[0];
                            marr.splice(to, 0, moved);
                            DataManager.save(md);
                            reload();
                            if (after) after();
                        }
                    }
                    return;
                }
                var ren = e.target.closest('[data-rename]');
                if (ren) { flushList(listName); focusNameField(ren, nameKey); return; }
                var dup = e.target.closest('[data-dup]');
                if (dup) {
                    var j = rowIndexOf(dup);
                    if (j > -1) {
                        flushList(listName);
                        dupItem(listName, j, dupKey, nameKey);
                        reload();
                        if (after) after();
                    }
                    return;
                }
                var del = e.target.closest('.admin-remove-btn');
                if (del && !del.hasAttribute('data-sec')) {
                    var k = rowIndexOf(del);
                    if (k > -1) {
                        flushList(listName);
                        var dd = DataManager.load();
                        dd[listName].splice(k, 1);
                        DataManager.save(dd);
                        reload();
                        if (after) after();
                    }
                }
            });
        }

        /* --- Stats --- */
        function loadStatsForm() {
            var d = DataManager.load();
            var list = document.getElementById('statsList');
            list.innerHTML = '';
            (d.stats || []).forEach(function (s, i) {
                list.innerHTML += '<div class="admin-dynamic-item" data-idx="' + i + '"><input class="admin-input admin-input-sm" value="' + esc(t(s.value)) + '" data-field="value" placeholder="الرقم"><input class="admin-input admin-input-sm" value="' + esc(t(s.label)) + '" data-field="label" placeholder="التسمية"><button class="admin-mini-btn" data-rename="stats" data-idx="' + i + '" title="تغيير الاسم">✎</button><button class="admin-mini-btn" data-dup="stats" data-idx="' + i + '" title="تكرار">⧉</button><button class="admin-remove-btn" data-idx="' + i + '">✕</button></div>';
            });
            bindRowTools(list, 'stats', 'value', 'label', loadStatsForm, renderAdminStats);
        }

        document.getElementById('addStat').addEventListener('click', function () {
            var d = DataManager.load();
            d.stats.push({ value: asBi(''), label: asBi('') });
            DataManager.save(d);
            loadStatsForm();
        });

        document.getElementById('saveStats').addEventListener('click', function () {
            var d = DataManager.load();
            d.stats = collectStats();
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            CounterAnimation.init();
            showSaved(this);
        });

        /* --- Skills --- */
        function loadSkillsForm() {
            var d = DataManager.load();
            var list = document.getElementById('skillsList');
            list.innerHTML = '';
            (d.skills || []).forEach(function (s, i) {
                list.innerHTML += '<div class="admin-dynamic-item" data-idx="' + i + '"><input class="admin-input admin-input-sm" value="' + esc(t(s)) + '" placeholder="اسم المهارة"><button class="admin-mini-btn" data-rename="skills" data-idx="' + i + '" title="تغيير الاسم">✎</button><button class="admin-mini-btn" data-dup="skills" data-idx="' + i + '" title="تكرار">⧉</button><button class="admin-remove-btn" data-idx="' + i + '">✕</button></div>';
            });
            bindStringListTools(list, 'skills', loadSkillsForm);
        }

        /* قوائم نصوص (المهارات) — تكرار + تحديد الحقل + حذف */
        function bindStringListTools(container, listName, reload) {
            if (!container) return;
            bindOnce(container, 'rowTools', function (e) {
                var ren = e.target.closest('[data-rename]');
                var dup = e.target.closest('[data-dup]');
                var del = e.target.closest('.admin-remove-btn');
                if (!ren && !dup && !del) return;
                var card = e.target.closest('[data-idx]');
                var i = card ? parseInt(card.getAttribute('data-idx'), 10) : -1;
                if (i < 0) return;
                if (ren) {
                    var input = card.querySelector('input');
                    if (input) { input.focus(); input.select(); input.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
                    return;
                }
                var d = DataManager.load();
                var arr = d[listName] || [];
                if (dup) {
                    var base = String(t(arr[i]) || '').replace(/\s+\d+$/, '');
                    var copy = asBi(arr[i]);
                    copy[Lang.get()] = ensureUniqueName(Lang.list(arr), base);
                    arr.splice(i + 1, 0, copy);
                } else {
                    arr.splice(i, 1);
                }
                DataManager.save(d);
                reload();
                renderAdminStats();
            });
        }

        document.getElementById('addSkill').addEventListener('click', function () {
            var d = DataManager.load();
            d.skills.push(asBi(''));
            DataManager.save(d);
            loadSkillsForm();
        });

        document.getElementById('saveSkills').addEventListener('click', function () {
            var d = DataManager.load();
            d.skills = collectSkills();
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            showSaved(this);
        });

        /* --- المشاريع --- */
        function collectProjects() {
            var old = (DataManager.load().projects) || [];
            var out = [];
            document.querySelectorAll('#projectsList .admin-project-item').forEach(function (item, i) {
                var q = function (f) { var el = item.querySelector('[data-field="' + f + '"]'); return el ? el.value : ''; };
                var chk = function (f) { var el = item.querySelector('[data-field="' + f + '"]'); return !!(el && el.checked); };
                var sel = function (f, def) { var el = item.querySelector('[data-field="' + f + '"]'); return el && el.value ? el.value : def; };
                var prev = old[i] || {};
                var base = {};
                Object.keys(prev).forEach(function (k) { base[k] = prev[k]; });
                var categoryLabel = biVal(prev.categoryLabel, q('categoryLabel'));
                base.title = biVal(prev.title, q('title'));
                base.category = q('category');
                base.categoryLabel = categoryLabel;
                base.description = biVal(prev.description, q('description'));
                base.image = q('image');
                base.tools = biVal(prev.tools, q('tools'));
                base.link = q('link');
                base.tags = (Array.isArray(prev.tags) && prev.tags.length) ? prev.tags : [t(categoryLabel)];
                base.year = q('year');
                base.featured = chk('featured');
                base.status = sel('status', 'published');
                out.push(base);
            });
            return out;
        }

        function loadProjectsForm() {
            var d = DataManager.load();
            var list = document.getElementById('projectsList');
            if (!list) return;
            list.innerHTML = '';
            (d.projects || []).forEach(function (p, i) {
                var hidden = p.status === 'hidden';
                list.innerHTML += '<div class="admin-dynamic-item admin-project-item" data-idx="' + i + '">' +
                    '<div class="admin-project-header"><strong>' + esc(t(p.title)) + '</strong>' +
                    '<span class="project-tag">' + esc(t(p.categoryLabel)) + '</span>' +
                    '<span class="admin-status-chip' + (hidden ? ' is-hidden' : '') + '">' + (hidden ? 'مخفي' : 'منشور') + '</span></div>' +
                    '<div class="admin-project-fields">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(t(p.title)) + '" data-field="title" placeholder="العنوان">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(p.category) + '" data-field="category" placeholder="التصنيف (identity/social/motion/print)">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(t(p.categoryLabel)) + '" data-field="categoryLabel" placeholder="اسم التصنيف">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(p.year) + '" data-field="year" placeholder="السنة">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(p.image) + '" data-field="image" dir="ltr" placeholder="رابط الصورة (اختياري)">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(t(p.tools)) + '" data-field="tools" placeholder="الأدوات (مفصولة بفاصلة: فوتوشوب، إيليستريتور)">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(p.link) + '" data-field="link" dir="ltr" placeholder="رابط المشروع (اختياري)">' +
                    '<textarea class="admin-input admin-input-sm" data-field="description" rows="2" placeholder="الوصف">' + esc(t(p.description)) + '</textarea>' +
                    '</div>' +
                    '<div class="admin-meta-row">' +
                    '<label class="admin-check-label"><input type="checkbox" data-field="featured"' + (p.featured ? ' checked' : '') + '> ★ مميّز (يظهر بعلامة)</label>' +
                    '<select class="admin-select" data-field="status"><option value="published"' + (hidden ? '' : ' selected') + '>منشور في الموقع</option><option value="hidden"' + (hidden ? ' selected' : '') + '>مخفي</option></select>' +
                    '</div>' +
                    '<div class="admin-item-footer">' +
                    '<button class="admin-mini-btn" data-move="up" data-idx="' + i + '" title="تحريك لأعلى">↑ أعلى</button>' +
                    '<button class="admin-mini-btn" data-move="down" data-idx="' + i + '" title="تحريك لأسفل">↓ أسفل</button>' +
                    '<button class="admin-mini-btn" data-rename="projects" data-idx="' + i + '" title="تغيير الاسم">✎ تغيير الاسم</button>' +
                    '<button class="admin-mini-btn" data-dup="projects" data-idx="' + i + '" title="تكرار">⧉ تكرار</button>' +
                    '<button class="admin-remove-btn" data-idx="' + i + '">✕ حذف المشروع</button>' +
                    '</div></div>';
            });
            bindRowTools(list, 'projects', 'title', 'title', loadProjectsForm, renderAdminStats);
        }

        document.getElementById('addProject').addEventListener('click', function () {
            var d = DataManager.load();
            var isAr = Lang.get() === 'ar';
            d.projects.push({
                title: { en: 'New project', ar: 'مشروع جديد' },
                category: 'social',
                categoryLabel: { ar: 'سوشيال ميديا', en: 'Social Media' },
                description: { en: 'Project description', ar: 'وصف المشروع' },
                image: '', tools: '', link: '', tags: [], year: '2026',
                featured: false, status: 'published'
            });
            DataManager.save(d);
            loadProjectsForm();
            renderAdminStats();
        });

        document.getElementById('saveProjects').addEventListener('click', function () {
            var d = DataManager.load();
            d.projects = collectProjects();
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            renderAdminStats();
            showSaved(this);
        });

        /* --- المزايا (تحكم أدق في أجزاء الموقع) --- */
        var SECTION_LABELS = {
            hero: 'الواجهة (الهيرو)',
            about: 'قسم المنهج (من أنا)',
            projects: 'قسم أعمالي (المشاريع)',
            services: 'قسم الخدمات',
            contact: 'قسم التواصل',
            comments: 'قسم تعليقات الزوار'
        };

        /* القائمة الموحّدة: إظهار/إخفاء + ترتيب كل الأقسام (مدمجة ومخصّصة) */
        function buildSectionOrderList(d, f) {
            var host = document.getElementById('sectionOrderList');
            if (!host) return;
            var order = SiteControls.sectionOrder(d);
            var byId = {};
            ((d && d.sections) || []).forEach(function (s) { if (s && s.id) byId[s.id] = s; });
            host.innerHTML = order.map(function (id, i) {
                var custom = byId[id];
                var label = custom ? (custom.title || 'قسم مخصّص') : (SECTION_LABELS[id] || id);
                var on = custom ? !custom.hidden : !!f[id];
                var visAttr = custom
                    ? 'class="sec-vis" data-sechidden="' + escAttr(id) + '"'
                    : 'data-feature="' + escAttr(id) + '"';
                return '<div class="sec-order-row" data-secid="' + escAttr(id) + '">' +
                    '<label class="admin-check-label sec-order-name"><input type="checkbox" ' + visAttr + (on ? ' checked' : '') + '> ' + escHtml(label) + '</label>' +
                    '<span class="admin-row-actions">' +
                    '<button type="button" class="admin-mini-btn sec-order-btn" data-dir="-1" title="تحريك لأعلى"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
                    '<button type="button" class="admin-mini-btn sec-order-btn" data-dir="1" title="تحريك لأسفل"' + (i === order.length - 1 ? ' disabled' : '') + '>↓</button>' +
                    '</span></div>';
            }).join('');
        }

        function orderFromList() {
            return Array.prototype.map.call(
                document.querySelectorAll('#sectionOrderList .sec-order-row'),
                function (row) { return row.getAttribute('data-secid'); }
            ).filter(Boolean);
        }

        function refreshOrderButtons() {
            var rows = document.querySelectorAll('#sectionOrderList .sec-order-row');
            Array.prototype.forEach.call(rows, function (row, i) {
                var up = row.querySelector('.sec-order-btn[data-dir="-1"]');
                var down = row.querySelector('.sec-order-btn[data-dir="1"]');
                if (up) up.disabled = i === 0;
                if (down) down.disabled = i === rows.length - 1;
            });
        }

        /* تحريك سطر في القائمة + تطبيق فوري على الموقع للمعاينة */
        function moveSectionRow(row, dir) {
            if (!row || !dir) return;
            var sib = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
            if (!sib) return;
            if (dir < 0) row.parentNode.insertBefore(row, sib);
            else row.parentNode.insertBefore(sib, row);
            refreshOrderButtons();
            var d = DataManager.load();
            d.sectionOrder = orderFromList();
            /* حفظ محلي فوري (زي مفاتيح الإظهار) — النشر بيحصل بزر «حفظ» بس */
            DataManager.save(d);
            SiteControls.applySectionOrder(d);
        }

        var orderListEl = document.getElementById('sectionOrderList');
        if (orderListEl) {
            orderListEl.addEventListener('click', function (e) {
                var btn = e.target.closest && e.target.closest('.sec-order-btn');
                if (!btn || btn.disabled) return;
                moveSectionRow(btn.closest('.sec-order-row'), parseInt(btn.getAttribute('data-dir'), 10) || 0);
            });
            /* إظهار/إخفاء أي قسم (مدمج أو مخصّص) بمعاينة فورية */
            orderListEl.addEventListener('change', function (e) {
                var chk = e.target;
                if (!chk || !chk.matches || !chk.matches('input[type="checkbox"]')) return;
                var d = DataManager.load();
                var customId = chk.getAttribute('data-sechidden');
                if (customId) {
                    (d.sections || []).forEach(function (s) { if (s && s.id === customId) s.hidden = !chk.checked; });
                } else {
                    var key = chk.getAttribute('data-feature');
                    if (!key) return;
                    d.features = d.features || {};
                    d.features[key] = chk.checked;
                }
                DataManager.save(d);
                renderSite();
            });
        }

        function loadFeaturesForm() {
            var d = DataManager.load();
            var f = SiteControls.features(d);
            buildSectionOrderList(d, f);
            document.querySelectorAll('[data-feature]').forEach(function (chk) {
                chk.checked = !!f[chk.getAttribute('data-feature')];
            });
        }

        document.getElementById('saveFeatures').addEventListener('click', function () {
            var d = DataManager.load();
            d.features = {};
            document.querySelectorAll('[data-feature]').forEach(function (chk) {
                d.features[chk.getAttribute('data-feature')] = chk.checked;
            });
            /* الترتيب النهائي من القائمة */
            var order = orderFromList();
            if (order.length) d.sectionOrder = order;
            /* إظهار/إخفاء الأقسام المخصّصة */
            var vis = {};
            document.querySelectorAll('#sectionOrderList .sec-vis').forEach(function (chk) {
                vis[chk.getAttribute('data-sechidden')] = !chk.checked;
            });
            (d.sections || []).forEach(function (s) { if (s && s.id) s.hidden = !!vis[s.id]; });
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            SiteControls.applyFeatures(d);
            SiteControls.applySectionOrder(d);
            renderSite();
            showSaved(this);
        });

        document.getElementById('resetFeatures').addEventListener('click', function () {
            var d = DataManager.load();
            d.features = JSON.parse(JSON.stringify(SiteControls.DEFAULTS));
            /* الأقسام المخصّصة ترجع ظاهرة (الترتيب ما بيتغيّرش) */
            (d.sections || []).forEach(function (s) { if (s) s.hidden = false; });
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            loadFeaturesForm();
            SiteControls.applyFeatures(d);
            SiteControls.applySectionOrder(d);
            renderSite();
            showSaved(this);
        });

        /* --- SEO ومشاركة --- */
        function renderSeoPreview() {
            var box = document.getElementById('seoPreview');
            if (!box) return;
            var t = getVal('seoTitle') || 'عنوان الصفحة';
            var desc = getVal('seoDescription') || 'وصف الصفحة سيظهر هنا — اكتب وصفًا واضحًا ١٥٠ حرفًا';
            var img = getVal('seoOgImage');
            box.innerHTML =
                '<div class="seo-prev-head">' + escHtml('ahmedmahdyportofolio.vercel.app') + '</div>' +
                '<div class="seo-prev-title">' + escHtml(t) + '</div>' +
                '<div class="seo-prev-desc">' + escHtml(desc) + '</div>' +
                (img ? '<div class="seo-prev-img">' + escHtml(img) + '</div>' : '');
        }

        function loadSeoForm() {
            var s = (DataManager.load() || {}).seo || {};
            setVal('seoTitle', s.title);
            setVal('seoDescription', s.description);
            setVal('seoKeywords', s.keywords);
            setVal('seoOgImage', s.ogImage);
            renderSeoPreview();
        }

        ['seoTitle', 'seoDescription', 'seoKeywords', 'seoOgImage'].forEach(function (id) {
            var node = document.getElementById(id);
            if (node) node.addEventListener('input', renderSeoPreview);
        });

        document.getElementById('saveSeo').addEventListener('click', function () {
            var d = DataManager.load();
            var oldSeo = d.seo || {};
            d.seo = {
                titleEn: oldSeo.titleEn, descriptionEn: oldSeo.descriptionEn, keywordsEn: oldSeo.keywordsEn,
                title: getVal('seoTitle'),
                description: getVal('seoDescription'),
                keywords: getVal('seoKeywords'),
                ogImage: getVal('seoOgImage')
            };
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            SiteControls.applySeo(d);
            renderSite();
            showSaved(this);
        });

        /* --- عدّادات اللوحة --- */
        function renderAdminStats() {
            var box = document.getElementById('adminStats');
            if (!box) return;
            var d = DataManager.load() || {};
            var rem = DataManager.getRemote() || {};
            var updated = rem.updatedAt ? new Date(rem.updatedAt) : null;
            var cells = [
                { n: (d.projects || []).length, l: 'مشروع' },
                { n: (d.services || []).length, l: 'خدمة' },
                { n: (d.skills || []).length, l: 'مهارة' },
                { n: (d.sections || []).length, l: 'قسم مضاف' },
                { n: (d.projects || []).filter(function (p) { return !!p.image; }).length, l: 'صورة مرفوعة' },
                { n: updated && !isNaN(updated) ? updated.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '—', l: 'آخر نشر' }
            ];
            box.innerHTML = cells.map(function (c) {
                return '<div class="admin-stat"><b>' + escHtml(String(c.n)) + '</b><span>' + escHtml(c.l) + '</span></div>';
            }).join('');
            CommentStore.getAll().then(function (list) {
                if (!list) return;
                var extra = document.createElement('div');
                extra.className = 'admin-stat';
                extra.innerHTML = '<b>' + list.length + '</b><span>تعليق</span>';
                box.appendChild(extra);
            }).catch(function () {});
        }

        /* --- إجراءات سريعة --- */
        var quickPublish = document.getElementById('quickPublish');
        var quickExport = document.getElementById('quickExport');
        var quickImport = document.getElementById('quickImport');
        var importInput = document.getElementById('importDataInput');

        if (quickPublish) quickPublish.addEventListener('click', function () {
            if (typeof Publisher !== 'undefined') Publisher.publish();
            else showSaved(this);
        });

        if (quickExport) quickExport.addEventListener('click', function () {
            var d = DataManager.load() || {};
            var blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'portfolio-backup-' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
        });

        if (quickImport) quickImport.addEventListener('click', function () { importInput.click(); });

        if (importInput) importInput.addEventListener('change', function () {
            var file = importInput.files && importInput.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function (ev) {
                var incoming;
                try { incoming = JSON.parse(ev.target.result); } catch (e) { alert('الملف مش صالح'); return; }
                if (!incoming || !incoming.profile) { alert('الملف ده مش نسخة احتياطية للموقع'); return; }
                if (!confirm('استيراد البيانات دي هيستبدل المحتوى الحالي — متأكد؟')) return;
                DataManager.save(incoming);
                renderSite();
                ScrollReveal.init(); LazyBg.rescan();
                CounterAnimation.init();
                showDashboard();
                renderAdminStats();
                alert('تم الاستيراد بنجاح');
            };
            reader.readAsText(file);
            importInput.value = '';
        });

        /* --- Services --- */
        function collectServices() {
            var old = (DataManager.load().services) || [];
            var out = [];
            document.querySelectorAll('#servicesList .admin-service-item').forEach(function (item, i) {
                var q = function (f) { var el = item.querySelector('[data-field="' + f + '"]'); return el ? el.value : ''; };
                var chk = function (f) { var el = item.querySelector('[data-field="' + f + '"]'); return !!(el && el.checked); };
                var sel = function (f, def) { var el = item.querySelector('[data-field="' + f + '"]'); return el && el.value ? el.value : def; };
                var prev = old[i] || {};
                var base = {};
                Object.keys(prev).forEach(function (k) { base[k] = prev[k]; });
                base.name = biVal(prev.name, q('name'));
                base.price = biVal(prev.price, q('price'));
                base.features = biList(prev.features, linesOf(q('features')));
                base.delivery = biVal(prev.delivery, q('delivery'));
                base.featured = chk('featured');
                base.kind = sel('kind', 'service');
                base.status = sel('status', 'published');
                out.push(base);
            });
            return out;
        }

        function loadServicesForm() {
            var d = DataManager.load();
            var list = document.getElementById('servicesList');
            if (!list) return;
            list.innerHTML = '';
            (d.services || []).forEach(function (s, i) {
                var hidden = s.status === 'hidden';
                var isPricing = s.kind === 'pricing';
                list.innerHTML += '<div class="admin-dynamic-item admin-service-item" data-idx="' + i + '">' +
                    '<div class="admin-project-header"><strong>' + esc(t(s.name)) + '</strong>' +
                    '<span class="project-tag">' + esc(t(s.price)) + '</span>' +
                    '<span class="admin-status-chip' + (hidden ? ' is-hidden' : '') + '">' + (hidden ? 'مخفي' : 'منشور') + '</span>' +
                    '<span class="admin-kind-chip' + (isPricing ? ' is-pricing' : '') + '">' + (isPricing ? 'باقة' : 'خدمة') + '</span></div>' +
                    '<div class="admin-project-fields">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(t(s.name)) + '" data-field="name" placeholder="اسم الخدمة">' +
                    '<input class="admin-input admin-input-sm" value="' + esc(t(s.price)) + '" data-field="price" placeholder="السعر">' +
                    '<textarea class="admin-input admin-input-sm" data-field="features" rows="3" placeholder="المميزات (كل سطر ميزة)">' + esc(Lang.list(s.features).join('\n')) + '</textarea>' +
                    '<input class="admin-input admin-input-sm" value="' + esc(t(s.delivery)) + '" data-field="delivery" placeholder="مدة التسليم">' +
                    '</div>' +
                    '<div class="admin-meta-row">' +
                    '<label class="admin-check-label"><input type="checkbox" data-field="featured"' + (s.featured ? ' checked' : '') + '> الأكثر طلباً</label>' +
                    '<select class="admin-select" data-field="kind"><option value="service"' + (isPricing ? '' : ' selected') + '>خدمة أساسية</option><option value="pricing"' + (isPricing ? ' selected' : '') + '>باقة تسعير</option></select>' +
                    '<select class="admin-select" data-field="status"><option value="published"' + (hidden ? '' : ' selected') + '>منشور</option><option value="hidden"' + (hidden ? ' selected' : '') + '>مخفي</option></select>' +
                    '</div>' +
                    '<div class="admin-item-footer">' +
                    '<button class="admin-mini-btn" data-move="up" data-idx="' + i + '" title="تحريك لأعلى">↑ أعلى</button>' +
                    '<button class="admin-mini-btn" data-move="down" data-idx="' + i + '" title="تحريك لأسفل">↓ أسفل</button>' +
                    '<button class="admin-mini-btn" data-rename="services" data-idx="' + i + '" title="تغيير الاسم">✎ تغيير الاسم</button>' +
                    '<button class="admin-mini-btn" data-dup="services" data-idx="' + i + '" title="تكرار">⧉ تكرار</button>' +
                    '<button class="admin-remove-btn" data-idx="' + i + '">✕ حذف الخدمة</button>' +
                    '</div></div>';
            });
            bindRowTools(list, 'services', 'name', 'name', loadServicesForm, renderAdminStats);
        }

        document.getElementById('addService').addEventListener('click', function () {
            var d = DataManager.load();
            var isAr = Lang.get() === 'ar';
            d.services.push({
                name: { en: 'New service', ar: 'خدمة جديدة' },
                price: { en: 'From $0', ar: 'ابتداءً من 0$' },
                features: [{ en: 'Feature 1', ar: 'ميزة 1' }, { en: 'Feature 2', ar: 'ميزة 2' }],
                delivery: { en: 'Delivery: 1 week', ar: 'مدة التسليم: أسبوع' },
                featured: false, kind: 'service', status: 'published'
            });
            DataManager.save(d);
            loadServicesForm();
            renderAdminStats();
        });

        document.getElementById('saveServices').addEventListener('click', function () {
            var d = DataManager.load();
            d.services = collectServices();
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            renderAdminStats();
            showSaved(this);
        });

        /* --- Photo --- */
        function shrinkDataUrl(dataUrl, cb) {
            var img = new Image();
            img.onload = function () {
                try {
                    var max = 1024;
                    var scale = Math.min(1, max / Math.max(img.width, img.height));
                    var w = Math.max(1, Math.round(img.width * scale));
                    var h = Math.max(1, Math.round(img.height * scale));
                    var c = document.createElement('canvas');
                    c.width = w; c.height = h;
                    var ctx = c.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    cb(c.toDataURL('image/jpeg', 0.85));
                } catch (e) { cb(dataUrl); }
            };
            img.onerror = function () { cb(dataUrl); };
            img.src = dataUrl;
        }

        function applyPhoto(src) {
            if (!src) return false;
            var preview = document.getElementById('adminLogoPreview');
            var avatar = document.getElementById('aboutAvatar');
            if (preview) preview.innerHTML = '<img src="' + esc(src) + '" alt="Logo">';
            if (avatar) {
                avatar.classList.remove('about-avatar-placeholder');
                avatar.classList.add('about-avatar');
                avatar.innerHTML = '<img src="' + esc(src) + '" alt="A.M" decoding="async">';
                avatar.classList.add('has-logo');
            }
            return true;
        }

        function loadPhoto() {
            var logo = DataManager.getLogo();
            if (applyPhoto(logo)) return;
            FileStore.getURL('profile_logo').then(function (url) { if (applyPhoto(url)) return; }).catch(function () {});
        }

        document.getElementById('logoUpload').addEventListener('change', function (e) {
            var file = e.target.files[0];
            if (!file) return;
            var progress = document.getElementById('logoProgress');
            var fill = document.getElementById('logoProgressFill');
            if (progress) { progress.classList.remove('hidden'); if (fill) fill.style.width = '30%'; }
            // Store large files in IndexedDB (no size limit)
            FileStore.put('profile_logo', file).then(function () {
                if (fill) fill.style.width = '70%';
                var reader = new FileReader();
                reader.onload = function (ev) {
                    shrinkDataUrl(ev.target.result, function (small) {
                        if (!DataManager.setLogo(small)) DataManager.setLogo(ev.target.result);
                        if (fill) fill.style.width = '100%';
                        loadPhoto();
                        setTimeout(function () { if (progress) progress.classList.add('hidden'); if (fill) fill.style.width = '0%'; }, 800);
                    });
                };
                reader.readAsDataURL(file);
            }).catch(function () {
                if (progress) progress.classList.add('hidden');
                alert('خطأ في رفع الملف');
            });
        });

        /* --- Layout --- */
        function loadLayoutForm() {
            var layout = DataManager.getLayout();
            document.querySelectorAll('.admin-layout-choices').forEach(function (group) {
                var key = group.getAttribute('data-layout-key');
                group.querySelectorAll('.admin-layout-btn').forEach(function (btn) {
                    btn.classList.toggle('active', btn.getAttribute('data-value') === layout[key]);
                });
            });
        }

        /* --- Content --- */
        /* --- نصوص الموقع (ثنائي اللغة) --- */
        var SITE_TEXT_FIELDS = [
            ['badge', 'editBadge'], ['heroBtn1', 'editHeroBtn1'], ['heroBtn2', 'editHeroBtn2'],
            ['aboutTitle', 'editAboutTitle'], ['aboutDesc', 'editAboutDesc'],
            ['projectsTitle', 'editProjectsTitle'], ['projectsDesc', 'editProjectsDesc'],
            ['servicesTitle', 'editServicesTitle'], ['servicesDesc', 'editServicesDesc'],
            ['contactTitle', 'editContactTitle'], ['contactDesc', 'editContactDesc'],
            ['contactCard1', 'editContactCard1'], ['contactCard2', 'editContactCard2'], ['contactCard3', 'editContactCard3'],
            ['footerText', 'editFooterText']
        ];

        function loadContentForm() {
            var d = DataManager.load();
            if (!d || !d.site) return;
            SITE_TEXT_FIELDS.forEach(function (pair) { setVal(pair[1], t(d.site[pair[0]])); });
        }

        document.getElementById('saveContent').addEventListener('click', function () {
            var d = DataManager.load();
            if (!d.site) d.site = {};
            SITE_TEXT_FIELDS.forEach(function (pair) { Lang.set(d.site, pair[0], getVal(pair[1])); });
            d.about = d.about || {};
            Lang.set(d.about, 'lead', getVal('editAboutLead'));
            d.about.steps = collectAboutSteps();
            if (typeof Publisher !== "undefined") Publisher.saveAndPublish(d); else DataManager.save(d);
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            CounterAnimation.init();
            showSaved(this);
        });

        /* --- نبذة + خطوات المنهجية --- */
        function collectAboutSteps() {
            var prev = ((DataManager.load().about) || {}).steps || [];
            var out = [];
            document.querySelectorAll('#aboutStepsList .admin-dynamic-item').forEach(function (item, i) {
                var kEl = item.querySelector('[data-field="key"]');
                var tEl = item.querySelector('[data-field="text"]');
                var p = prev[i] || {};
                out.push({ key: biVal(p.key, kEl ? kEl.value : ''), text: biVal(p.text, tEl ? tEl.value : '') });
            });
            return out;
        }

        function loadAboutForm() {
            var d = DataManager.load();
            var lead = document.getElementById('editAboutLead');
            var list = document.getElementById('aboutStepsList');
            if (lead) lead.value = t((d.about || {}).lead) || '';
            if (!list) return;
            list.innerHTML = '';
            (((d.about || {}).steps) || []).forEach(function (st, i) {
                list.innerHTML += '<div class="admin-dynamic-item admin-step-item" data-idx="' + i + '">' +
                    '<input class="admin-input admin-input-sm" data-field="key" value="' + esc(t(st.key)) + '" placeholder="اسم الخطوة (Think)">' +
                    '<textarea class="admin-input admin-input-sm" data-field="text" rows="2" placeholder="شرح الخطوة">' + esc(t(st.text)) + '</textarea>' +
                    '<div class="admin-item-footer">' +
                    '<button class="admin-mini-btn" data-move="up" data-idx="' + i + '">↑ أعلى</button>' +
                    '<button class="admin-mini-btn" data-move="down" data-idx="' + i + '">↓ أسفل</button>' +
                    '<button class="admin-mini-btn" data-dup-step data-idx="' + i + '">⧉ تكرار</button>' +
                    '<button class="admin-remove-btn" data-idx="' + i + '">✕ حذف</button>' +
                    '</div></div>';
            });
            bindStepTools(list);
        }

        function bindStepTools(container) {
            if (!container || container.dataset.stepTools) return;
            container.dataset.stepTools = '1';
            container.addEventListener('click', function (e) {
                var btn = e.target.closest('button');
                if (!btn) return;
                var card = btn.closest('[data-idx]');
                var i = card ? parseInt(card.getAttribute('data-idx'), 10) : -1;
                if (i < 0) return;
                var d = DataManager.load();
                d.about = d.about || {};
                d.about.lead = biVal((d.about.lead), getVal('editAboutLead'));
                d.about.steps = collectAboutSteps();
                var steps = d.about.steps;
                if (btn.hasAttribute('data-move')) {
                    var to = btn.getAttribute('data-move') === 'up' ? i - 1 : i + 1;
                    if (to >= 0 && to < steps.length) { var m = steps.splice(i, 1)[0]; steps.splice(to, 0, m); }
                } else if (btn.hasAttribute('data-dup-step')) {
                    var copy = JSON.parse(JSON.stringify(steps[i]));
                    steps.splice(i + 1, 0, copy);
                } else if (btn.classList.contains('admin-remove-btn')) {
                    if (steps.length <= 1) { alert('لازم تفضل خطوة واحدة على الأقل'); return; }
                    steps.splice(i, 1);
                } else return;
                DataManager.save(d);
                loadAboutForm();
                renderSite();
                ScrollReveal.init(); LazyBg.rescan();
            });
        }

        document.getElementById('addAboutStep').addEventListener('click', function () {
            var d = DataManager.load();
            d.about = d.about || {};
            d.about.lead = biVal(d.about.lead, getVal('editAboutLead'));
            d.about.steps = collectAboutSteps();
            d.about.steps.push({ key: { en: 'Step', ar: 'خطوة' }, text: { en: '', ar: '' } });
            DataManager.save(d);
            loadAboutForm();
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
        });

        /* --- Comments Admin --- */
        function loadCommentsAdmin() {
            CommentStore.getAll().then(function (comments) {
                var list = document.getElementById('adminCommentsList');
                if (!list) return;
                if (!comments || comments.length === 0) {
                    list.innerHTML = '<p class="admin-hint">لا توجد تعليقات بعد</p>';
                    return;
                }
                list.innerHTML = comments.map(function (c) {
                    var d = new Date(c.date);
                    var dateStr = d.toLocaleDateString('ar-EG') + ' ' + d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
                    return '<div class="admin-dynamic-item" style="flex-direction:column;align-items:stretch;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><strong>' + esc(c.name) + '</strong><span style="font-size:11px;color:var(--text-dim);">' + dateStr + '</span></div><p style="font-size:13px;color:var(--text-dim);margin:0 0 8px;">' + esc(c.text) + '</p><button class="admin-remove-btn" data-id="' + c.id + '">✕ حذف</button></div>';
                }).join('');
                list.querySelectorAll('.admin-remove-btn').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        var id = parseInt(btn.getAttribute('data-id'));
                        CommentStore.remove(id).then(function () { loadCommentsAdmin(); renderComments(); });
                    });
                });
            });
        }

        document.getElementById('clearAllComments').addEventListener('click', function () {
            if (!confirm('هل أنت متأكد؟ هيتمسح كل التعليقات')) return;
            CommentStore.clear().then(function () { loadCommentsAdmin(); renderComments(); });
        });

        /* --- Download data.js --- */
        document.getElementById('downloadDataJS').addEventListener('click', function () {
            var d = DataManager.load();
            var content = '/* data.js — تم التصدير من لوحة التحكم */\nvar SITE_DATA = ' + JSON.stringify(d, null, 4) + ';\n';
            var blob = new Blob([content], { type: 'application/javascript' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'data.js';
            a.click();
            URL.revokeObjectURL(url);
        });

        /* --- Reset --- */
        document.getElementById('resetAllData').addEventListener('click', function () {
            if (!confirm('هل أنت متأكد؟ هيتمسح كل التغييرات وترجع البيانات الأصلية')) return;
            DataManager.reset();
            DataManager.setRemote(null);
            try { var del = FileStore.del('profile_logo'); if (del && del.catch) del.catch(function () {}); } catch (e) {}
            var t = DataManager.getTheme() || 'neon';
            document.documentElement.setAttribute('data-theme', t);
            document.querySelectorAll('.theme-dot, .admin-theme-btn').forEach(function (el) {
                el.classList.toggle('active', el.getAttribute('data-theme') === t);
            });
            loadProfileForm();
            loadStatsForm();
            loadSkillsForm();
            loadProjectsForm();
            loadServicesForm();
            loadPhoto();
            loadLayoutForm();
            loadContentForm();
            LayoutManager.apply(DataManager.getLayout());
            renderSite();
            ScrollReveal.init(); LazyBg.rescan();
            CounterAnimation.init();
            if (typeof Publisher !== 'undefined') Publisher.schedule();
        });
    });

    function setVal(id, v) { var el = document.getElementById(id); if (el) el.value = v || ''; }
    function getVal(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }

    /* ===== أدوات التعديل ثنائي اللغة =====
       كل حقل نصي بيتحفظ {en, ar} — لغة التحرير الحالية بتتكتب والتانية بتفضل زي ما هي */
    function asBi(oldVal) {
        if (oldVal != null && typeof oldVal === 'object' && !Array.isArray(oldVal)) {
            return { en: oldVal.en == null ? '' : oldVal.en, ar: oldVal.ar == null ? '' : oldVal.ar };
        }
        var s = (oldVal == null) ? '' : String(oldVal);
        return { en: s, ar: s };
    }
    function biVal(oldVal, newVal) {
        var o = asBi(oldVal);
        o[Lang.get()] = newVal;
        return o;
    }
    /* قوائم نصوص (مهارات/مميزات خدمة) — عنصر بعنصر بلغة التحرير */
    function biList(oldArr, newLines) {
        var out = [];
        for (var i = 0; i < newLines.length; i++) {
            var old = (oldArr && i < oldArr.length) ? oldArr[i] : '';
            var o = asBi(old);
            o[Lang.get()] = newLines[i];
            out.push(o);
        }
        return out;
    }
    function linesOf(v) { return String(v == null ? '' : v).split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x !== ''; }); }
    function esc(s) { return String(s || '').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
    function showSaved(btn) { var orig = btn.textContent; btn.textContent = 'تم الحفظ ✓'; btn.classList.add('saved'); setTimeout(function () { btn.textContent = orig; btn.classList.remove('saved'); }, 2000); }
    function readDynamicList(listId, fields) {
        var items = document.querySelectorAll('#' + listId + ' .admin-dynamic-item');
        var result = [];
        items.forEach(function (item) {
            var obj = {};
            fields.forEach(function (f) { var el = item.querySelector('[data-field="' + f + '"]'); if (el) obj[f] = el.value; });
            result.push(obj);
        });
        return result;
    }
    function readSimpleList(listId) {
        var items = document.querySelectorAll('#' + listId + ' .admin-dynamic-item input');
        var result = [];
        items.forEach(function (inp) { if (inp.value.trim()) result.push(inp.value.trim()); });
        return result;
    }
})();
