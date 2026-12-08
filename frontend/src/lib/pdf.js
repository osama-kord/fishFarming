// ملف PDF من غير أي مكتبة خارجية.
// بنرسم التقرير على canvas بالمتصفح (عشان ده اللي بيوصل الحروف العربية صح وبيحط الأرقام في مكانها)،
// وبعدين بنلف كل صفحة صورة JPEG جوّه ملف PDF بنكتبه بإيدينا. دوسة واحدة = ملف بينزل على طول.

const PT_W = 595.28 // عرض A4 بالنقط
const PT_H = 841.89
const SCALE = 2.2 // بكسل لكل نقطة: كل ما زاد يبقى أوضح
const M = 40 * SCALE // الهامش
const FONT = 'Cairo, system-ui, sans-serif'

const money = (n) => {
  const v = Number(n)
  if (!isFinite(v)) return String(n ?? '')
  const r = Math.round(v * 100) / 100
  return r.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

const isNum = (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) && !/[^\d.,\-%\s]/.test(v))

function makeCanvas() {
  const c = document.createElement('canvas')
  c.width = Math.round(PT_W * SCALE)
  c.height = Math.round(PT_H * SCALE)
  const x = c.getContext('2d')
  x.direction = 'rtl'
  x.textBaseline = 'middle'
  x.fillStyle = '#ffffff'
  x.fillRect(0, 0, c.width, c.height)
  return { c, x }
}

function drawHeader(x, doc) {
  const W = Math.round(PT_W * SCALE)
  let y = M
  x.textAlign = 'right'
  x.fillStyle = '#0f3d2e'
  x.font = `700 ${Math.round(15 * SCALE)}px ${FONT}`
  const farm = (doc.meta.find((m) => m[0] === 'المزرعة') || [])[1] || ''
  x.fillText(farm, W - M, y + 8 * SCALE)
  y += 22 * SCALE
  const owner = (doc.meta.find((m) => m[0] === 'صاحبها') || [])[1] || ''
  if (owner) {
    x.fillStyle = '#4b5a53'
    x.font = `400 ${Math.round(9.5 * SCALE)}px ${FONT}`
    x.fillText(owner, W - M, y)
    y += 16 * SCALE
  }
  // اسم التقرير
  x.fillStyle = '#111827'
  x.font = `700 ${Math.round(17 * SCALE)}px ${FONT}`
  x.fillText(doc.title, W - M, y + 6 * SCALE)
  y += 26 * SCALE
  // سطر التفاصيل: الدورة/الفترة/تاريخ الطباعة
  x.fillStyle = '#4b5a53'
  x.font = `400 ${Math.round(9 * SCALE)}px ${FONT}`
  const bits = []
  for (const [k, v] of doc.meta) if (k !== 'المزرعة' && k !== 'صاحبها' && v) bits.push(`${k}: ${v}`)
  if (doc.printed_at) bits.push(`اتطبع: ${doc.printed_at}`)
  for (const bit of bits) {
    x.fillText(bit, W - M, y)
    y += 13 * SCALE
  }
  y += 6 * SCALE
  x.strokeStyle = '#d8ded9'
  x.lineWidth = 1
  x.beginPath()
  x.moveTo(M, y)
  x.lineTo(W - M, y)
  x.stroke()
  return y + 12 * SCALE
}

function wrap(x, text, maxW) {
  const words = String(text).split(' ')
  const out = []
  let line = ''
  for (const w of words) {
    const t = line ? line + ' ' + w : w
    if (x.measureText(t).width > maxW && line) {
      out.push(line)
      line = w
    } else line = t
  }
  if (line) out.push(line)
  return out
}

// عرض الأعمدة: بنقيس أوسع نص في كل عمود ونوزّع العرض المتاح بالنسبة
function colWidths(x, doc, avail) {
  const pad = 5 * SCALE
  const weights = doc.columns.map((c, i) => {
    x.font = `700 ${Math.round(9 * SCALE)}px ${FONT}`
    let w = x.measureText(String(c)).width
    x.font = `400 ${Math.round(9 * SCALE)}px ${FONT}`
    for (const r of doc.rows) {
      const cell = r[i] === null || r[i] === undefined ? '' : String(r[i])
      const cw = x.measureText(cell).width
      if (cw > w) w = cw
    }
    return w + pad * 2
  })
  const total = weights.reduce((a, b) => a + b, 0) || 1
  // بنكبّر بس لما الكلام مش داخل، ومش بنمدد الأعمدة على الفاضي
  const k = total > avail ? avail / total : 1
  return weights.map((w) => w * k)
}

