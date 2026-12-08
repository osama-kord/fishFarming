// أوراق البيع: كشف حساب المشتري، وإذن تسليم بيتطبع.
// كل رقم هنا جاي من الحركات نفسها، ما فيش رقم بيتحسب في الشاشة لوحده.
import { useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, LoadState } from '../components/ui'
import { Num, Money, money, money2, arDate, NOUN, Counted } from '../lib/format'
import { useData } from '../lib/useData'
import { shareSheet } from '../lib/share'

const NO_BUYER = 'من غير اسم'

// البوكسات: اللي اتوزن واحدة واحدة ليه صافي محسوب، واللي اتسجل بعدد × وزن ليه وزن واحد
function boxesOf(e) {
  if (e.boxes && e.boxes.length) return e.boxes
  if (e.unit === 'بوكسة' && e.qty && e.kg) {
    const each = Math.round((e.kg / e.qty) * 100) / 100
    return Array.from({ length: Math.round(e.qty) }, (_, i) => ({ seq: i + 1, gross: each, tare: 0, net: each }))
  }
  return []
}

function salesByBuyer(entries) {
  const map = new Map()
  for (const e of entries) {
    if (e.kind !== 'sale') continue
    const who = (e.party || '').trim() || NO_BUYER
    if (!map.has(who)) map.set(who, [])
    map.get(who).push(e)
  }
  return [...map.entries()]
    .map(([who, list]) => ({
      who,
      list: list.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)),
      kg: list.reduce((s, e) => s + (Number(e.kg) || 0), 0),
      amount: list.reduce((s, e) => s + (Number(e.amount) || 0), 0),
      // الباقي على المشتري: من الحساب المفتوح اللي البيعة عملته (لو اتحصّل منه حاجة،
      // الباقي بيقل)، ولو مفيش حساب مربوط بنرجع لمبلغ البيعة.
      credit: list.filter((e) => e.credit).reduce((s, e) => s + (e.debtLeft === null || e.debtLeft === undefined ? (Number(e.amount) || 0) : Number(e.debtLeft)), 0),
    }))
    .sort((a, b) => b.amount - a.amount)
}

function PaperBar({ title, onBack, onShare, busy }) {
  return (
    <div className="no-print mb-3 flex items-center gap-2 px-5">
      <button type="button" onClick={onBack} className="min-h-9 rounded-full border border-line bg-surface px-3.5 text-[0.7778rem] font-bold text-ink-2">
        رجوع
      </button>
      <button type="button" onClick={() => onShare('pdf')} disabled={busy}
        className="ms-auto min-h-9 rounded-full border border-line bg-surface px-3 text-[0.7778rem] font-extrabold text-ink-2 disabled:opacity-60">PDF</button>
      <button type="button" onClick={() => onShare('png')} disabled={busy}
        className="min-h-9 rounded-full bg-deep px-4 text-[0.7778rem] font-extrabold text-white disabled:opacity-60">
        {busy ? 'بيتجهّز…' : `شارك ${title}`}
      </button>
    </div>
  )
}

function useSheetShare(nodeRef, name) {
  const [busy, setBusy] = useState(false)
  const share = async (format = 'png') => {
    setBusy(true)
    try {
      await shareSheet(nodeRef.current, { name: typeof name === 'function' ? name() : name, format })
    } catch (e) {
      if (e && e.name !== 'AbortError') console.warn('share failed', e)
    }
    setBusy(false)
  }
  return [busy, share]
}

