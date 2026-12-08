// كارثة: مبلغ صفر + دوس «احفظ» مرتين بسرعة — هل بيتسجل صف واحد ولا اتنين؟
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const setVal = (el, v) => {
    const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const boot = async () => {
    const r = await fetch('/api/bootstrap', { credentials: 'include' });
    return await r.json();
  };
  const out = [];
  const b0 = await boot();
  const ids0 = new Set((b0.entries || []).map((e) => e.id));
  out.push('قبل: ' + (b0.entries || []).length + ' حركة');

  let f = document.querySelector('form');
  if (!f) {
    const btn = [...document.querySelectorAll('button')].find((e) => /سجّل كارثة/.test(e.textContent));
    if (btn) btn.click();
    await sleep(1300);
    f = document.querySelector('form');
  }
  if (!f) return out.join('\n') + '\nمفيش شيت';
  const el = (n) => document.querySelector('form').querySelector('[name=' + n + ']');
  // اختار أول عامل حقيقي
  const wSel = el('worker_id');
  const opt = [...wSel.options].find((o) => o.value);
  setVal(wSel, opt.value);
  setVal(el('amount'), '0');
  setVal(el('fish_count'), '500');
  setVal(el('note'), 'تست نفوق — هيتشال');
  await sleep(400);
  out.push('المدخلات: worker=' + opt.textContent + ' amount=' + el('amount').value + ' fish=' + el('fish_count').value);

  const save = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === 'احفظ');
  save.click();
  save.click();
  await sleep(3000);

  const b1 = await boot();
  const fresh = (b1.entries || []).filter((e) => !ids0.has(e.id));
  out.push('بعد: ' + (b1.entries || []).length + ' حركة · صفوف جديدة: ' + fresh.length);
  out.push('الجديد: ' + JSON.stringify(fresh.map((e) => ({ id: e.id, kind: e.kind, cat: e.category, title: e.title, amount: e.amount, fish: e.fish_count }))));
  out.push('الشيت مفتوح؟ ' + !!document.querySelector('form'));
  return out.join('\n');
})()
