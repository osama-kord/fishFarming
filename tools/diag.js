const t = localStorage.getItem('ff_token') || '';
const H = { Authorization: 'Bearer ' + t };
const d = await (await fetch('/api/bootstrap', { credentials: 'same-origin', headers: H })).json();
return {
  farm: d.farm,
  cycles: (d.cycles || []).map((c) => ({
    id: c.cycle.id, name: c.cycle.name, status: c.cycle.status, n: (c.entries || []).length,
    comm: (c.entries || []).filter((e) => String(e.title || '').indexOf('تجربة عمولة') >= 0)
      .map((e) => ({ id: e.id, title: e.title, amount: e.amount, commission: e.commission, commission_to: e.commission_to })),
  })),
};
