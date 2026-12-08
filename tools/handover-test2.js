// حالات مرفوضة في شيت «سلّم فلوس»: مبلغ صفر، ونفس الشخص سلّم لنفسه
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === t);
  const setVal = (el, v) => {
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const toasts = () =>
    [...document.querySelectorAll('[role=status],[role=alert],.ff-toast')].map((e) => e.innerText.replace(/\n+/g, ' ')).join(' / ') ||
    'مفيش رسالة';
  const out = [];
  let form = document.querySelector('form');
  if (!form) return 'الشيت مش مفتوح';
  const el = (n) => form.querySelector('[name=' + n + ']');

  // 1) مبلغ صفر
  setVal(el('amount'), '0');
  await sleep(300);
  btn('احفظ').click();
  await sleep(1500);
  form = document.querySelector('form');
  out.push('1) مبلغ 0 => ' + (form ? 'الشيت فاضل مفتوح · ' + toasts() + ' · نص الفورم: ' + form.innerText.replace(/\n+/g, ' | ').slice(-160) : 'اتحفظ!!'));

  // 2) نفس الشخص
  if (!form) return out.join('\n');
  setVal(el('amount'), '100');
  const from = el('from_person');
  const to = el('to_person');
  setVal(to, from.value);
  await sleep(300);
  btn('احفظ').click();
  await sleep(1500);
  form = document.querySelector('form');
  out.push('2) نفس الشخص (' + from.value + ') => ' + (form ? 'مفتوح · ' + toasts() : 'اتحفظ!!'));

  // 3) مبلغ فاضي
  if (form) {
    setVal(el('amount'), '');
    await sleep(300);
    btn('احفظ').click();
    await sleep(1200);
    form = document.querySelector('form');
    out.push('3) مبلغ فاضي => ' + (form ? 'مفتوح · ' + toasts() : 'اتحفظ!!'));
  }
  const cancel = btn('إلغاء');
  if (cancel) cancel.click();
  await sleep(500);
  out.push('قفل الشيت من غير حفظ: ' + (document.querySelector('form') ? 'لسه مفتوح' : 'اتقفل'));
  return out.join('\n');
})()
