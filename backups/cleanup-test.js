return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  const g = async (p) => (await fetch(p, { headers: H, cache: 'no-store' })).json();
  const pays = (await g('/api/payments')).payments || [];
  const stray = pays.filter((p) => (p.note || '') === 'تست الحدود');
  const deleted = [];
  for (const p of stray) {
    const r = await fetch('/api/payments/' + p.id, { method: 'DELETE', headers: H });
    deleted.push({ id: p.id, amount: p.amount, status: r.status });
  }
  const recv = (await g('/api/receivables')).receivables;
  const hands = (await g('/api/payments')).cashHands;
  return JSON.stringify({ deleted, recv: recv.map((x) => ({ id: x.id, total: x.total, paid: x.paid, left: x.amount })), hands });
})();
