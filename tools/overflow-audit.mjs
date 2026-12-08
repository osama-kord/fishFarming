// حارس العرض: بيفتح كل شاشة على مقاس موبايل، في مقاسين للخط، وبيدوّر على أي عنصر أوسع من مكانه.
// الاستخدام: node overflow-audit.mjs 'home,ponds,log' [scale...] [--theme dark]
const BASE = process.env.BASE || 'http://127.0.0.1:5300'
const tabs = (process.argv[2] || 'home').split(',')
const scales = (process.argv[3] || '19,22').split(',')
const theme = process.env.THEME || 'dark'
const font = process.env.FONT || 'noto-kufi'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function audit(tabKey, scale) {
  const url = `${BASE}/?tab=${tabKey}`
  const t = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json()
  const ws = new WebSocket(t.webSocketDebuggerUrl)
  let seq = 0
  const pending = new Map()
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
  const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  await new Promise((r) => { ws.onopen = r })
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  const ls = `localStorage.setItem('ff_token','mock');localStorage.setItem('ff_theme','${theme}');localStorage.setItem('ff_font','${font}');localStorage.setItem('ff_scale','${scale === '22' ? 'large' : 'normal'}');`
  await send('Runtime.evaluate', { expression: `try{${ls}}catch(e){}` })
  await send('Page.reload')
  await sleep(3000)
  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const bad = []
      for (const el of document.querySelectorAll('main *, body > div *')) {
        const d = el.scrollWidth - el.clientWidth
        if (d > 2) {
          if (getComputedStyle(el).overflowX !== 'visible') continue // بيقص بنفسه (truncate) وده شغال صح
          const kids = [...el.children].filter((c) => c.scrollWidth - c.clientWidth > 2).length
          bad.push({ tag: el.tagName, cls: String(el.className).slice(0, 44), d, kids, txt: (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 34) })
        }
      }
      // الأعمق بس: العناصر اللي مفيش جواها عنصر طالع برضه
      const leaf = bad.filter((b) => b.kids === 0).sort((a, b) => b.d - a.d).slice(0, 3)
      return { n: bad.length, page: document.documentElement.scrollWidth + '/' + window.innerWidth, leaf }
    })()`,
    returnByValue: true,
  })
  await send('Page.close').catch(() => {})
  ws.close()
  return r.result?.result?.value || { n: -1, page: '?', leaf: [] }
}

for (const s of scales) {
  for (const tab of tabs) {
    try {
      const v = await audit(tab, s)
      const worst = (v.leaf || []).map((b) => `${b.tag}.${b.cls}+${b.d} «${b.txt}»`).join(' ; ')
      console.log(`${v.n === 0 ? 'ok  ' : 'BAD '} ${tab.padEnd(11)} ${s}px over=${String(v.n).padStart(2)} page=${v.page} ${worst}`)
    } catch (e) {
      console.log(`ERR  ${tab} ${s}px ${e.message}`)
    }
  }
}
