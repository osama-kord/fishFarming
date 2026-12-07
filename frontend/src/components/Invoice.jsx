import { createPortal } from 'react-dom'
import { useMemo, useRef, useState } from 'react'
import { arDate, money } from '../lib/format'

// الفاتورة: الورقة اللي بيسلمها لصاحب العربية. نفس الأرقام اللي على الشاشة، بس بشكل ورقة
// يفهمها اللي واقف جنب العربية. ومفيش بعت من التطبيق: هو اللي يفتح الواتس ويبعت، أو يشارك الصورة.

const num = (n) => Number(n || 0).toLocaleString('en-US')
const plain = (n) => {
  const v = Number(n || 0)
  return Number.isInteger(v) ? num(v) : v.toLocaleString('en-US', { maximumFractionDigits: 1 })
}
const priceText = (l) => {
  if (l.price === null || l.price === undefined) return '—'
  return `${plain(l.price)}/${l.priceBasis === 'box' ? 'بوكسة' : 'كجم'}`
}

export function invoiceText(day, truck, farm) {
  const rows = (truck.lines || []).map((l) => {
    const item = `${l.grade}${l.species ? ` ${l.species}` : ''}`
    const price = l.price === null || l.price === undefined ? '' : ` × ${plain(l.price)}/${l.priceBasis === 'box' ? 'بوكسة' : 'كجم'}`
    return `• ${item}: ${plain(l.boxes)} بوكسة · ${plain(l.kg)} كجم${price}${l.amount !== null && l.amount !== undefined ? ` = ${money(l.amount)} جنيه` : ''}`
  })
  const head = [
    `فاتورة طلعة — ${farm?.name || ''}`,
    `${arDate(day.date)} · ${day.pond}`,
    `صاحب العربية: ${truck.owner}${truck.phone ? ` · ${truck.phone}` : ''}`,
    '',
  ]
  const total = [``, `الإجمالي: ${plain(truck.boxes)} بوكسة · ${plain(truck.kg)} كجم · ${money(truck.amount)} جنيه`]
  return [...head, ...rows, ...total].join('\n')
}

