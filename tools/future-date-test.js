// هل الشيت بيرفض تاريخ في المستقبل؟ (مبلغ صغير + تاريخ 2027-05-01)
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === t);
  const setVal = (el, v) => {
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const out = [];
  if (!document.querySelector('form')) {
    const b = btn('سجّل قبض');
    if (b) b.click();
    await sleep(1300);
  }
  if (!document.querySelector('form')) return 'الشيت مش مفتوح';
  const el = (n) => document.querySelector('form').querySelector('[name=' + n + ']');
  setVal(el('hand'), 'أسامة');
  setVal(el('paid_amount'), '1000');
  setVal(el('on'), '2027-05-01');
  await sleep(400);
  out.push('قبل الحفظ: المبلغ=' + el('paid_amount').value + ' التاريخ=' + el('on').value);
  btn('احفظ').click();
  await sleep(1800);
  const form = document.querySelector('form');
  const errs = [...document.querySelectorAll('form [class*=clay], form [class*=error], form p')].map((e) => e.innerText.trim()).filter(Boolean).join(' | ');
  out.push('بعد الحفظ: الشيت ' + (form ? 'لسه مفتوح' : 'اتقفل — اتحفظ!') + ' · أخطاء: ' + (errs || 'مفيش'));
  if (form) {
    const cancel = btn('إلغاء');
    if (cancel) cancel.click();
    await sleep(500);
    out.push('قفلت من غير حفظ: ' + (document.querySelector('form') ? 'لسه مفتوح' : 'اتقفل'));
  }
  return out.join('\n');
})()
