return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const g = async (p) => (await fetch(p, { headers: H, cache: 'no-store' })).json();
  const mk = (amt) => fetch('/api/payments', {
    method: 'POST', headers: H,
    body: JSON.stringify({ payer: 'تست حد', amount: amt, paid_on: '2026-12-08', method: 'cash', received_by: 'الحاج سيد عبد الرحمن', receivable_id: 15, note: 'تست الحدود' }),
  });
  const over = await mk(46001);
  const overBody = await over.json();
  const exact = await mk(46000);
  const exactBody = await exact.json();
  const newId = (exactBody.payments || []).map((p) => p.id).sort((a, b) => b - a)[0];
  const recvAfterExact = (await g('/api/receivables')).receivables;
  let delStatus = null;
  if (exact.status === 201 && newId) {
    delStatus = (await fetch('/api/payments/' + newId, { method: 'DELETE', headers: H })).status;
  }
  const recvFinal = (await g('/api/receivables')).receivables;
  const hands = (await g('/api/payments')).cashHands;
  return JSON.stringify({
    overStatus: over.status, overMsg: overBody.error || overBody.message || null,
    exactStatus: exact.status, exactErr: exactBody.error || null,
    recvAfterExact: recvAfterExact.map((x) => ({ id: x.id, paid: x.paid, left: x.amount })),
    delStatus,
    recvFinal: recvFinal.map((x) => ({ id: x.id, paid: x.paid, left: x.amount })),
    hands,
  });
})();
