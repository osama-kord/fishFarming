const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// اقفل أي شيت مفتوح
const cancel = [...document.querySelectorAll('button')].find(b => /^إلغاء$/.test(b.innerText.trim()));
if (cancel) { cancel.click(); await sleep(800); }
const btn = [...document.querySelectorAll('button')].find(b => /قراية/.test(b.innerText) && b.innerText.trim().length < 20);
if (!btn) return 'مالقيتش زرار القراية: ' + [...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean).slice(0,12).join(' / ');
btn.click(); await sleep(1000);
const dateEl = document.querySelector('input[type=date]');
if (!dateEl) return 'مفيش حقل تاريخ';
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
setter.call(dateEl, '2027-01-01');
dateEl.dispatchEvent(new Event('input', { bubbles: true }));
dateEl.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(300);
const form = document.querySelector('form');
const sub = [...form.querySelectorAll('button')].find(b => /حفظ/.test(b.innerText) && b.type !== 'button');
if (sub) sub.click(); else form.requestSubmit();
await sleep(1300);
const el = document.getElementById('s-reading_date');
if (el) el.closest('div').scrollIntoView({ block: 'center' });
await sleep(600);
return { shown: document.body.innerText.includes('التاريخ ما يعدّيش النهاردة'), title: (document.querySelector('form h3') || {}).innerText };
