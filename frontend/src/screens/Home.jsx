import { useEffect, useRef } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, Bar, showToast, openSheet, LoadState } from '../components/ui'
import { Num, Money, money, one, arDate, daysUntil, Counted, NOUN, DateText } from '../lib/format'
import { activeCycleId } from '../lib/api'
import { useData } from '../lib/useData'
import { openEntrySheet } from '../lib/entries'

const QUICK = [
  { key: 'sale', label: 'بيع سمك', icon: 'fish', primary: true },
  { key: 'feed', label: 'علف', icon: 'sack' },
  { key: 'expense', label: 'مصروف', icon: 'receipt' },
  { key: 'stock', label: 'تسكين', icon: 'download' },
  { key: 'loss', label: 'نافق', icon: 'alert' },
  { key: 'sample', label: 'عينة وزن', icon: 'scale' },
]

export default function Home({ onOpen }) {
  const { d, error, reload, setD } = useData()
  const opened = useRef(false)
  useEffect(() => {
    if (!d || opened.current) return
    const qs = new URLSearchParams(location.search)
    const k = qs.get('sheet')
    if (!k) return
    opened.current = true
    openEntrySheet({ kind: k, cycleId: activeCycleId(d), initial: { kg: qs.get('kg') || undefined, unit_price: qs.get('price') || undefined } })
  }, [d])
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const { closed, running, obligations, costBreakdown } = d
  const top = costBreakdown.slice(0, 3)
  const rest = costBreakdown.slice(3).reduce((s, c) => s + c.amount, 0)
  const parts = [...top.map((c) => ({ key: c.key, value: c.amount, color: c.color })), { key: 'rest', value: rest, color: 'var(--color-line)' }]

  const quick = async (q) => {
    const labels = { sale: 'تسجيل بيع سمك', feed: 'تسجيل علف', expense: 'تسجيل مصروف', stock: 'تسكين إصبعية', loss: 'تسجيل نافق', sample: 'عينة وزن' }
    if (q.key !== 'sample') {
      const r = await openEntrySheet({ kind: q.key, cycleId: activeCycleId(d) })
      if (r) { const fresh = await bootstrap(); setD(fresh) }
      return r
    }
    const r = await openSheet({
      title: labels[q.key],
      description: 'بتتسجّل على الدورة الشغالة',
      submitLabel: 'سجّل',
      fields: q.key === 'expense' ? [{ name: 'title', label: 'البيان', required: true }, { name: 'amount', label: 'المبلغ', type: 'number', required: true, hint: 'جنيه' }]
        : q.key === 'sample' ? [{ name: 'weight', label: 'وزن السمكة', type: 'number', required: true, hint: 'جرام' }]
        : [{ name: 'qty', label: q.key === 'loss' || q.key === 'stock' ? 'العدد' : 'الكمية', type: 'number', required: true, hint: q.key === 'loss' || q.key === 'stock' ? 'سمكة' : 'كجم' },
           { name: 'price', label: 'السعر', type: 'number', hint: 'جنيه' }],
      onSubmit: async (v) => { showToast('اتسجّلت العينة'); return v },
    })
    return r
  }

  return (
    <div className="fade-up">
      {/* hero: the last closed cycle, one number, nothing competing with it */}
      <button type="button" onClick={onOpen} className="mt-3 block w-full px-5 text-start">
        <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-bl from-deep to-deep-2 p-4 text-white">
          <div className="pointer-events-none absolute -start-10 -top-16 h-48 w-48 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(201,166,90,.22), rgba(201,166,90,0) 68%)' }} />
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-gold">
            <i className="h-1.5 w-1.5 rounded-full bg-gold" /> آخر دورة قفلت
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <b className="money text-[38px] font-black leading-[44px]">{money(closed.profit)}</b>
            <span className="text-[14px] font-semibold text-white/70">جنيه</span>
          </div>
          <p className="text-[12.5px] font-semibold text-white/75">حوض ١ · دورة بلطي مارس · خلصت 12 يوليو</p>
          <div className="mt-3 flex border-t border-white/15 pt-3">
            {[['تكلفة الكيلو', one(closed.costPerKg)], ['اتبيع بـ', one(closed.avgPrice)], ['ربح الكيلو', one(closed.avgPrice - closed.costPerKg)]].map(([l, v], i) => (
              <div key={l} className={`flex-1 ${i ? 'border-s border-white/15 ps-3' : ''}`}>
                <div className="text-[11px] font-semibold text-white/55">{l}</div>
                <div className="mt-0.5 text-[16px] font-extrabold">{v}</div>
              </div>
            ))}
          </div>
        </div>
      </button>

      <SectionHead title="الدورات" note={<><Counted n={2} forms={NOUN.pond} /> · <Counted n={8} forms={NOUN.feddan} /></>} action="الكل" />

      <div className="grid gap-2.5 px-5">
        <Card className="p-3">
          <div className="flex items-center gap-2">
            <b className="text-[15px] font-extrabold">حوض ١</b>
            <Pill>مقفولة</Pill>
            <div className="ms-auto text-end">
              <div className="text-[11px] font-semibold text-ink-3">الربح</div>
              <div className="text-[22px] font-extrabold leading-7 text-green">{money(closed.profit)}</div>
            </div>
          </div>
          <p className="mt-1 text-[11.5px] font-semibold text-ink-3">5 فدان · بلطي · من 8 مارس لـ 12 يوليو · خرج {money(closed.kgSold)} كجم</p>
          <div className="mt-2"><Bar parts={parts} /></div>
          <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] font-semibold text-ink-3">
            {top.map((c) => (
              <span key={c.key} className="inline-flex items-center gap-1">
                <i className="h-1.5 w-1.5 rounded-sm" style={{ background: c.color }} />
                {c.label} <Num>{Math.round((c.amount / closed.cost) * 100)}%</Num>
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <i className="h-1.5 w-1.5 rounded-sm bg-line" /> باقي <Num>{Math.round((rest / closed.cost) * 100)}%</Num>
            </span>
          </div>
        </Card>

        <Card className="p-3">
          <div className="flex items-center gap-2">
            <b className="text-[15px] font-extrabold">حوض ٢</b>
            <Pill tone="green">شغالة</Pill>
            <div className="ms-auto text-end">
              <div className="text-[11px] font-semibold text-ink-3">صرفت</div>
              <div className="text-[22px] font-extrabold leading-7">{money(running.cost)}</div>
            </div>
          </div>
          <p className="mt-1 text-[11.5px] font-semibold text-ink-3">3 فدان · بلطي + بوري · من 12 سبتمبر · يوم <Num>{running.day}</Num></p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-line-2 pt-2.5">
            {[['في الحوض', money(running.inPondKg), 'كجم'], [running.costPerKgBasis === 'pond' ? 'تكلفة كيلو الحوض' : 'تكلفة الكيلو', one(running.costPerKg), ''], ['متوسط الوزن', money(running.avgWeightG), 'جم']].map(([l, v, u], i) => (
              <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                <div className="text-[10.5px] font-semibold text-ink-3">{l}</div>
                <div className="mt-0.5 text-[13.5px] font-extrabold"><Num>{v}</Num>{u ? <span className="text-[0.66em] font-semibold opacity-70"> {u}</span> : null}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="تسجيل سريع" note="بضغطة" />
      <div className="grid grid-cols-3 gap-2 px-5">
        {QUICK.map((q) => (
          <button key={q.key} type="button" onClick={() => quick(q)}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl border text-[12.5px] font-bold ${
              q.primary ? 'border-deep bg-deep text-white' : 'border-line bg-surface text-ink'}`}>
            <Icon name={q.icon} size={19} className={q.primary ? 'text-gold' : 'text-green'} />
            {q.label}
          </button>
        ))}
      </div>

      <SectionHead title="مستحق قريبًا" note={<Counted n={obligations.length} forms={NOUN.due} />} />
      <div className="grid gap-2 px-5">
        {obligations.slice(0, 2).map((o) => (
          <Card key={o.id} className="flex items-center gap-3 p-3.5">
            <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-clay-soft text-clay"><Icon name="cal" size={17} /></div>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-extrabold">{o.title}</p>
              <p className="text-[11px] font-semibold text-ink-3">مستحق <DateText>{arDate(o.due)}</DateText></p>
            </div>
            <div className="ms-auto text-end">
              <div className="text-[14px] font-extrabold"><Money value={o.amount} /></div>
              <div className="text-[11px] font-bold text-clay">فاضل <Num>{daysUntil(o.due)}</Num> يوم</div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
