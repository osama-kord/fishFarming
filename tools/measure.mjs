// بيقيس أي عنصر في الشاشة أوسع من مكانه (تمرير أفقي) على مقاس الموبايل
import { writeFileSync } from 'node:fs'

const tab = process.argv[2] || 'home'
const LS = process.env.LS || "localStorage.setItem('ff_theme','dark');localStorage.setItem('ff_scale','large');localStorage.setItem('ff_font','noto-kufi');"
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const url = `http://127.0.0.1:5300/?tab=${tab}`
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
await send('Runtime.evaluate', { expression: `try{localStorage.setItem('ff_token','mock');${LS}}catch(e){}` })
await send('Page.reload')
await sleep(4500)
const r = await send('Runtime.evaluate', {
  expression: `(() => {
    const out = []
    const doc = document.documentElement
    out.push('page scrollWidth=' + doc.scrollWidth + ' innerWidth=' + window.innerWidth)
    for (const el of document.querySelectorAll('body *')) {
      if (el.scrollWidth - el.clientWidth > 2) {
        const txt = (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 50)
        out.push(el.tagName + '.' + String(el.className).slice(0, 60) + ' | sw=' + el.scrollWidth + ' cw=' + el.clientWidth + ' | ' + txt)
      }
    }
    return out.slice(0, 14).join('\\n')
  })()`,
  returnByValue: true,
})
console.log(r.result?.result?.value || 'no result')
const m = await send('Page.getLayoutMetrics')
const cs = m.result.cssContentSize
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 1200), scale: 2 } })
writeFileSync(`/downloads/fishfarm/print/measure-${tab}.png`, Buffer.from(shot.result.data, 'base64'))
await send('Page.close').catch(() => {})
ws.close()
