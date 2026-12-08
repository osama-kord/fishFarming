// معاينة الأوراق اللي بتتطبع: نفس الكومبوننت ونفس الأرقام من باك-أب مزرعة الديمو.
// ?doc=invoice|receipt|note|statement|close & ?theme=light|dark & ?fs=19
import { createRoot } from 'react-dom/client'
import './index.css'
import InvoiceOverlay from './components/Invoice'
import ReceiptOverlay from './components/Receipt'
import { DeliveryNote, BuyerStatement } from './screens/Papers'
import CycleClose from './screens/CycleClose'
import { bootstrap } from './lib/api'
import { renderSheet } from './lib/share'

const P = new URLSearchParams(location.search)
const doc = P.get('doc') || 'invoice'
const theme = P.get('theme') || 'light'
document.documentElement.classList.toggle('dark', theme === 'dark')
document.documentElement.setAttribute('data-fs', P.get('fs') || '19')

const blank = () => {}

async function main() {
  const dump = await (await fetch('/harness-data.json')).json()
  const raw = dump.data || dump
  const real = window.fetch
  window.fetch = async (url, opts) => {
    const u = String(url)
    if (u.endsWith('/bootstrap')) return new Response(JSON.stringify(raw.bootstrap), { status: 200, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/me')) return new Response(JSON.stringify(raw.me), { status: 200, headers: { 'content-type': 'application/json' } })
    return real(url, opts)
  }
  const d = await bootstrap({ force: true })
  const farm = d.farm
  const sale = (d.entries || []).find((e) => e.kind === 'sale')
  const byBuyer = new Map()
  for (const e of d.entries || []) {
    if (e.kind !== 'sale') continue
    const who = (e.party || '').trim() || 'من غير اسم'
    if (!byBuyer.has(who)) byBuyer.set(who, [])
    byBuyer.get(who).push(e)
  }
  const [who, list] = [...byBuyer.entries()].sort((a, b) => b[1].length - a[1].length)[0] || ['من غير اسم', []]
  const buyer = {
    who, list,
    kg: list.reduce((s, e) => s + (Number(e.kg) || 0), 0),
    amount: list.reduce((s, e) => s + (Number(e.amount) || 0), 0),
    credit: list.reduce((s, e) => s + (Number(e.debtLeft ?? e.amount) || 0), 0),
  }
  const harvest = (raw.bootstrap.harvests || [])[0]
  const truck = harvest && harvest.trucks && harvest.trucks[0]
  const pay = ((raw.payments && raw.payments.payments) || [])[0]

  let node = null
  if (doc === 'invoice') node = <InvoiceOverlay day={harvest} truck={truck} farm={farm} onClose={blank} />
  else if (doc === 'receipt') node = <ReceiptOverlay doc={{ kind: 'payment', ...pay }} farm={farm} onClose={blank} />
  else if (doc === 'note') node = <DeliveryNote sale={sale} farm={farm} onBack={blank} />
  else if (doc === 'statement') node = <BuyerStatement buyer={buyer} farm={farm} onOpen={blank} onBack={blank} />
  else node = <CycleClose onTab={blank} />

  const root = createRoot(document.getElementById('root'))
  root.render(node)
  await new Promise((r) => setTimeout(r, 900))

  const sheet = document.querySelector('.print-sheet') || document.querySelector('.print-doc')
  if (P.get('bare') === '1' && sheet) {
    const wrap = document.createElement('div')
    wrap.style.cssText = 'background:#fff;margin:0;padding:0;width:390px'
    document.body.innerHTML = ''
    document.body.style.cssText = 'margin:0;background:#fff'
    wrap.appendChild(sheet)
    document.body.appendChild(wrap)
  }
  if (P.get('probe') === '1' && sheet) {
    const url = await renderSheet(sheet)
    const box = document.createElement('div')
    box.style.cssText = 'font:14px monospace;padding:6px;direction:ltr'
    const img = new Image()
    img.src = url
    await img.decode()
    box.textContent = `PNG ${img.naturalWidth}x${img.naturalHeight} bytes=${Math.round(url.length * 0.75)}`
    window.__png = url
  }
  document.documentElement.setAttribute('data-ready', '1')
  document.title = 'H' + document.documentElement.scrollHeight
}

main().catch((e) => {
  document.title = "ERR " + String(e && (e.message || e))
  createRoot(document.getElementById('root')).render(
    <pre style={{ padding: 12, font: '13px monospace', color: '#900', whiteSpace: 'pre-wrap' }}>
      {String(e && (e.stack || e.message || e))}
    </pre>,
  )
})