export function DeliveryNote({ sale, farm, onBack }) {
  const sheetRef = useRef(null)
  const [busy, share] = useSheetShare(sheetRef, () => `إذن-تسليم-${sale.party || sale.id}-${sale.date}`)
  const boxes = boxesOf(sale)
  const gross = boxes.reduce((s, b) => s + (Number(b.gross) || 0), 0)
  const tare = boxes.reduce((s, b) => s + (Number(b.tare) || 0), 0)
  const net = boxes.reduce((s, b) => s + (Number(b.net) || 0), 0)
  return (
    <div>
      <PaperBar title="الإذن" onBack={onBack} onShare={share} busy={busy} />
      <div className="px-5 pb-8">
        <div ref={sheetRef} className="print-sheet print-doc light-island rounded-2xl border border-line bg-white p-5">
          <div className="flex items-start justify-between border-b border-line pb-3">
            <div>
              <p className="text-[1rem] font-extrabold">{farm?.name || 'المزرعة'}</p>
              <p className="whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">{[farm?.owner, farm?.phone].filter(Boolean).join(' · ') || farm?.place || ''}</p>
            </div>
            <div className="text-end">
              <p className="text-[0.8333rem] font-extrabold">إذن تسليم</p>
              <p className="whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">رقم الحركة {sale.id}</p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-y-2 text-[0.7778rem]">
            <p className="font-semibold text-ink-3">المشتري</p>
            <p className="font-extrabold">{sale.party || NO_BUYER}</p>
            <p className="font-semibold text-ink-3">التاريخ</p>
            <p className="font-extrabold">{arDate(sale.date)}</p>
            <p className="font-semibold text-ink-3">النوع</p>
            <p className="font-extrabold">{sale.species || sale.category || 'سمك'}</p>
          </div>

          {boxes.length ? (
            <table className="mt-4 w-full text-[0.7778rem]">
              <thead>
                <tr className="border-y border-line text-ink-3">
                  <th className="py-1.5 text-start font-bold">بوكسة</th>
                  <th className="py-1.5 text-start font-bold">الوزن</th>
                  <th className="py-1.5 text-start font-bold">الطرح</th>
                  <th className="py-1.5 text-start font-bold">الصافي</th>
                </tr>
              </thead>
              <tbody>
                {boxes.map((b) => (
                  <tr key={b.seq} className="border-b border-line-2">
                    <td className="py-1.5 font-bold">{b.seq}</td>
                    <td className="py-1.5"><Num>{money2(b.gross)}</Num> كجم</td>
                    <td className="py-1.5"><Num>{money2(b.tare)}</Num> كجم</td>
                    <td className="py-1.5 font-extrabold"><Num>{money2(b.net)}</Num> كجم</td>
                  </tr>
                ))}
                <tr className="border-b border-line font-extrabold">
                  <td className="py-2">المجموع</td>
                  <td className="py-2"><Num>{money2(gross)}</Num></td>
                  <td className="py-2"><Num>{money2(tare)}</Num></td>
                  <td className="py-2"><Num>{money2(net)}</Num></td>
                </tr>
              </tbody>
            </table>
          ) : null}

          <div className="mt-3 grid grid-cols-2 gap-y-1.5 text-[0.8333rem]">
            <p className="font-semibold text-ink-3">الصافي</p>
            <p className="font-extrabold"><Num>{money2(sale.kg)}</Num> كجم</p>
            <p className="font-semibold text-ink-3">سعر الكيلو</p>
            <p className="font-extrabold"><Money value={sale.unit_price} /></p>
            <p className="font-semibold text-ink-3">الإجمالي</p>
            <p className="text-[1rem] font-extrabold"><Money value={sale.amount} /></p>
            <p className="font-semibold text-ink-3">الدفع</p>
            <p className="font-extrabold">{sale.credit ? 'آجل — على الحساب' : 'نقدي'}</p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-4 text-[0.7778rem] font-semibold text-ink-3">
            <div>
              <p>توقيع المزرعة</p>
              <div className="mt-6 border-t border-line-2" />
            </div>
            <div>
              <p>توقيع المستلم</p>
              <div className="mt-6 border-t border-line-2" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function BuyerStatement({ buyer, farm, onOpen, onBack }) {
  const sheetRef = useRef(null)
  const [busy, share] = useSheetShare(sheetRef, () => `كشف-${buyer.who}-${last?.date || ''}`)
  const first = buyer.list[0]
  const last = buyer.list[buyer.list.length - 1]
  return (
    <div>
      <PaperBar title="الكشف" onBack={onBack} onShare={share} busy={busy} />
      <div className="px-5 pb-8">
        <div ref={sheetRef} className="print-sheet print-doc light-island rounded-2xl border border-line bg-white p-5">
          <div className="border-b border-line pb-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="whitespace-nowrap text-[1rem] font-extrabold">{farm?.name || 'المزرعة'}</p>
              <p className="whitespace-nowrap text-[0.8333rem] font-extrabold">كشف حساب مشتري</p>
            </div>
            <p className="mt-0.5 whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">{[farm?.owner, farm?.phone].filter(Boolean).join(' · ')}</p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <p className="text-[0.8333rem] font-extrabold">{buyer.who}</p>
              <p className="flex-none text-[0.7778rem] font-semibold text-ink-3">
                من {arDate(first.date)} لـ {arDate(last.date)}
              </p>
            </div>
          </div>

          {/* كل بيعة في سطرين: على موبايل المشتري الجدول بـ6 عواميد بيتلخبط، فالسطور أوضح */}
          <div className="mt-3 divide-y divide-line-2">
            {buyer.list.map((e) => (
              <div key={e.id} className="py-2" onClick={() => onOpen(e)} role="button" tabIndex={0}
                onKeyDown={(ev) => { if (ev.key === 'Enter') onOpen(e) }}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[0.7778rem] font-extrabold">{arDate(e.date)}</span>
                  <span className="text-[0.8333rem] font-extrabold"><Num>{money(e.amount)}</Num> جنيه</span>
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-2 text-[0.7778rem] font-semibold text-ink-3">
                  <span className="min-w-0">
                    {e.species || e.category || 'سمك'} · <Num>{money2(e.kg)}</Num> كجم
                    {e.unit_price ? ` · ${money(e.unit_price)} جنيه/كيلو` : ''}
                  </span>
                  <span className={e.credit ? 'flex-none font-extrabold text-clay' : 'flex-none'}>{e.credit ? 'آجل' : 'نقدي'}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-y-1.5 text-[0.8333rem]">
            <p className="font-semibold text-ink-3">عدد البيعات</p>
            <p className="font-extrabold"><Counted n={buyer.list.length} forms={NOUN.entry} /></p>
            <p className="font-semibold text-ink-3">إجمالي الكيلو</p>
            <p className="font-extrabold"><Num>{money2(buyer.kg)}</Num> كجم</p>
            <p className="font-semibold text-ink-3">إجمالي المبلغ</p>
            <p className="text-[1rem] font-extrabold"><Money value={buyer.amount} /></p>
            <p className="font-semibold text-ink-3">اتقبض</p>
            <p className="font-extrabold"><Money value={buyer.amount - buyer.credit} /></p>
            <p className="font-semibold text-ink-3">الباقي عليه</p>
            <p className="text-[1rem] font-extrabold text-clay"><Money value={buyer.credit} /></p>
          </div>

          <p className="no-print mt-4 text-[0.7778rem] font-semibold text-ink-3">
            اضغط على أي بيعة تطلع إذن التسليم بتاعها بالبوكسات والطرح.
          </p>
        </div>
      </div>
    </div>
  )
}

export default function Papers() {
  const { d, error, reload } = useData()
  const [who, setWho] = useState(null)
  const [note, setNote] = useState(null)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const buyers = salesByBuyer(d.entries || [])
  const farm = d.farm

  if (note) return <DeliveryNote sale={note} farm={farm} onBack={() => setNote(null)} />
  if (who) {
    const buyer = buyers.find((b) => b.who === who)
    if (buyer) return <BuyerStatement buyer={buyer} farm={farm} onOpen={(e) => setNote(e)} onBack={() => setWho(null)} />
  }

  const totalKg = buyers.reduce((s, b) => s + b.kg, 0)
  const totalMoney = buyers.reduce((s, b) => s + b.amount, 0)
  const totalCredit = buyers.reduce((s, b) => s + b.credit, 0)

  return (
    <div className="fade-up">
      <SectionHead title="أوراق البيع" note={<Counted n={buyers.length} forms={NOUN.account} />} />
      {buyers.length === 0 ? (
        <EmptyState icon="paper" title="مفيش بيع مسجّل" line="سجّل بيعة من السجل، والكشف وإذن التسليم يطلعوا منها." />
      ) : (
        <div className="px-5 pb-6">
          <Card className="p-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[0.7778rem] font-semibold text-ink-3">كيلو</p>
                <p className="text-[1rem] font-extrabold"><Num>{money2(totalKg)}</Num></p>
              </div>
              <div>
                <p className="text-[0.7778rem] font-semibold text-ink-3">مبيعات</p>
                <p className="text-[1rem] font-extrabold"><Num>{money(totalMoney)}</Num></p>
              </div>
              <div>
                <p className="text-[0.7778rem] font-semibold text-ink-3">آجل</p>
                <p className={`text-[1rem] font-extrabold ${totalCredit ? 'text-clay' : ''}`}><Num>{money(totalCredit)}</Num></p>
              </div>
            </div>
          </Card>

          <div className="mt-3">
            <Card className="divide-y divide-line-2 px-4">
              {buyers.map((b) => (
                <button key={b.who} type="button" onClick={() => setWho(b.who)}
                  className="flex w-full items-center gap-3 py-3 text-start">
                  <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-gold-soft text-gold-ink">
                    <Icon name="truck" size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[1rem] font-extrabold">{b.who}</p>
                    <p className="text-[0.7778rem] font-semibold text-ink-3">
                      <Counted n={b.list.length} forms={NOUN.entry} /> · <Num>{money2(b.kg)}</Num> كجم
                      {b.credit ? ` · آجل ${money(b.credit)}` : ''}
                    </p>
                  </div>
                  <p className="text-[1rem] font-extrabold"><Num>{money(b.amount)}</Num></p>
                </button>
              ))}
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
