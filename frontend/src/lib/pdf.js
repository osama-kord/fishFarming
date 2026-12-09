// ملف PDF من غير أي مكتبة خارجية.
// بنرسم التقرير على canvas بالمتصفح (عشان ده اللي بيوصل الحروف العربية صح وبيحط الأرقام في مكانها)،
// وبعدين بنلف كل صفحة صورة JPEG جوّه ملف PDF بنكتبه بإيدينا. دوسة واحدة = ملف بينزل على طول.

import { today } from './format'

const PT_W = 595.28 // عرض A4 بالنقط
const PT_H = 841.89
const SCALE = 2.08 // 1240×1754 بكسل للصفحة
const M = 34 // الهامش بالنقط
const FONT = 'Cairo, system-ui, sans-serif'

const money = (n) => {
  const v = Number(n)
  if (!isFinite(v)) return String(n ?? '')
  const r = Math.round(v * 100) / 100
  return r.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

// تواريخ السيرفر بتيجي 2026-03-01، وبنكتبها 01-03-2026 عشان تتقرا صح في اتجاه عربي
const LRI = '\u2066'
const PDI = '\u2069'
// التواريخ والأرقام المركبة بنحطها في عزل اتجاه LTR، وإلا العربي بيقلب ترتيبها
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
// التاريخ بيتكتب زي الشاشة: 9 ديسمبر 2026
const isoDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim())
  if (!m) return null
  const d = Number(m[3]), mo = Number(m[2])
  if (!d || !mo || mo > 12) return null
  return `${d} ${AR_MONTHS[mo - 1]} ${m[1]}`
}
const fixDate = (v) => {
  if (typeof v !== 'string') return v
  const d = isoDate(v)
  return d || v
}
const fixLtr = (v) => {
  if (typeof v !== 'string') return v
  const t = v.trim()
  if (/^\d{1,2}-\d{1,2}-\d{4}/.test(t) || /^\d{4}-\d{2}-\d{2}/.test(t) || /^\d{1,2}-\d{1,2}-\d{4} \d/.test(t)) return LRI + t + PDI
  return v
}
// أي رقم في الجدول يتكتب زي الشاشة بالظبط (فاصلة الآلاف)
const fixCell = (v) => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return money(v)
  const t = String(v).trim()
  const d = isoDate(t)
  if (d) return d
  if (/^-?\d+(\.\d+)?$/.test(t)) return money(Number(t))
  return v
}

const px = (pt) => Math.round(pt * SCALE)

function makeCanvas() {
  const c = document.createElement('canvas')
  c.width = px(PT_W)
  c.height = px(PT_H)
  const x = c.getContext('2d')
  x.direction = 'rtl'
  x.textBaseline = 'alphabetic'
  x.fillStyle = '#ffffff'
  x.fillRect(0, 0, c.width, c.height)
  return { c, x }
}

function drawHeader(x, doc, pageNo, pageCount) {
  const W = px(PT_W)
  const right = W - px(M)
  let y = px(M) + px(16)
  const farm = (doc.meta.find((m) => m[0] === 'المزرعة') || [])[1] || ''
  const owner = (doc.meta.find((m) => m[0] === 'صاحبها') || [])[1] || ''

  x.textAlign = 'right'
  x.fillStyle = '#0f3d2e'
  x.font = `700 ${px(16)}px ${FONT}`
  if (farm) {
    x.fillText(farm, right, y)
    y += px(19)
  }
  if (owner) {
    x.fillStyle = '#4b5a53'
    x.font = `400 ${px(10)}px ${FONT}`
    x.fillText(owner, right, y)
    y += px(15)
  }
  y += px(10)
  x.fillStyle = '#111827'
  x.font = `700 ${px(18)}px ${FONT}`
  x.fillText(doc.title, right, y)
  y += px(30)

  x.fillStyle = '#4b5a53'
  x.font = `400 ${px(10)}px ${FONT}`
  const pair = (label, value) => {
    x.direction = 'rtl'
    x.textAlign = 'right'
    x.fillText(label, right, y)
    const lw = x.measureText(label).width
    // القيمة عربي أو رقم: بنكتبها في سياق عربي زي باقي الورقة
    x.fillText(String(value), right - lw, y)
    y += px(16)
  }
  // الفترة في سطر واحد: «من 9 ديسمبر 2026 إلى 9 ديسمبر 2026»
  const metaMap = new Map(doc.meta.filter(([k, v]) => k !== 'المزرعة' && k !== 'صاحبها' && v))
  if (metaMap.has('من')) {
    const from = metaMap.get('من')
    const to = metaMap.get('إلى') || ''
    metaMap.delete('من'); metaMap.delete('إلى')
    metaMap.set('الفترة', to && to !== 'لسه شغالة' ? `من ${fixDate(from)} إلى ${fixDate(to)}` : `من ${fixDate(from)} — لسه شغالة`)
  }
  for (const [k, v] of metaMap) pair(`${k}: `, v)
  if (doc.printed_at) {
    // «09-12-2026 03:28» -> «9 ديسمبر 2026 — 03:28»
    const m = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}:\d{2})$/.exec(String(doc.printed_at).trim())
    const stamp = m ? `${Number(m[1])} ${AR_MONTHS[Number(m[2]) - 1]} ${m[3]} — ${m[4]}` : doc.printed_at
    pair('اتطبع: ', stamp)
  }
  y += px(4)
  x.strokeStyle = '#d8ded9'
  x.lineWidth = 1
  x.beginPath()
  x.moveTo(px(M), y)
  x.lineTo(right, y)
  x.stroke()
  if (pageCount > 1) {
    x.fillStyle = '#8a958f'
    x.font = `400 ${px(9)}px ${FONT}`
    x.textAlign = 'left'
    x.fillText(`صفحة ${pageNo} من ${pageCount}`, px(M), px(PT_H) - px(18))
    x.textAlign = 'right'
  }
  return y + px(16)
}

