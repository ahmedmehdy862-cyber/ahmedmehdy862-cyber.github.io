'use strict';
const invite=location.hash.slice(1);
history.replaceState(null,'',location.pathname);
const form=document.getElementById('enrollForm'), status=document.getElementById('enrollStatus');
const step=document.getElementById('enrollStep'), button=document.getElementById('enrollSubmit');
const password=document.getElementById('password'), code=document.getElementById('code');
if (!/^[\w-]{43}$/.test(invite)) { status.textContent='رابط الإعداد ناقص أو مش متاح.'; button.disabled=true; }
form.addEventListener('submit',async(e)=>{
  e.preventDefault(); button.disabled=true;
  try {
    const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invite,email:document.getElementById('email').value,password:password.value,code:code.value,action:step.hidden?'show':'confirm'})});
    const result=await r.json().catch(()=>({}));
    if (!r.ok) {status.textContent=result.message || 'الإعداد مش متاح دلوقتي.';return;}
    if (step.hidden) {
      if (typeof result.qr!=='string' || !result.qr.startsWith('data:image/png;base64,')) throw new Error();
      document.getElementById('qr').src=result.qr; document.getElementById('manual').textContent=result.key;
      step.hidden=false; code.required=true; button.textContent='فعّل تطبيق المصادقة'; status.textContent=''; code.focus();
    } else if (result.ok) {
      password.value=''; code.value=''; document.getElementById('manual').textContent='';document.getElementById('qr').removeAttribute('src');
      document.getElementById('enrollInputs').hidden=true;
      for(const c of result.codes) {const li=document.createElement('li');li.textContent=c;document.getElementById('recoveryCodes').append(li);}
      document.getElementById('enrollDone').hidden=false; status.textContent='تم الإعداد.';
    }
  } catch { status.textContent='الإعداد مش متاح دلوقتي.'; }
  finally {button.disabled=false;}
});
