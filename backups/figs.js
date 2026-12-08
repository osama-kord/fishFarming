const res = await fetch('/api/bootstrap', { credentials: 'same-origin' });
const b = await res.json();
const farms = b.farms || [];
const demo = farms.filter(function (f) { return String(f.name).indexOf('ديمو') >= 0; })[0] || farms[0];
const accs = (b.receivables || []).map(function (r) { return [r.id, r.party, Number(r.amount), Number(r.paid_amount)]; });
const pay = (b.payables || []).map(function (r) { return [r.id, r.party, Number(r.amount), Number(r.paid_amount)]; });
const hands = (b.cash_holders || b.hands || []).map(function (h) { return [h.name || h.party, Number(h.balance || h.amount || 0)]; });
const obs = (b.obligations || []).map(function (o) { return [o.id, o.paid]; });
return { farm: demo ? demo.name : null, accs: accs, pay: pay, hands: hands, obs: obs };
