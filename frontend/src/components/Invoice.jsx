import { createPortal } from 'react-dom'
import { printOverlay } from './ui'
import { shareSheet } from '../lib/share'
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
  const farmLine = [farm?.owner, farm?.phone].filter(Boolean).join(' · ') || farm?.place || ''
  const head = [
    `فاتورة طلعة — ${farm?.name || ''}`,
    ...(farmLine ? [farmLine] : []),
    `${arDate(day.date)} · ${day.pond}`,
    `صاحب العربية: ${truck.owner}${truck.phone ? ` · ${truck.phone}` : ''}`,
    '',
  ]
  const total = [``, `الإجمالي: ${plain(truck.boxes)} بوكسة · ${plain(truck.kg)} كجم · ${money(truck.amount)} جنيه`]
  return [...head, ...rows, ...total].join('\n')
}

// الفاتورة: الورقة اللي بتتبعت للمشتري صورة على الواتس، مصوّرة من نفس اللي على الشاشة.
export default function InvoiceOverlay({ day, truck, farm, onClose }) {
  const sheetRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const text = useMemo(() => invoiceText(day, truck, farm), [day, truck, farm])
  const wa = truck.phone
    ? `https://wa.me/${String(truck.phone).replace(/[^\d]/g, '')}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`

  const share = async (format = 'png') => {
    setBusy(true)
    try {
      await shareSheet(sheetRef.current, { name: `فاتورة-${truck.owner || 'طلعة'}-${day.date}`, format })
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
          <h3 className="text-[1.1111rem] font-extrabold">فاتورة {truck.owner}</h3>
          <div className="flex items-center gap-2">
            <button type="button" onClick={printOverlay}
              className="min-h-9 rounded-lg border border-line px-3 text-[0.7778rem] font-extrabold text-ink-2">اطبع</button>
            <button type="button" onClick={onClose} className="text-[0.7778rem] font-bold text-ink-3">اقفل</button>
          </div>
        </div>

        {/* الورقة نفسها: اللي هيتشاف على الشاشة هو اللي هيتطبع */}
        <div ref={sheetRef} className="print-sheet mt-3 rounded-2xl border light-island border-line-2 bg-white p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[0.8333rem] font-extrabold">{farm?.name}</p>
              <p className="mt-0.5 whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">
                {[farm?.owner, farm?.phone].filter(Boolean).join(' · ') || farm?.place}
              </p>
            </div>
            <div className="text-end">
              <p className="text-[0.8333rem] font-extrabold">فاتورة طلعة</p>
              <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{arDate(day.date)} · {day.pond}</p>
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between border-y border-line-2 py-1.5">
            <p className="text-[0.7778rem] font-extrabold">{truck.owner}</p>
            <p className="text-[0.7778rem] font-semibold text-ink-3">
              {truck.kind === 'barrel' ? `${plain(truck.barrels)} برميل × ${plain(truck.boxesPerBarrel)}` : (truck.ice ? 'تلاجة بتلج' : 'تلاجة')}
              {truck.phone ? ` · ${truck.phone}` : ''}
            </p>
          </div>
          <div className="mt-1.5 grid gap-1">
            <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 border-b border-line-2 pb-1 text-[0.7778rem] font-bold text-ink-3">
              <span>الصنف والدرجة</span>
              <span className="w-9 text-center">بوكسة</span>
              <span className="w-9 text-center">كجم</span>
              <span className="w-14 text-end">المبلغ</span>
            </div>
            {(truck.lines || []).map((l) => (
              <div key={l.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 text-[0.7778rem] font-semibold">
                <span className="min-w-0">
                  <span className="block truncate">{l.grade}{l.species ? ` · ${l.species}` : ''}</span>
                  <span className="block text-[0.7778rem] text-ink-3">
                    {l.price === null || l.price === undefined ? 'من غير سعر' : `${plain(l.price)} لل${l.priceBasis === 'box' ? 'بوكسة' : 'كيلو'}`}
                  </span>
                </span>
                <span className="w-9 text-center tabular-nums">{plain(l.boxes)}</span>
                <span className="w-9 text-center tabular-nums">{plain(l.kg)}</span>
                <span className="w-14 text-end font-extrabold tabular-nums">{l.amount === null || l.amount === undefined ? '—' : plain(l.amount)}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 border-t border-ink pt-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[0.7778rem] font-extrabold">الإجمالي</p>
              <p className="text-[0.9444rem] font-extrabold">{money(truck.amount)} جنيه</p>
            </div>
            <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-2">
              {plain(truck.boxes)} بوكسة · {plain(truck.kg)} كجم
            </p>
          </div>
          <p className="mt-2 text-[0.7778rem] font-semibold text-ink-3">
            {farm?.name} · {truck.paid ? `مدفوعة ${arDate(truck.paidOn || day.date)} · ${money(truck.amount)} جنيه` : `عليها حساب ${money(truck.amount)} جنيه`}
          </p>
        </div>

        <div className="no-print mt-3 grid gap-2">
          <button type="button" onClick={() => share('png')} disabled={busy}
            className="min-h-11 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white disabled:opacity-60">
            {busy ? 'بتتجهّز…' : 'شارك الفاتورة صورة'}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => share('pdf')} disabled={busy}
              className="min-h-10 rounded-xl border border-line text-[0.8333rem] font-extrabold text-ink-2 disabled:opacity-60">PDF</button>
            <a href={wa} target="_blank" rel="noreferrer"
              className="grid min-h-10 place-items-center rounded-xl border border-line text-[0.8333rem] font-extrabold text-ink-2">
              واتساب بالكلام
            </a>
          </div>
          <p className="text-[0.7778rem] font-semibold leading-5 text-ink-3">
            الاتنين بيفتحوا موبايلك وانت اللي بتبعت. التطبيق ما بيبعتش لحد لوحده.
          </p>
        </div>

      </div>
    </div>,
    document.body,
  )
}
