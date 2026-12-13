/* تسجيل الـservice worker — ملف خارجي عشان سياسة الـCSP بتسمح بسكربتات الموقع نفسه */
(function () {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
  });
})();