// عرض الأعمدة: بنقيس أوسع نص في كل عمود، وبنوزّع عرض الصفحة كله عليها
function colWidths(x, doc, avail) {
  const pad = px(7) * 2
  const weights = doc.columns.map((c, i) => {
    x.font = `700 ${px(10)}px ${FONT}`
    let w = x.measureText(String(c)).width
    x.font = `400 ${px(10)}px ${FONT}`
    for (const r of doc.rows) {
      const cell = String(fixCell(r[i]))
      const cw = x.measureText(cell).width
      if (cw > w) w = cw
    }
    return Math.max(w + pad, px(46))
  })
  const total = weights.reduce((a, b) => a + b, 0) || 1
  // الجدول بياخد عرض محتواه، وبيتقلّص بس لو المحتوى أوسع من الصفحة.
  // التمديد على عرض الصفحة كان بيسيب فراغ كبير بين العمودين.
  // الجدول بياخد عرض محتواه، وبنتقلّص بس لو المحتوى أوسع من الصفحة.
  // ولو المحتوى ضيق جداً، بنمدّه لحد 60% من عرض الصفحة عشان الورقة ما تبانش فاضية،
  // وبنسيب الباقي فراغ على الشمال (اتجاه عربي) فالأعمدة تفضل قريبة من بعض.
  const minW = avail * 0.6
  if (total < minW) return weights.map((w) => (w / total) * minW)
  if (total <= avail) return weights
  return weights.map((w) => (w / total) * avail)
}

