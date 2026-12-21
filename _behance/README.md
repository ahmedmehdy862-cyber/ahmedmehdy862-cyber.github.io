# قائمة بيهانس — إزاي بتتحدث

بيهانس مفيش عندها API شغال، وقراءة صفحته من السيرفر بترجع 403 + تحدي JavaScript،
و `robots.txt` بتاعهم بيمنع وكلاء الذكاء الاصطناعي صراحةً (`anthropic-ai`, `ClaudeBot`, `GPTBot` …).
يعني القائمة **مينفعش** تتقرأ من GitHub Action ولا من أي job سيرفر. القارئ الوحيد المسموح
هو متصفح حقيقي (Instinct). الاستيراد نفسه (زر «استيراد» في اللوحة) نسخة، مش ربط حي.

## الخطوات الأسبوعية (اللي بيعملها الوكيل المجدول)

1. افتح `https://www.behance.net/ahmed2mahdi` في المتصفح السحابي، وانزل لآخر الصفحة
   كذا مرة لحد ما عدد المقالات يثبت. **مهم:** التاب اللي بيتفتح مع الـlease ساعات بيقف عند ١٢ مشروع
   ومش بيكمل حتى لو نزلت لآخره — افتح تاب جديد على نفس اللينك وكرر النزول، العدد المفروض يوصل ٢٢.
2. استخرج العناصر من الصفحة بالسكربت ده (execute-js)، وخد `.structured` كله (`items` + `profileViews`):

```js
const arts=[...document.querySelectorAll('article')]; const out=[]; const seen=new Set();
for(const a of arts){
  const link=a.querySelector('a[href*="/gallery/"]'); if(!link) continue;
  const m=(link.getAttribute('href')||'').match(/gallery\/(\d+)\/?([^\/?#]*)/); if(!m) continue;
  if(seen.has(m[1])) continue; seen.add(m[1]);
  const labelEl=a.querySelector('[aria-label]');
  let title=(labelEl&&labelEl.getAttribute('aria-label'))||'';
  if(!title){const img=a.querySelector('img[alt]'); title=img?img.getAttribute('alt'):'';}
  let cover='';
  for(const s of a.querySelectorAll('source')){
    if((s.getAttribute('type')||'').indexOf('webp')>=0) continue;
    const hit=(s.getAttribute('srcset')||'').split(',').map(x=>x.trim().split(' ')[0])
      .filter(u=>/max_808\//.test(u)||/\/808\//.test(u))[0];
    if(hit){cover=hit;break;}
  }
  const txt=a.innerText||'';
  const vm=txt.match(/([\d,]+)\s+views?/i), am=txt.match(/([\d,]+)\s+appreciations?/i);
  out.push({id:m[1], slug:decodeURIComponent(m[2]||''), title:title.trim(),
    url:'https://www.behance.net'+link.getAttribute('href').split('?')[0], cover,
    views:vm?parseInt(vm[1].replace(/,/g,''),10):0,
    appreciations:am?parseInt(am[1].replace(/,/g,''),10):0});
}
const pv=(document.body.innerText.match(/Project Views\s*([\d,]+)/i)||[])[1];
return {items:out, profileViews: pv?parseInt(pv.replace(/,/g,''),10):0};
```

3. احفظ الناتج في ملف JSON بالشكل ده: `{"items":[…], "profileViews": 731}` — الـ`profileViews`
   هو رقم «Project Views» اللي فوق في البروفايل، ومن غيره السكربت بيرفض (مفيش دليل إن القراءة كاملة).
   وانقله لصندوق العمل.
4. `node scripts/behance-sync.mjs --items <file>` — بيعمل الدمج والفرق ويكتب `_behance/list.json`
   و `_behance/sync-log.jsonl`. راجع الملخص اللي بيطبعه.
5. لو الملخص سليم: `--commit` يضيف كوميت محلي، بعدها ادفع على `main`.
6. `node scripts/build-admin-demo.mjs` وبعده كوميت تاني — عشان اللقطة المدمجة في اللوحة تفضل مطابقة.
   لو اللقطة مطابقة أصلاً، السكربت بيطبع `already up to date` وبينتهي بكود 0 (مفيش كوميت جديد).

## قواعد الأمان (متحقَّق منها بالاختبار)

- **مفيش نشر ومفيش لمس لـ data.json.** السكربت بيكتب ملفين بس: القائمة والسجل.
- **العنوان المنسّق والغلاف المنسّق مبيتلمسوش.** `title` و `cover` بيفضلوا زي ما هما للعناصر المعروفة؛
  عنوان بيهانس بيتخزن في `behanceTitle` لوحده، والـ«renamed» بيتسجل بس لما **هو** يغيّر العنوان على بيهانس.
- **فشل القراءة = مفيش كتابة.** ملف فاضي، JSON وحش، ملف مش موجود، أو قراءة ناقصة:
  السكربت بيقف بكود 2 والقائمة القديمة تفضل زي ما هي.
- **فحص الاكتمال (اتنين لازم يعدّوا):** عدد العناصر لازم يكون ٧٥٪ أو أكتر من القائمة السابقة،
  ومجموع مشاهدات العناصر لازم يطابق `profileViews` بالظبط. أي اختلاف = الصفحة اتحملت نصها،
  والعلاج تاب جديد وقراءة تانية — مش `--allow-shrink`.
- **مشروع اختفى من بيهانس مبيتشالش من القائمة**: بيتحط عليه `missingSince` وبيتسجل في الفرق،
  واللقطة في اللوحة بتظهره `missing: true`. الموقع مش بيتأثر.
- **كل تشغيل بيتسجل** في `_behance/sync-log.jsonl` (سطر JSON لكل مرة: العدد، المضاف، المحذوف، المعاد تسميته).

## مين بيقرا القائمة

`api/_lib/behance.js` — بيقرا `_behance/list.json` من فرع الباك أب، ولو مش موجود هناك بيقراه من `main`.
بيرجّع لكل مشروع: onSite / siteStatus / missing، عشان شاشة بيهانس في اللوحة تعرف تعرض
«مش على الموقع» مع زر استيراد.
