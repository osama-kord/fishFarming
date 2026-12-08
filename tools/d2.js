const t = localStorage.getItem('ff_token') || '';
const d = await (await fetch('/api/bootstrap', { credentials: 'same-origin', headers: { Authorization: 'Bearer ' + t } })).json();
return { farmId: d.farm && d.farm.id, farmName: d.farm && d.farm.name, cycles: (d.cycles || []).map(function (c) { return c.cycle.id + ':' + c.cycle.name + ':' + c.cycle.status + ':' + (c.entries || []).length; }) };
