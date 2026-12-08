return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const g = async (p) => (await fetch(p, { headers: H, cache: 'no-store' })).json();
  const before = await g('/api/payments');
  const pav = await g('/api/payables');
  const list = pav.payables || pav;
  const target = list[0];
  if (!target) return JSON.stringify({ note: 'مفيش حساب موردين على الديمو' });
  const left = Number(target.total ?? target.amount) - Number(target.paid || 0);
  const post = await fetch('/api/payments', {
    method: 'POST', headers: H,
    body: JSON.stringify({ payer: 'تست مورد', amount: left + 1, paid_on: '2026-12-08', method: 'cash', received_by: 'مؤسسة الأمل للأعلاف', payable_id: target.id, note: 'تست حد المورد' }),
  });
  const body = await post.json();
  const after = await g('/api/payments');
  const pavAfter = (await g('/api/payables')).payables || [];
  return JSON.stringify({
    payable: { id: target.id, who: target.who, total: target.total ?? target.amount, paid: target.paid, left },
    triedAmount: left + 1, status: post.status, msg: body.error || null,
    rowsBefore: (before.payments || []).length, rowsAfter: (after.payments || []).length,
    payablesNow: pavAfter.map((x) => ({ id: x.id, paid: x.paid, left: x.amount })),
  });
})();
