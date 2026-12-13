/* ============================================
   إعدادات الموقع المركزية (SEO + الإعدادات الثابتة)
   ------------------------------------------------------------
   كل بيانات الـSEO الثابتة lives هنا — عدّل هذا الملف فقط.
   القيم مستخرجة من الموقع المنشور فعليًا، من غير أي اختراع.

   ملاحظة مهمة:
   - siteUrl لازم يكون رابط الموقع الحقيقي بـ HTTPS وبلا slash في الآخر.
   - googleVerification: سيبه فاضي لحد ما تضيف كود Google Search Console،
     وبعدها Website → HTML tag هيتولّد معاك الكود نفسه.
   ============================================ */
var SITE_CONFIG = {
    /* هوية الموقع */
    siteName: 'A.Mahdy',
    siteUrl: 'https://ahmedmahdyportofolio.vercel.app/',
    author: 'أحمد مهدي',
    locale: 'ar_AR',
    lang: 'ar',

    /* نصوص SEO الافتراضية (لو data.json مافيش seo) */
    defaultTitle: 'أحمد مهدي | جرافيك ديزاينر ومصمم سوشيال ميديا في مصر',
    defaultDescription: 'أحمد مهدي (أحمد محمود مهدي)، جرافيك ديزاينر ومصمم جرافيك في مصر: هوية بصرية وتصميم سوشيال ميديا وبوسترات وحملات إعلانية لجمعيات وعلامات تجارية. شاهد الأعمال.',

    /* صورة المشاركة — 1200x630 (المقاس المعياري لـ OG) */
    ogImage: 'assets/og-image.png',
    ogImageEn: 'assets/og-image-en.png',
    ogImageAlt: 'أحمد مهدي — مصمم جرافيك وسوشيال ميديا وهوية بصرية',
    ogImageAltEn: 'Ahmed Mahdy — Graphic Designer, Social Media & Visual Identity',
    ogImageWidth: 1200,
    ogImageHeight: 630,
    ogImageType: 'image/png',
    twitterCard: 'summary_large_image',

    /* Google Search Console — تم التحقق بملف HTML على root:
       https://ahmedmahdyportofolio.vercel.app/google3a266dc4112bb399.html */
    googleVerification: 'google3a266dc4112bb399',

    /* ألوان وأبعاد المتصفح */
    themeColor: '#070a09',
    defaultLang: 'ar',
    defaultDir: 'rtl'
};
if (typeof module !== 'undefined' && module.exports) module.exports = SITE_CONFIG;
