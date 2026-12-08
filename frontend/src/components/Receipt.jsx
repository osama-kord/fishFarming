import { createPortal } from 'react-dom'
import { printOverlay } from './ui'
import { useMemo, useRef, useState } from 'react'
import { arDate, money } from '../lib/format'

// الوصل: ورقة الفلوس. كل دفعة وكل تسليم ليه ورقه، عشان اللي استلم يبقى معاه حجة
// واللي سلّم يبقى معاه حجة. مفيش بعت من التطبيق: هو اللي يفتح الواتس أو يشارك الصورة.

const num = (n) => Number(n || 0).toLocaleString('en-US')
export const METHOD_LABEL = { cash: 'نقدي', wallet: 'فودافون كاش', bank: 'تحويل بنكي', other: 'غير كده' }
const methodLabel = (m) => METHOD_LABEL[m] || 'نقدي'

export function paymentText(p, farm) {
  return [
    `وصل استلام — ${farm?.name || ''}`,
    arDate(p.date),
    `استلمت من: ${p.payer}`,
    `المبلغ: ${money(p.amount)} جنيه`,
    `طريقة الدفع: ${methodLabel(p.method)}`,
    `المستلم: ${p.receivedBy}`,
    p.note ? `ملاحظة: ${p.note}` : '',
  ].filter(Boolean).join('\n')
}

export function handoverText(h, farm) {
  return [
    `وصل تسليم — ${farm?.name || ''}`,
    arDate(h.date),
    `سلّم: ${h.from}`,
    `استلم: ${h.to}`,
    `المبلغ: ${money(h.amount)} جنيه`,
    h.note ? `ملاحظة: ${h.note}` : '',
  ].filter(Boolean).join('\n')
}

// الرسم على كانفس: اللي بيتبعت في الواتس صورة نضيفة، مش سكرين شوت.
function drawReceipt(canvas, title, amount, rows, farm, footNote) {
  const W = 780
  const pad = 44
  const H = 470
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
  const fam = 'system-ui, "Segoe UI", Tahoma, Arial, sans-serif'

  // ترويسة: اسم المزرعة يمين، ونوع الورقة شمال
  x.fillStyle = ink
  x.font = `800 24px ${fam}`
  x.textAlign = 'right'
  x.fillText(farm?.name || '', W - pad, pad + 24)
  x.fillStyle = soft
  x.font = `600 14px ${fam}`
  if (farm?.place) x.fillText(farm.place, W - pad, pad + 46)

  x.textAlign = 'left'
  x.fillStyle = ink
  x.font = `800 22px ${fam}`
  x.fillText(title, pad, pad + 24)
  x.fillStyle = soft
  x.font = `600 14px ${fam}`
  x.fillText(arDate(rows.date), pad, pad + 46)

  let y = pad + 78
  x.strokeStyle = line
  x.lineWidth = 1
  x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke()
  y += 30

  // المبلغ في نص الورقة، أكبر حاجة فيها
  x.textAlign = 'center'
  x.fillStyle = soft
  x.font = `700 15px ${fam}`
  x.fillText('المبلغ', W / 2, y)
  y += 44
  x.fillStyle = ink
  x.font = `800 46px ${fam}`
  x.fillText(`${num(amount)} جنيه`, W / 2, y)
  y += 34
  x.strokeStyle = line
  x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke()
  y += 34

  // السطور: اللي استلم من مين، ومين استلم، وبإيه
  for (const [label, value] of rows.items) {
    if (!value) continue
    x.textAlign = 'right'
    x.fillStyle = soft
    x.font = `600 15px ${fam}`
    x.fillText(label, W - pad, y)
    x.textAlign = 'left'
    x.fillStyle = ink
    x.font = `700 16px ${fam}`
    x.fillText(String(value), pad, y)
    y += 34
  }

  // تذييل الورقة
  x.strokeStyle = line
  x.beginPath(); x.moveTo(pad, H - 74); x.lineTo(W - pad, H - 74); x.stroke()
  x.textAlign = 'right'
  x.fillStyle = soft
  x.font = `700 14px ${fam}`
  x.fillText(farm?.name || '', W - pad, H - 44)
  x.textAlign = 'left'
  x.fillText(footNote, pad, H - 44)
}

