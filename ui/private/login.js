
const base = location.pathname.replace(/\/$/, '');
const form = document.getElementById('form');
const msg  = document.getElementById('msg');
const go   = document.getElementById('go');
let useRecovery = false;

document.getElementById('useRec').addEventListener('click', (e) => {
  e.preventDefault();
  useRecovery = !useRecovery;
  const code = document.getElementById('code');
  const lab = code.previousElementSibling;
  code.value = '';
  if (useRecovery) {
    code.placeholder = 'XXXX-XXXX-XXXX-XXXX';
    code.maxLength = 19;
    code.style.letterSpacing = '2px';
    code.style.fontSize = '14px';
    lab.textContent = 'كود الاسترجاع';
  } else {
    code.placeholder = '000000';
    code.maxLength = 11;
    code.style.letterSpacing = '';
    code.style.fontSize = '';
    lab.textContent = 'كود التحقق (6 أرقام من تطبيق المصادقة)';
  }
  code.focus();
});

function show(text, kind) {
  msg.textContent = text;
  msg.className = 'msg ' + (kind || 'err');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const codeEl = document.getElementById('code');
  const code = codeEl.value.trim();
  if (!email || !password || !code) { show('كمّل الإيميل وكلمة السر وكود التحقق.'); return; }

  go.disabled = true;
  go.textContent = 'بيدخل…';
  msg.className = 'msg';
  try {
    const r = await fetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, code, recovery: useRecovery })
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok) {
      show('تم الدخول، بنفتح اللوحة…', 'ok');
      location.replace(base + '/app');
      return;
    }
    if (r.status === 429) {
      show(d.message || 'محاولات كتير. استنى شوية وبعدين جرّب.');
    } else if (r.status === 503) {
      show(d.message || 'الخدمة مش متظبطة على السيرفر.');
    } else {
      show(d.message || 'البيانات مش مظبوطة. جرّب تاني.');
    }
  } catch (err) {
    show('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
  }
  go.disabled = false;
  go.textContent = 'دخول';
  document.getElementById('password').value = '';
  document.getElementById('code').value = '';
});