function drawTablePages(doc) {
  const W = px(PT_W)
  const avail = W - px(M) * 2
  const probe = makeCanvas().x
  const widths = colWidths(probe, doc, avail)
  const short = doc.rows.length <= 12
  const rowH = short ? px(31) : px(23)
  const rowFont = short ? 11.5 : 10
  const headH = short ? px(30) : px(25)
  const bottom = px(PT_H) - px(M) - px(18)

  const pages = []
  let { c, x } = makeCanvas()
  let pageNo = 1
  let y = drawHeader(x, doc, pageNo, 1)

  const right = W - px(M)
  const tableW = widths.reduce((a, b) => a + b, 0)
  const left = right - tableW

  const drawHead = () => {
    x.fillStyle = '#eef2ef'
    x.fillRect(left, y, tableW, headH)
    x.fillStyle = '#111827'
    x.font = `700 ${px(short ? 11 : 10)}px ${FONT}`
    x.textAlign = 'right'
    let cx = right
    doc.columns.forEach((col, i) => {
      x.fillText(String(col), cx - px(7), y + headH / 2 + px(3.5))
      cx -= widths[i]
    })
    y += headH
  }

  const drawRow = (r) => {
    x.font = `400 ${px(rowFont)}px ${FONT}`
    x.fillStyle = '#1f2937'
    let cx = right
    r.forEach((cell, i) => {
      const txt = fixCell(cell)
      const ltr = /^[\d.,\-:\/ ]+$/.test(txt)
      x.textAlign = 'right'
      if (ltr) x.direction = 'ltr'
      x.fillText(txt, cx - px(7), y + rowH / 2 + px(3.5))
      if (ltr) x.direction = 'rtl'
      cx -= widths[i]
    })
    x.strokeStyle = '#e8ebe8'
    x.beginPath()
    x.moveTo(left, y + rowH)
    x.lineTo(right, y + rowH)
    x.stroke()
    y += rowH
  }

  const newPage = () => {
    pages.push(c)
    pageNo += 1
    const n = makeCanvas()
    c = n.c
    x = n.x
    y = drawHeader(x, doc, pageNo, 1)
    drawHead()
  }

  drawHead()
  for (const r of doc.rows) {
    if (y + rowH > bottom) newPage()
    drawRow(r)
  }

  if (doc.totals && doc.totals.length) {
    if (y + rowH * (doc.totals.length + 1) > bottom) newPage()
    y += px(6)
    x.strokeStyle = '#111827'
    x.beginPath()
    x.moveTo(left, y)
    x.lineTo(right, y)
    x.stroke()
    y += px(4)
    for (const [k, v] of doc.totals) {
      x.font = `700 ${px(11)}px ${FONT}`
      x.fillStyle = '#0f3d2e'
      x.textAlign = 'right'
      x.fillText(String(k), right, y + rowH / 2 + px(4))
      // المبلغ تحت عمود القيمة نفسه، مش بعيد عنه
      const valRight = right - (widths[0] || 0)
      x.fillText(money(v), Math.min(valRight - px(7), right - px(7)), y + rowH / 2 + px(4))
      x.strokeStyle = '#eef0ee'
      x.beginPath()
      x.moveTo(left, y + rowH)
      x.lineTo(right, y + rowH)
      x.stroke()
      y += rowH
    }
  }

  if (!doc.rows.length) {
    x.font = `400 ${px(11)}px ${FONT}`
    x.fillStyle = '#6b7280'
    x.textAlign = 'right'
    x.fillText('مفيش بيانات في التقرير ده', right, y + rowH)
  }
  pages.push(c)

  // ترقيم الصفحات بعد ما نعرف العدد
  if (pages.length > 1) {
    pages.forEach((cv, i) => {
      const cx2 = cv.getContext('2d')
      cx2.direction = 'rtl'
      cx2.fillStyle = '#8a958f'
      cx2.font = `400 ${px(9)}px ${FONT}`
      cx2.textAlign = 'left'
      cx2.fillText(`صفحة ${i + 1} من ${pages.length}`, px(M), px(PT_H) - px(18))
    })
  }
  return pages
}

function jpegBytes(canvas) {
  const url = canvas.toDataURL('image/jpeg', 0.82)
  const bin = atob(url.split(',')[1])
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// كاتب PDF صغير: كل صفحة فيها صورة واحدة بحجم الصفحة
function packPdf(canvases) {
  const enc = new TextEncoder()
  const chunks = []
  let len = 0
  const push = (b) => {
    const u = typeof b === 'string' ? enc.encode(b) : b
    chunks.push(u)
    len += u.length
  }
  const offsets = [0]
  const obj = (n, body, stream) => {
    offsets[n] = len
    push(`${n} 0 obj\n${body}\n`)
    if (stream) {
      push('stream\n')
      push(stream)
      push('\nendstream\n')
    }
    push('endobj\n')
  }

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  const n = canvases.length
  const kids = []
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`)
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${kids.join(' ')}] >>`)
  for (let i = 0; i < n; i++) {
    const pageNo = 3 + i * 3
    const contNo = pageNo + 1
    const imgNo = pageNo + 2
    const img = jpegBytes(canvases[i])
    obj(pageNo, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PT_W.toFixed(2)} ${PT_H.toFixed(2)}] /Resources << /XObject << /Im0 ${imgNo} 0 R >> >> /Contents ${contNo} 0 R >>`)
    const content = `q ${PT_W.toFixed(2)} 0 0 ${PT_H.toFixed(2)} 0 0 cm /Im0 Do Q`
    obj(contNo, `<< /Length ${content.length} >>`, content)
    obj(imgNo, `<< /Type /XObject /Subtype /Image /Width ${canvases[i].width} /Height ${canvases[i].height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>`, img)
  }
  const xrefAt = len
  const total = 3 + n * 3
  let xref = `xref\n0 ${total}\n0000000000 65535 f \n`
  for (let i = 1; i < total; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  push(xref)
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`)

  const out = new Uint8Array(len)
  let at = 0
  for (const ch of chunks) {
    out.set(ch, at)
    at += ch.length
  }
  return out
}

export async function makePdfBlob(doc) {
  if (document.fonts && document.fonts.ready) await document.fonts.ready
  const pages = drawTablePages(doc)
  return new Blob([packPdf(pages)], { type: 'application/pdf' })
}

export async function buildReportPdf(doc) {
  const blob = await makePdfBlob(doc)
  const stamp = today()
  const name = `aquapilot-${(doc.file || 'report').replace(/\.csv$/, '')}-${stamp}.pdf`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 8000)
  return name
}
