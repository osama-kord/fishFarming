return await (async () => {
  const tok = localStorage.getItem('ff_token');
  const eps = ['bootstrap','payments','receivables','payables','handovers','feed','water','workers','machines','incidents','dryings','harvests','grades','power','partner','water-turns','users','me'];
  const out = { taken_at: new Date().toISOString(), url: location.href, data: {} };
  for (const e of eps) {
    try {
      const r = await fetch('/api/' + e, { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' });
      out.data[e] = await r.json();
    } catch (err) {
      out.data[e] = { error: String(err) };
    }
  }
  return JSON.stringify(out);
})();
