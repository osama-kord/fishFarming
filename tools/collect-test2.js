// قبض: حالات مرفوضة بعد ما نملأ «مين استلم»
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
  const el = (n) => document.querySelector('form').querySelector('[name=' + n + ']');

  setVal(el('hand'), 'أسامة');
  await sleep(300);
  out.push('بعد ما ملأت «مين استلم»: hand=' + el('hand').value);

  setVal(el('paid_amount'), '0');
  await sleep(250);
  btn('احفظ').click();
  await sleep(1600);
  out.push('1) صفر => ' + msg() + ' | مفتوح؟ ' + !!document.querySelector('form'));

  setVal(el('paid_amount'), '46001');
  await sleep(250);
  btn('احفظ').click();
  await sleep(1600);
  out.push('2) 46001 (أكبر من الباقي 46,000) => ' + msg() + ' | مفتوح؟ ' + !!document.querySelector('form'));

  setVal(el('paid_amount'), '-500');
  await sleep(250);
  btn('احفظ').click();
  await sleep(1500);
  out.push('3) -500 => ' + msg() + ' | مفتوح؟ ' + !!document.querySelector('form'));

  const cancel = btn('إلغاء');
  if (cancel) cancel.click();
  await sleep(500);
  out.push('قفل من غير حفظ: ' + (document.querySelector('form') ? 'لسه مفتوح' : 'اتقفل'));
  return out.join('\n');
})()
