// مسح سريع لكل تبويب على البيلد المحلي: بيفتح الشاشة، بيقرا النص، بيجمع أخطاء الكونسول،
// وبيصوّر الشاشات اللي فيها مشكلة (أو اللي تتطلب صورة).
import { writeFileSync } from 'node:fs'

const BASE = process.env.BASE || 'http://127.0.0.1:5300'
const TABS = (process.argv[2] || 'home,ponds,log,money,cash,dues,farmexp,breakeven,partner,harvest,prices,papers,dryings,feed,suppliers,lists,machines,workers,water,incidents,users,settings,reports,close').split(',')
const SHOT = (process.argv[3] || '').split(',').filter(Boolean)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function run(tabKey) {
  const url = `${BASE}/?tab=${tabKey}`
  const t = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json()
  const ws = new WebSocket(t.webSocketDebuggerUrl)
  let seq = 0
  const pending = new Map()
  const logs = []
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      logs.push(m.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 160))
    }
    if (m.method === 'Runtime.exceptionThrown') {
      logs.push('EXC ' + String(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 200))
    }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  }
  const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  await new Promise((r) => { ws.onopen = r })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await send('Runtime.evaluate', { expression: "try{localStorage.setItem('ff_token','mock');" + (process.env.LS || '') + "}catch(e){}" })
  await send('Page.reload')
  await sleep(4200)
  const info = await send('Runtime.evaluate', {
    expression: `(() => { const b = document.body; return { text: (b.innerText || '').replace(/\\s+/g, ' ').trim(), h: document.documentElement.scrollHeight, url: location.href } })()`,
    returnByValue: true,
  })
  const val = info.result?.result?.value || {}
  const text = val.text || ''
  const shotWanted = SHOT.includes(tabKey)
  if (shotWanted) {
    const m = await send('Page.getLayoutMetrics')
    const cs = m.result.cssContentSize
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 2600), scale: 2 } })
    writeFileSync(`/downloads/fishfarm/print/smoke-${tabKey}.png`, Buffer.from(shot.result.data, 'base64'))
  }
  await send('Page.close').catch(() => {})
  ws.close()
  return { tabKey, len: text.length, head: text.slice(0, 90), errs: logs.slice(0, 3), shot: shotWanted }
}

const out = []
for (const t of TABS) {
  try { out.push(await run(t)) } catch (e) { out.push({ tabKey: t, len: -1, head: 'FAILED ' + e.message, errs: [], shot: false }) }
}
for (const r of out) {
  console.log(`${r.len < 40 ? 'BAD ' : 'ok  '} ${r.tabKey.padEnd(11)} len=${String(r.len).padStart(5)} ${r.shot ? 'shot' : ''} ${r.errs.length ? '| ' + r.errs.join(' || ') : ''} | ${r.head}`)
}