// صورة الفاتورة: بترسم على كانفس عشان تطلع صورة نضيفة تتبعت في الواتس، مش سكرين شوت.
function drawInvoice(canvas, day, truck, farm) {
  const W = 760
  const pad = 40
  const rows = truck.lines || []
  const rowH = 42
  const tableTop = 232
  const totalY = tableTop + rows.length * rowH + 34
  const H = totalY + 150

  const scale = 2
  canvas.width = W * scale
  canvas.height = H * scale
  const x = canvas.getContext('2d')
  x.scale(scale, scale)
  x.fillStyle = '#ffffff'
  x.fillRect(0, 0, W, H)
  x.direction = 'rtl'
  x.textAlign = 'right'
  x.textBaseline = 'alphabetic'

  const ink = '#1c2b2a'
  const soft = '#5b6b69'
  const line = '#d9ded9'
  const family = 'system-ui, "Segoe UI", Tahoma, Arial, sans-serif'

  // ترويسة
  x.fillStyle = ink
  x.font = `bold 30px ${family}`
  x.fillText(farm?.name || 'المزرعة', W - pad, 58)
  x.fillStyle = soft
  x.font = `15px ${family}`
  x.fillText(farm?.place || '', W - pad, 82)

  x.fillStyle = ink
  x.textAlign = 'left'
  x.font = `bold 20px ${family}`
  x.fillText('فاتورة طلعة', pad, 54)
  x.fillStyle = soft
  x.font = `15px ${family}`
  x.fillText(`${arDate(day.date)} · ${day.pond}`, pad, 80)

  x.strokeStyle = ink
  x.lineWidth = 2
  x.beginPath(); x.moveTo(pad, 104); x.lineTo(W - pad, 104); x.stroke()

  // صاحب العربية
  x.textAlign = 'right'
  x.fillStyle = ink
  x.font = `bold 17px ${family}`
  x.fillText(`صاحب العربية: ${truck.owner}`, W - pad, 142)
  if (truck.phone) {
    x.fillStyle = soft
    x.font = `15px ${family}`
    x.fillText(truck.phone, W - pad, 166)
  }
  x.fillStyle = soft
  x.font = `14px ${family}`
  const kindLine = truck.kind === 'barrel'
    ? `${plain(truck.barrels)} برميل × ${plain(truck.boxesPerBarrel)} بوكسة`
    : (truck.ice ? 'تلاجة بتلج' : 'تلاجة')
  x.fillText(kindLine, pad, 142)

  // رأس الجدول
  const colSpecies = W - pad
  const colBoxes = 505
  const colKg = 405
  const colPrice = 290
  const colAmount = 120
  x.fillStyle = '#f2f4f1'
  x.fillRect(pad, tableTop - 28, W - pad * 2, 34)
  x.fillStyle = soft
  x.font = `bold 14px ${family}`
  x.textAlign = 'right'
  x.fillText('الصنف والدرجة', colSpecies, tableTop - 6)
  x.fillText('بوكسة', colBoxes, tableTop - 6)
  x.fillText('كجم', colKg, tableTop - 6)
  x.fillText('السعر', colPrice, tableTop - 6)
  x.fillText('المبلغ', colAmount, tableTop - 6)

  // السطور
  let y = tableTop + 26
  x.font = `15px ${family}`
  for (const l of rows) {
    x.fillStyle = ink
    x.fillText(`${l.grade}${l.species ? ` · ${l.species}` : ''}`, colSpecies, y)
    x.fillText(plain(l.boxes), colBoxes, y)
    x.fillText(plain(l.kg), colKg, y)
    x.fillStyle = soft
    x.fillText(priceText(l), colPrice, y)
    x.fillStyle = ink
    x.fillText(l.amount === null || l.amount === undefined ? '—' : plain(l.amount), colAmount, y)
    x.strokeStyle = line
    x.lineWidth = 1
    x.beginPath(); x.moveTo(pad, y + 12); x.lineTo(W - pad, y + 12); x.stroke()
    y += rowH
  }

  // الإجمالي
  x.strokeStyle = ink
  x.lineWidth = 2
  x.beginPath(); x.moveTo(pad, totalY - 18); x.lineTo(W - pad, totalY - 18); x.stroke()
  x.fillStyle = ink
  x.font = `bold 19px ${family}`
  x.textAlign = 'right'
  x.fillText('الإجمالي', colSpecies, totalY + 14)
  x.fillText(`${plain(truck.boxes)} بوكسة`, colBoxes + 40, totalY + 14)
  x.fillText(`${plain(truck.kg)} كجم`, colKg, totalY + 14)
  x.font = `bold 20px ${family}`
  x.fillText(`${plain(truck.amount)} جنيه`, colAmount, totalY + 14)

  // التوقيع في الآخر
  x.fillStyle = soft
  x.font = `14px ${family}`
  x.fillText(`${farm?.name || ''} · طلعة ${arDate(day.date)}`, W - pad, H - 42)
  x.textAlign = 'left'
  x.fillText(truck.paid ? 'مدفوعة' : 'عليها حساب', pad, H - 42)
}

