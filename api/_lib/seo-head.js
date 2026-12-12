'use strict';
/* تحديث وسوم السيو المثبتة في HTML (index.html للعربي، en/index.html للإنجليزي) */

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function setAttrById(html, id, attr, value) {
  const re = new RegExp('(<meta[^>]*\\bid="' + id + '"[^>]*\\b' + attr + '=")([^"]*)(")', 'i');
  if (re.test(html)) return html.replace(re, function (m, a, old, b) { return a + esc(value) + b; });
  return html;
}

function apply(html, seo, lang) {
  const ar = lang !== 'en';
  const title = ar ? (seo.title || '') : (seo.titleEn || '');
  const desc = ar ? (seo.description || '') : (seo.descriptionEn || '');
  const ogImage = seo.ogImage || '';
  let out = html;
  if (title) out = out.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + esc(title) + '</title>');
  if (desc) out = setAttrById(out, 'metaDescription', 'content', desc);
  if (title) { out = setAttrById(out, 'ogTitle', 'content', title); out = setAttrById(out, 'twTitle', 'content', title); }
  if (desc) { out = setAttrById(out, 'ogDesc', 'content', desc); out = setAttrById(out, 'twDesc', 'content', desc); }
  if (ogImage) {
    const abs = /^https?:/i.test(ogImage) ? ogImage : ('https://ahmedmahdyportofolio.vercel.app/' + String(ogImage).replace(/^\//, ''));
    out = setAttrById(out, 'ogImage', 'content', abs);
    out = setAttrById(out, 'twImage', 'content', abs);
    out = out.replace(/(<meta property="og:image:secure_url" content=")([^"]*)(")/i, function (m, a, o, b) { return a + esc(abs) + b; });
  }
  return out;
}

module.exports = { apply, esc };
