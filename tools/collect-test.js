// حالات مرفوضة في شيت «سجّل قبض» (مفيش صف بيتعمل)
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === t);
  const setVal = (el, v) => {
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const msg = () =>
    [...document.querySelectorAll('[role=status],[role=alert]')].map((e) => e.innerText.replace(/\n+/g, ' ')).join(' / ') || 'مفيش رسالة';
  const out = [];
  if (!document.querySelector('form')) {
    const b = btn('سجّل قبض');
    if (b) b.click();
    await sleep(1300);
  }
  let form = document.querySelector('form');
  if (!form) return 'الشيت مش مفتوح';
  const el = (n) => form.querySelector('[name=' + n + ']');
  const dateEl = el('on');
  out.push('التاريخ: value=' + dateEl.value + ' max=' + (dateEl.getAttribute('max') || 'مفيش') + ' min=' + (dateEl.getAttribute('min') || 'مفيش'));
  out.push('المبلغ الافتراضي = ' + el('paid_amount').value + ' | الحساب المختار = ' + el('id').selectedOptions[0].textContent);

  // 1) الافتراضي زي ما هو
  btn('احفظ').click();
  await sleep(1600);
  form = document.querySelector('form');
  out.push('1) بالمبلغ الافتراضي => ' + (form ? 'مفتوح · ' + msg() : 'اتحفظ (صف جديد!)'));
  if (!form) return out.join('\n');

  // 2) صفر
  setVal(el('paid_amount'), '0');
  await sleep(250);
  btn('احفظ').click();
  await sleep(1400);
  out.push('2) صفر => ' + msg());

  // 3) أكبر من الباقي بـ1
  setVal(el('paid_amount'), '46001');
  await sleep(250);
  btn('احفظ').click();
  await sleep(1400);
  out.push('3) 46001 => ' + msg());

  // 4) تاريخ في المستقبل: نجرّب نحطه ونشوف هل الحقل بيقبله
  setVal(el('paid_amount'), '1000');
  setVal(el('on'), '2027-05-01');
  await sleep(300);
  const v2 = el('on').value;
  out.push('4) حطيت تاريخ 2027-05-01 => الحقل بقى: ' + (v2 || '(فاضي)'));
  const cancel = btn('إلغاء');
  if (cancel) cancel.click();
  await sleep(500);
  out.push('قفل من غير حفظ: ' + (document.querySelector('form') ? 'لسه مفتوح' : 'اتقفل'));
  return out.join('\n');
})()