function drawTablePages(doc) {
  const pages = []
  let { c, x } = makeCanvas()
  const W = Math.round(PT_W * SCALE)
  const full = W - 2 * M
  const widths = colWidths(x, doc, full)
  const avail = widths.reduce((a, b) => a + b, 0)
  const rowH = 20 * SCALE
  const headH = 22 * SCALE
  let y = drawHeader(x, doc)

  const drawHead = () => {
    x.fillStyle = '#eef2ef'
    x.fillRect(M, y, avail, headH)
    x.fillStyle = '#111827'
    x.font = `700 ${Math.round(9.5 * SCALE)}px ${FONT}`
    x.textAlign = 'right'
    let cx = W - M
    doc.columns.forEach((col, i) => {
      x.fillText(String(col), cx - 5 * SCALE, y + headH / 2)
      cx -= widths[i]
    })
    y += headH
  }

  const drawRow = (r, bold) => {
    x.font = `${bold ? 700 : 400} ${Math.round(9 * SCALE)}px ${FONT}`
    x.fillStyle = '#1f2937'
    let cx = W - M
    r.forEach((cell, i) => {
      const txt = cell === null || cell === undefined ? '' : String(cell)
      x.textAlign = 'right'
      x.fillText(txt, cx - 5 * SCALE, y + rowH / 2)
      cx -= widths[i]
    })
    x.strokeStyle = '#eef0ee'
    x.beginPath()
    x.moveTo(M, y + rowH)
    x.lineTo(W - M, y + rowH)
    x.stroke()
    y += rowH
  }

  drawHead()
  const bottom = Math.round(PT_H * SCALE) - M - 30 * SCALE
  for (const r of doc.rows) {
    if (y + rowH > bottom) {
      pages.push(c)
      const n = makeCanvas()
      c = n.c
      x = n.x
      y = drawHeader(x, doc)
      drawHead()
    }
    drawRow(r)
  }

  // الإجماليات
  if (doc.totals && doc.totals.length) {
    if (y + rowH * (doc.totals.length + 1) > bottom) {
      pages.push(c)
      const n = makeCanvas()
      c = n.c
      x = n.x
      y = drawHeader(x, doc)
      drawHead()
    }
    y += 6 * SCALE
    x.strokeStyle = '#111827'
    x.beginPath()
    x.moveTo(M, y)
    x.lineTo(W - M, y)
    x.stroke()
    y += 4 * SCALE
    for (const [k, v] of doc.totals) {
      x.font = `700 ${Math.round(10 * SCALE)}px ${FONT}`
      x.fillStyle = '#0f3d2e'
      x.textAlign = 'right'
      x.fillText(String(k), W - M, y + rowH / 2)
      x.textAlign = 'left'
      x.fillText(money(v), M, y + rowH / 2)
      y += rowH
    }
  }

  // لو مفيش سطور خالص
  if (!doc.rows.length) {
    x.font = `400 ${Math.round(10 * SCALE)}px ${FONT}`
    x.fillStyle = '#6b7280'
    x.textAlign = 'right'
    x.fillText('مفيش بيانات في التقرير ده', W - M, y + rowH)
  }
  pages.push(c)
  return pages
}

function jpegBytes(canvas) {
  const url = canvas.toDataURL('image/jpeg', 0.9)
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

export async function buildReportPdf(doc) {
  if (document.fonts && document.fonts.ready) await document.fonts.ready
  const pages = drawTablePages(doc)
  const bytes = packPdf(pages)
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const stamp = new Date().toISOString().slice(0, 10)
  const name = `aquapilot-${(doc.file || 'report').replace(/\.csv$/, '')}-${stamp}.pdf`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 6000)
  return name
}
