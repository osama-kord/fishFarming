import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, LoadState } from '../components/ui'
import { Money as MoneyText, money, arDate, Counted, NOUN } from '../lib/format'
import { getStatement } from '../lib/api'

// كشف حساب طرف واحد: من أول يوم لحد النهاردة بالترتيب، والرصيد بعد كل حركة.
export default function Statement({ who, onTab }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    let on = true
    setD(null)
    setError(null)
    getStatement(who).then((r) => { if (on) setD(r) }).catch((e) => { if (on) setError(e?.message || 'مش قادر أجيب الكشف') })
    return () => { on = false }
  }, [who])

  if (error) return <LoadState error={error} onRetry={() => location.reload()} />
  if (!d) return <LoadState />

  const rows = d.lines || []
  const sideIn = d.side === 'in'
  return (
    <div className="fade-up">
      <div className="px-5 pt-4">
        <button type="button" onClick={() => onTab(sideIn ? 'money' : 'suppliers')}
          className="inline-flex items-center gap-1 text-[12px] font-bold text-ink-3">
          <Icon name="back" size={15} /> رجوع
        </button>
        <p className="mt-2 text-[11.5px] font-bold text-ink-3">{sideIn ? 'كشف حساب عميل' : 'كشف حساب مورد'}</p>
        <h1 className="mt-0.5 text-[20px] font-extrabold leading-tight">{d.who}</h1>
      </div>

      <div className="mt-3 px-5">
        <Card className="p-4">
          <p className="text-[11.5px] font-bold text-ink-3">{sideIn ? 'فاضل عليه' : 'فاضل له'}</p>
          <p className="mt-1 text-[27px] font-extrabold leading-none">
            <MoneyText value={Math.abs(d.balance)} currency="" /> <span className="text-[12px] font-bold text-ink-3">جنيه</span>
          </p>
          <p className="mt-2 text-[11px] font-semibold text-ink-3">
            زاد <MoneyText value={d.totalDebit} currency="" /> · قلّ <MoneyText value={d.totalCredit} currency="" />
          </p>
        </Card>
      </div>

      <SectionHead title="الحركات" note={<Counted n={rows.length} forms={NOUN.entry} />} />
      {rows.length === 0 ? (
        <EmptyState icon="receipt" title="مفيش حركات" line="لسه مفيش حاجة مسجلة بينك وبينه." />
      ) : (
        <div className="grid gap-2 px-5">
          {rows.map((r, i) => (
            <Card key={i} className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-extrabold">{r.label}</p>
                  <p className="mt-0.5 text-[10.5px] font-semibold text-ink-3">
                    {arDate(r.date)}{r.note ? ` · ${r.note}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-end">
                  <p className={`text-[14px] font-extrabold leading-none ${r.debit > r.credit ? 'text-clay' : 'text-green'}`}>
                    <MoneyText value={r.debit > r.credit ? r.debit : r.credit} currency="" />
                  </p>
                  <p className="mt-1 text-[10px] font-bold text-ink-3">
                    {r.debit > 0 && r.credit > 0 ? 'اتقفل' : r.debit > 0 ? 'زاد' : 'قل'}
                  </p>
                </div>
              </div>
              <p className="mt-1.5 border-t border-line-2 pt-1.5 text-[10.5px] font-bold text-ink-3">
                الباقي بعدها <MoneyText value={Math.abs(r.balance)} currency="" />
              </p>
            </Card>
          ))}
        </div>
      )}
      <div className="h-4" />
    </div>
  )
}
