// بيصوّر السجل في 4 حالات: الدورة الشغالة، كل الحركات، قايمة الدورات مفتوحة، ودورة قديمة مقفولة
import { writeFileSync } from 'node:fs'

const BASE = process.env.BASE || 'http://127.0.0.1:5300'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const t = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(BASE + '/?tab=log')}`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
let seq = 0
const pending = new Map()
const logs = []
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 160))
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + String(m.params.exceptionDetails.exception?.description || '').slice(0, 200))
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
}
const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await new Promise((r) => { ws.onopen = r })
await send('Runtime.enable')
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await send('Runtime.evaluate', { expression: "try{localStorage.setItem('ff_token','mock')}catch(e){}" })
await send('Page.reload')
await sleep(4200)
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value
const shot = async (name) => {
  const m = await send('Page.getLayoutMetrics')
  const cs = m.result.cssContentSize
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 2600), scale: 2 } })
  writeFileSync(`/downloads/fishfarm/print/${name}.png`, Buffer.from(s.result.data, 'base64'))
}
const state = async () => await ev(`(() => { const b = document.body; return { text: (b.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 560) } })()`)
const click = async (txt) => await ev(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === ${JSON.stringify(txt)}); if (b) b.click(); return !!b })()`)

console.log('A ' + JSON.stringify(await state()))
await shot('log-a-running')

await click('كل الحركات')
await sleep(600)
console.log('B ' + JSON.stringify(await state()))
await shot('log-b-all')

await click('الدورة الشغالة')
await sleep(400)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.includes('غيّر الدورة')); if (b) b.click(); return !!b })()`)
await sleep(500)
console.log('D ' + JSON.stringify(await state()))
await shot('log-d-picker')

const closed = await ev(`(() => {
  const rows = [...document.querySelectorAll('button')].filter((b) => /\\u0645\\u0646 .+ \\u0644\\u0640? /.test(b.innerText) || / لـ /.test(b.innerText))
  const c = rows[rows.length - 1]
  if (!c) return 'no-row'
  const txt = c.innerText.replace(/\\s+/g, ' ').trim()
  c.click()
  return txt
})()`)
await sleep(700)
console.log('C closed=' + closed + ' ' + JSON.stringify(await state()))
await shot('log-c-closed')
console.log('ERRS ' + JSON.stringify(logs.slice(0, 3)))
await send('Page.close').catch(() => {})
ws.close()
