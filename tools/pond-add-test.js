// اختبر شيت «ضيف حوض» بالحالات الحدّية من غير ما نعمل حوض فعلاً
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const setVal = (el, v) => {
    const d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    d.set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const btn = (t) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === t);
  const openBtn = [...document.querySelectorAll('button')].find((e) => /ضيف حوض/.test(e.textContent));
  if (openBtn) openBtn.click();
  await sleep(1200);
  const form = document.querySelector('form');
  if (!form) return 'no form';
  const inputs = () => [...form.querySelectorAll('input')];
  const grab = () => {
    const f = document.querySelector('form');
    return f ? f.innerText.replace(/\n+/g, ' | ').slice(0, 300) : 'no form';
  };
  const submit = async (label) => {
    const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'احفظ');
    if (b) b.click();
    await sleep(1200);
    out.push(label + ' => ' + grab());
  };

  await submit('1) كل الحقول فاضية');
  if (inputs()[0]) setVal(inputs()[0], 'تست حوض');
  if (inputs()[1]) setVal(inputs()[1], '0');
  await submit('2) مساحة 0');
  if (inputs()[1]) setVal(inputs()[1], '-2');
  await submit('3) مساحة -2');
  if (inputs()[1]) setVal(inputs()[1], 'abc');
  await submit('4) مساحة abc');
  if (inputs()[1]) setVal(inputs()[1], '999999');
  await submit('5) مساحة 999999');
  // اقفل من غير حفظ
  const cancel = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'إلغاء');
  if (cancel) cancel.click();
  await sleep(600);
  out.push('cancel => ' + (document.querySelector('form') ? 'الشيت لسه مفتوح' : 'اتقفل'));
  return out.join('\n');
})()
