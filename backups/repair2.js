return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const g = async (p) => (await fetch(p, { headers: H, cache: 'no-store' })).json();
  const pays = (await g('/api/payments')).payments || [];
  const target = pays.find((p) => p.receivableId === 15 && Number(p.amount) === 120000);
  let delStatus = null;
  if (target) delStatus = (await fetch('/api/payments/' + target.id, { method: 'DELETE', headers: H })).status;
  const post = await fetch('/api/payments', {
    method: 'POST', headers: H,
    body: JSON.stringify({ payer: 'عم شعبان', amount: 120000, paid_on: '2026-10-05', method: 'cash', received_by: 'الحاج سيد عبد الرحمن', receivable_id: 15, note: 'دفعة من حساب بيعة أول طلعة' }),
  });
  const pj = await post.json();
  const recv = (await g('/api/receivables')).receivables;
  return JSON.stringify({ delStatus, postStatus: post.status, err: pj.error || null,
    recv: recv.map((x) => ({ id: x.id, total: x.total, paid: x.paid, left: x.amount })),
    hands: pj.cashHands,
    pays: (pj.payments || []).map((p) => ({ id: p.id, amount: p.amount, date: p.date, recv: p.receivableId, note: p.note })) });
})();
