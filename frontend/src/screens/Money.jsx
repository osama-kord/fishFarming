import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, LoadState } from '../components/ui'
import { Num, Money as MoneyText, money, arDate, DUE_LABEL, DateText, Counted, NOUN, today, numTone } from '../lib/format'
import { bootstrap, recordCollection, recordSupplierPayment } from '../lib/api'
import { useData } from '../lib/useData'

export default function Money({ onTab }) {
  const { d, error, reload, setD } = useData()
  const [side, setSide] = useState(new URLSearchParams(location.search).get('side') || 'in')
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const rows = side === 'in' ? d.receivables : d.payables
  const totalIn = d.receivables.reduce((s, r) => s + r.amount, 0)
  const totalOut = d.payables.reduce((s, r) => s + r.amount, 0)
  const tone = { late: 'clay', soon: 'gold', ok: 'neutral' }

  const settle = async () => {
    if (!rows.length) { showToast('مفيش حسابات مسجّلة', 'error'); return }
    const r = await openSheet({
      title: side === 'in' ? 'سجّل قبض' : 'سجّل دفع',
      description: side === 'in' ? 'الفلوس بتتحسب على إيد اللي استلمها.' : 'الفلوس بتطلع من إيد اللي دفعها.',
      fields: [
        { name: 'id', label: 'الحساب', type: 'select', options: rows.map((x) => ({ value: String(x.id), label: `${x.who} — ${x.amount}` })), defaultValue: String(rows[0].id) },
        { name: 'paid_amount', label: 'المبلغ', type: 'number', required: true, defaultValue: String(rows[0].amount) },
        { name: 'hand', label: side === 'in' ? 'مين استلم الفلوس في إيده؟' : 'مين دفع الفلوس من إيده؟', required: true, placeholder: side === 'in' ? 'أسامة' : 'أسامة' },
        { name: 'on', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'note', label: 'ملاحظة (اختياري)' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        const acc = rows.find((x) => String(x.id) === String(v.id))
        const who = acc ? acc.who : ''
        const common = { payer: who, amount: +v.paid_amount, hand: v.hand, on: v.on || today(), note: v.note || null }
        if (side === 'in') await recordCollection({ ...common, receivable_id: +v.id })
        else await recordSupplierPayment({ ...common, payable_id: +v.id })
        return v
      },
    })
    if (r) { showToast(side === 'in' ? 'اتسجّل القبض' : 'اتسجّل الدفع'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="الفلوس" note="ليه وعليه" />
      <div className="ff-stats2 grid grid-cols-2 gap-2 px-5">
        <Card className="p-3.5">
          <div className="text-[0.7778rem] font-semibold text-ink-3">ليه عند الناس</div>
          <div className={`mt-0.5 text-[1.2222rem] font-extrabold ${numTone(true, totalIn)}`}><MoneyText value={totalIn} /></div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[0.7778rem] font-semibold text-ink-3">عليه للناس</div>
          <div className={`mt-0.5 text-[1.2222rem] font-extrabold ${numTone(false, totalOut)}`}><MoneyText value={totalOut} /></div>
        </Card>
      </div>
      <div className="px-5 pt-2">
        <Card className="flex items-center justify-between p-3.5">
          <span className="text-[0.8333rem] font-bold text-ink-2">الصافي</span>
          <span className="text-[1.1111rem] font-extrabold"><MoneyText value={totalIn - totalOut} /></span>
        </Card>
      </div>

      <div className="mt-3 px-5">
        <div className="flex rounded-xl border border-line bg-surface p-1">
          {[['in', 'ليه'], ['out', 'عليه']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setSide(k)}
              className={`min-h-9 flex-1 rounded-lg text-[0.8333rem] font-extrabold ${side === k ? 'bg-deep text-white' : 'text-ink-2'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <SectionHead title={side === 'in' ? 'مستحق لك' : 'مستحق عليك'} note={<Counted n={rows.length} forms={NOUN.account} />} />
      {rows.length === 0 ? (
        <EmptyState icon="receipt" title="مفيش حسابات مفتوحة" line="كل اللي ليك اتقبض، وكل اللي عليك اتدفع." />
      ) : (
        <div className="grid grid-cols-1 gap-2 px-5">
          {rows.map((r) => (
            <Card key={r.id} className="p-3.5">
              <button type="button" onClick={() => onTab && onTab(`statement:${encodeURIComponent(r.who)}`)} className="flex w-full items-center gap-2 text-start">
                <div className={`grid h-9 w-9 place-items-center rounded-xl ${side === 'in' ? 'bg-green-soft text-green' : 'bg-clay-soft text-clay'}`}>
                  <Icon name="receipt" size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[1rem] font-extrabold">{r.who}</p>
                  <p className="text-[0.7778rem] font-semibold text-ink-3">
                    {r.due
                      ? <>مستحق <DateText>{arDate(r.due)}</DateText> · فاضل <Num>{r.days}</Num> يوم</>
                      : 'من غير ميعاد محدد'}
                    {r.paid > 0 ? <> · {side === 'in' ? 'اتقبض' : 'اتدفع'} منه <Num>{money(r.paid)}</Num></> : null}
                  </p>
                </div>
                <div className="text-end">
                  <div className="text-[1.1111rem] font-extrabold leading-none"><MoneyText value={r.amount} currency="" /></div>
                  {r.due ? <Pill tone={tone[r.status]}>{DUE_LABEL[r.status]}</Pill> : <Pill>من غير ميعاد</Pill>}
                </div>
              </button>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-3 px-5">
        <button type="button" onClick={settle}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> {side === 'in' ? 'سجّل قبض' : 'سجّل دفع'}
        </button>
      </div>
    </div>
  )
}