export default function InvoiceOverlay({ day, truck, farm, onClose }) {
  const canvasRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const text = useMemo(() => invoiceText(day, truck, farm), [day, truck, farm])
  const wa = truck.phone
    ? `https://wa.me/${String(truck.phone).replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`

  const share = async () => {
    setBusy(true)
    try {
      const canvas = canvasRef.current
      drawInvoice(canvas, day, truck, farm)
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'))
      const file = new File([blob], `فاتورة-${day.date}.png`, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: `فاتورة ${truck.owner}` })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `فاتورة-${day.date}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
      }
    } catch (e) {
      if (e && e.name !== 'AbortError') console.warn('share failed', e)
    }
    setBusy(false)
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col bg-black/50 p-0 sm:items-center sm:justify-center sm:p-4" onClick={onClose}>
      <div className="mt-auto flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-surface p-4 shadow-2xl sm:mt-0 sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <div className="flex items-baseline justify-between">
          <h3 className="text-[16px] font-extrabold">فاتورة {truck.owner}</h3>
          <button type="button" onClick={onClose} className="text-[12px] font-bold text-ink-3">اقفل</button>
        </div>

        {/* الورقة نفسها: اللي هيتشاف على الشاشة هو اللي هيتطبع */}
        <div className="mt-3 rounded-2xl border border-line-2 bg-white p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold">{farm?.name}</p>
              <p className="mt-0.5 text-[10.5px] font-semibold text-ink-3">{farm?.place}</p>
            </div>
            <div className="text-end">
              <p className="text-[12.5px] font-extrabold">فاتورة طلعة</p>
              <p className="mt-0.5 text-[10.5px] font-semibold text-ink-3">{arDate(day.date)} · {day.pond}</p>
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between border-y border-line-2 py-1.5">
            <p className="text-[12px] font-extrabold">{truck.owner}</p>
            <p className="text-[10.5px] font-semibold text-ink-3">
              {truck.kind === 'barrel' ? `${plain(truck.barrels)} برميل × ${plain(truck.boxesPerBarrel)}` : (truck.ice ? 'تلاجة بتلج' : 'تلاجة')}
              {truck.phone ? ` · ${truck.phone}` : ''}
            </p>
          </div>
          <div className="mt-1.5 grid gap-1">
            <div className="flex items-center justify-between text-[10px] font-bold text-ink-3">
              <span>الصنف والدرجة</span>
              <span className="flex gap-2"><span>بوكسة</span><span>كجم</span><span>السعر</span><span>المبلغ</span></span>
            </div>
            {(truck.lines || []).map((l) => (
              <div key={l.id} className="flex items-center justify-between text-[11px] font-semibold">
                <span className="min-w-0">{l.grade}{l.species ? ` · ${l.species}` : ''}</span>
                <span className="flex shrink-0 gap-2 tabular-nums">
                  <span>{plain(l.boxes)}</span>
                  <span>{plain(l.kg)}</span>
                  <span className="text-ink-3">{priceText(l)}</span>
                  <span className="font-extrabold">{l.amount === null || l.amount === undefined ? '—' : plain(l.amount)}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-baseline justify-between border-t border-ink pt-1.5">
            <p className="text-[12px] font-extrabold">الإجمالي</p>
            <p className="text-[13px] font-extrabold">
              {plain(truck.boxes)} بوكسة · {plain(truck.kg)} كجم · {money(truck.amount)} جنيه
            </p>
          </div>
          <p className="mt-2 text-[10px] font-semibold text-ink-3">{farm?.name} · {truck.paid ? 'مدفوعة' : 'عليها حساب'}</p>
        </div>

        <div className="mt-3 grid gap-2">
          <a href={wa} target="_blank" rel="noreferrer"
            className="min-h-11 rounded-xl bg-deep text-center text-[13px] font-extrabold leading-[2.75rem] text-white">
            ابعت الفاتورة على واتساب
          </a>
          <button type="button" onClick={share} disabled={busy}
            className="min-h-11 rounded-xl border border-line text-[13px] font-extrabold text-ink-2 disabled:opacity-60">
            {busy ? '…' : 'شارك صورة الفاتورة'}
          </button>
          <p className="text-[10.5px] font-semibold leading-5 text-ink-3">
            الاتنين بيفتحوا موبايلك وانت اللي بتبعت. التطبيق ما بيبعتش لحد لوحده.
          </p>
        </div>

        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      </div>
    </div>,
    document.body,
  )
}
