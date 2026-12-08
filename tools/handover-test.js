// يفتح شيت «سلّم فلوس» ويجرّب المبلغ صفر (حالة مرفوضة، مش بتعمل صف)
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === t);
  const b = btn('سلّم فلوس');
  if (b) b.click();
  await sleep(1200);
  const form = document.querySelector('form');
  if (!form) return 'no form';
  const desc = [...form.querySelectorAll('input,select,textarea')].map(
    (e) => e.tagName + '[' + (e.getAttribute('name') || e.getAttribute('aria-label') || e.type) + ']=' + (e.value || '')
  );
  const setVal = (el, v) => {
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const amountEl = [...form.querySelectorAll('input')].find((e) => (e.getAttribute('name') || '') === 'amount');
  if (amountEl) setVal(amountEl, '0');
  await sleep(300);
  const save = btn('احفظ') || btn('سجّل') || btn('حفظ');
  if (save) save.click();
  await sleep(1500);
  const f2 = document.querySelector('form');
  const after = f2 ? f2.innerText.replace(/\n+/g, ' | ').slice(0, 300) : 'الشيت اتقفل (اتحفظ!)';
  return 'fields: ' + desc.join(', ') + '\n\nبعد الحفظ بمبلغ 0 => ' + after;
})()
