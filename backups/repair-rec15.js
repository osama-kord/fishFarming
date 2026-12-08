return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const g = async (p) => (await fetch(p, { headers: H, cache: 'no-store' })).json();
  const before = await g('/api/payments');
  const del = await fetch('/api/payments/7', { method: 'DELETE', headers: H });
  const afterDel = await g('/api/receivables');
  const post = await fetch('/api/payments', {
    method: 'POST',
    headers: H,
    body: JSON.stringify({
      payer: 'عم شعبان',
      amount: 120000,
      paid_on: '2026-10-05',
      method: 'cash',
      received_by: 'الحاج سيد عبد الرحمن',
      receivable_id: 15,
      note: 'دفعة من حساب بيعة أول طلعة',
    }),
  });
  const pj = await post.json();
  const recv = await g('/api/receivables');
  const ra = recv.receivables || recv;
  return JSON.stringify({
    delStatus: del.status,
    postStatus: post.status,
    postErr: pj.error || pj.message || null,
    beforeHands: before.cashHands,
    afterHands: pj.cashHands,
    recvNow: ra.map((x) => ({ id: x.id, who: x.who, total: x.total, paid: x.paid, left: x.amount })),
    payNow: (pj.payments || []).map((x) => ({ id: x.id, amount: x.amount, date: x.date, recv: x.receivableId, note: x.note, by: x.receivedBy })),
  });
})();
