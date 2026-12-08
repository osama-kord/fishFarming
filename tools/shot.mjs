// بيصوّر صفحة من كروم بيفصل (CDP): يا إما الصورة اللي زر «شارك» بيطلعها،
// يا إما سكرين شوت للصفحة كلها. الاستخدام:
//   node shot.mjs <url> <out.png> [share|page] [width] [height]
import { writeFileSync } from 'node:fs'

const [, , url, out, mode = 'share', W = '390', H = '844'] = process.argv
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const tab = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
let seq = 0
const pending = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
}
const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await new Promise((r) => { ws.onopen = r })
await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 2, mobile: true })

let ready = false
for (let i = 0; i < 80; i += 1) {
  const r = await send('Runtime.evaluate', { expression: "document.documentElement.getAttribute('data-ready')", returnByValue: true })
  if (r.result?.result?.value === '1') { ready = true; break }
  await sleep(250)
}
if (!ready) { console.error('NOT READY'); process.exit(1) }

if (mode === 'share') {
  const r = await send('Runtime.evaluate', { expression: 'window.__png', returnByValue: true, awaitPromise: true })
  const val = r.result?.result?.value
  if (!val) { console.error('NO PNG: ' + JSON.stringify(r.result?.result || r).slice(0, 400)); process.exit(1) }
  writeFileSync(out, Buffer.from(val.split(',')[1], 'base64'))
  console.log('share png', out)
} else {
  const m = await send('Page.getLayoutMetrics')
  const cs = m.result.cssContentSize
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.ceil(cs.height), scale: 2 } })
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
  console.log('page png', out, Math.ceil(cs.width), 'x', Math.ceil(cs.height))
}
await send('Page.close').catch(() => {})
ws.close()
