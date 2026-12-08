return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const r = await fetch('/api/bootstrap', { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' });
  const b = await r.json();
  return JSON.stringify(b.obligations.map((o) => ({ id: o.id, t: o.title, a: o.amount, paid: o.paid })));
})();
