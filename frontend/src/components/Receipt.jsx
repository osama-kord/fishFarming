import { createPortal } from 'react-dom'
import { printOverlay } from './ui'
import { shareSheet } from '../lib/share'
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
export default function ReceiptOverlay({ doc, farm, onClose }) {
  const sheetRef = useRef(null)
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

  const share = async (format = 'png') => {
    setBusy(true)
    try {
      await shareSheet(sheetRef.current, { name: `${title}-${doc.date}`, format })
    } catch (e) {
      if (e && e.name !== 'AbortError') console.warn('share failed', e)
    }
    setBusy(false)
  }

  return createPortal(
    <div className="print-host fixed inset-0 z-[90] flex flex-col bg-black/50 p-0 sm:items-center sm:justify-center sm:p-4" onClick={onClose}>
      <div className="sheet-panel mt-auto flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-surface p-4 shadow-2xl sm:mt-0 sm:max-w-md sm:rounded-2xl"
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
        <div ref={sheetRef} className="print-sheet mt-3 rounded-2xl border light-island border-line-2 bg-white p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[0.8333rem] font-extrabold">{farm?.name}</p>
              <p className="mt-0.5 whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">{[farm?.owner, farm?.phone].filter(Boolean).join(' · ') || farm?.place}</p>
            </div>
            <div className="text-end">
              <p className="whitespace-nowrap text-[0.8333rem] font-extrabold">{title}</p>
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

        <div className="no-print mt-3 grid gap-2">
          <button type="button" disabled={busy} onClick={() => share('png')}
            className="min-h-11 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white disabled:opacity-60">
            {busy ? 'بيتجهّز…' : 'شارك الوصل صورة'}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => share('pdf')}
              className="min-h-10 rounded-xl border border-line text-[0.8333rem] font-extrabold text-ink-2 disabled:opacity-60">PDF</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
              className="grid min-h-10 place-items-center rounded-xl border border-line bg-surface text-[0.8333rem] font-extrabold text-ink-2">
              واتساب بالكلام
            </a>
          </div>
          <p className="text-center text-[0.7778rem] font-semibold text-ink-3">التطبيق مش بيبعت حاجة لوحده. انت اللي بتبعت.</p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