export default function ReceiptOverlay({ doc, farm, onClose }) {
  const canvasRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const isPay = doc.kind === 'payment'
  const title = isPay ? 'وصل استلام' : 'وصل تسليم'
  const text = useMemo(() => (isPay ? paymentText(doc, farm) : handoverText(doc, farm)), [doc, farm, isPay])

  const rows = isPay
    ? {
        date: doc.date,
        items: [
          ['استلمت من', doc.payer],
          ['طريقة الدفع', methodLabel(doc.method)],
          ['المستلم', doc.receivedBy],
          ['ملاحظة', doc.note || ''],
        ],
      }
    : {
        date: doc.date,
        items: [
          ['سلّم', doc.from],
          ['استلم', doc.to],
          ['ملاحظة', doc.note || ''],
        ],
      }
  const footNote = isPay ? 'دفعة' : 'تسليم فلوس'

  const share = async () => {
    setBusy(true)
    try {
      const canvas = canvasRef.current
      drawReceipt(canvas, title, doc.amount, rows, farm, footNote)
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'))
      const file = new File([blob], `${title}-${doc.date}.png`, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${title}-${doc.date}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
      }
    } catch (e) {
      if (e && e.name !== 'AbortError') console.warn('share failed', e)
    }
    setBusy(false)
  }

  return createPortal(
    <div className="print-host fixed inset-0 z-[90] flex flex-col bg-black/50 p-0 sm:items-center sm:justify-center sm:p-4" onClick={onClose}>
      <div className="mt-auto flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-surface p-4 shadow-2xl sm:mt-0 sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <div className="no-print flex items-baseline justify-between gap-2">
          <h3 className="text-[1.1111rem] font-extrabold">{title} · {money(doc.amount)} جنيه</h3>
          <div className="flex items-center gap-2">
            <button type="button" onClick={printOverlay}
              className="min-h-9 rounded-lg border border-line px-3 text-[0.7778rem] font-extrabold text-ink-2">اطبع</button>
            <button type="button" onClick={onClose} className="text-[0.7778rem] font-bold text-ink-3">اقفل</button>
          </div>
        </div>

        {/* الورقة نفسها: اللي على الشاشة هو اللي بيتطبع واللي بيتصور */}
        <div className="mt-3 rounded-2xl border light-island border-line-2 bg-white p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[0.8333rem] font-extrabold">{farm?.name}</p>
              <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{[farm?.owner, farm?.phone].filter(Boolean).join(' · ') || farm?.place}</p>
            </div>
            <div className="text-end">
              <p className="text-[0.8333rem] font-extrabold">{title}</p>
              <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{arDate(doc.date)}</p>
            </div>
          </div>
          <div className="mt-3 border-y border-line-2 py-3 text-center">
            <p className="text-[0.7778rem] font-semibold text-ink-3">المبلغ</p>
            <p className="mt-0.5 text-[1.6667rem] font-extrabold leading-tight">{money(doc.amount)} <span className="text-[1rem]">جنيه</span></p>
          </div>
          <div className="mt-2 grid gap-1.5">
            {rows.items.filter(([, v]) => v).map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3">
                <span className="text-[0.7778rem] font-semibold text-ink-3">{label}</span>
                <span className="text-[0.7778rem] font-extrabold">{value}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 border-t border-line-2 pt-2 text-[0.7778rem] font-semibold text-ink-3">{farm?.name} · {footNote}</p>
        </div>

        <div className="mt-3 grid gap-2">
          <button type="button" disabled={busy} onClick={share}
            className="min-h-11 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white disabled:opacity-60">
            {busy ? 'بيتجهّز…' : 'شارك الوصل صورة'}
          </button>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
            className="grid min-h-11 place-items-center rounded-xl border border-line bg-surface text-[0.8333rem] font-extrabold text-ink-2">
            افتح واتس بالكلام
          </a>
          <p className="text-center text-[0.7778rem] font-semibold text-ink-3">التطبيق مش بيبعت حاجة لوحده. انت اللي بتبعت.</p>
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </div>
    </div>,
    document.body,
  )
}
