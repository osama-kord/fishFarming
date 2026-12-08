return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const g = async (p) => (await fetch(p, { headers: H, cache: 'no-store' })).json();
  const before = await g('/api/payments');
  const beforeIds = (before.payments || []).map((p) => p.id);
  const mk = () => fetch('/api/payments', {
    method: 'POST', headers: H,
    body: JSON.stringify({ payer: 'تست رفض', amount: 46001, paid_on: '2026-12-08', method: 'cash', received_by: 'الحاج سيد عبد الرحمن', receivable_id: 15, note: 'تست رفض' }),
  });
  const r1 = await mk();
  const b1 = await r1.json();
  const r2 = await mk();
  const b2 = await r2.json();
  const after = await g('/api/payments');
  const afterIds = (after.payments || []).map((p) => p.id);
  const recv = (await g('/api/receivables')).receivables;
  return JSON.stringify({
    s1: r1.status, m1: b1.error || null,
    s2: r2.status, m2: b2.error || null,
    rowsBefore: beforeIds.length, rowsAfter: afterIds.length,
    newIds: afterIds.filter((x) => !beforeIds.includes(x)),
    recv: recv.map((x) => ({ id: x.id, total: x.total, paid: x.paid, left: x.amount })),
    hands: after.cashHands,
  });
})();
