import { useEffect, useState } from 'react'
import { Card, SectionHead, Pill, LoadState, EmptyState } from '../components/ui'
import { Num, Money, money, arDateFull, DateText, Counted, NOUN } from '../lib/format'
import { getFarmExpenses } from '../lib/api'

// مصروفات المزرعة: كل فلوس خرجت على المزرعة في مكان واحد — إيجار ورخصة وتأمين وأقساط
// ودفعات الموردين ومصروفات الدورات. مفصولة تمامًا عن حساب ربح أي دورة.
export default function FarmExpenses() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const load = () => {
    setError(null)
    getFarmExpenses().then(setData).catch((e) => setError(e?.message || 'مش قادر أجيب المصروفات'))
  }
  useEffect(load, [])

  if (error) return <LoadState error={error} onRetry={load} />
  if (!data) return <LoadState />

  const paid = data.obligationsPaid || []
  const out = data.outflows || []
  const t = data.totals || {}

  return (
    <div>
      <SectionHead title="مصروفات المزرعة" note="كل اللي اتدفع" />

      <div className="px-5">
        <Card className="p-4">
          <div className="text-[0.7778rem] font-semibold text-ink-3">إجمالي اللي اتدفع على المستحقات</div>
          <div className="mt-0.5 text-[1.5556rem] font-extrabold"><Money value={t.obligationsPaid || 0} /></div>
          <div className="mt-1 text-[0.7778rem] font-bold text-ink-3">
            <Counted n={t.obligationsPaidCount || 0} forms={NOUN.payment || { one: 'دفعة', two: 'دفعتين', few: 'دفعات', many: 'دفعة' }} />
          </div>
          <div className="mt-2 border-t border-line-2 pt-2 text-[0.7778rem] font-semibold leading-6 text-ink-2">
            ده سجل للمزرعة كلها — مش داخل في حساب ربح أي دورة.
          </div>
        </Card>
      </div>

      {(t.byKind || []).length ? (
        <>
          <SectionHead title="بالنوع" />
          <div className="grid grid-cols-1 gap-2 px-5">
            {(t.byKind || []).map((k) => (
              <Card key={k.kind} className="flex items-center justify-between p-3">
                <span className="text-[0.8333rem] font-extrabold">{k.kindLabel}</span>
                <span className="text-[1rem] font-extrabold"><Money value={k.amount} currency="" /></span>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      {(t.byYear || []).length ? (
        <>
          <SectionHead title="بالسنة" />
          <div className="grid grid-cols-1 gap-2 px-5">
            {(t.byYear || []).map((y) => (
              <Card key={y.year} className="flex items-center justify-between p-3">
                <span className="text-[0.8333rem] font-extrabold"><Num>{y.year}</Num></span>
                <span className="text-[1rem] font-extrabold"><Money value={y.amount} currency="" /></span>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <SectionHead title="المستحقات المدفوعة" note={paid.length ? <Counted n={paid.length} forms={NOUN.payment} /> : ''} />
      {paid.length ? (
        <div className="grid grid-cols-1 gap-2 px-5">
          {paid.map((r) => (
            <Card key={r.id} className="p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[1rem] font-extrabold">{r.title}</p>
                  <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                    <DateText>{arDateFull(r.date)}</DateText>
                    {r.who ? <> · دفعها <span className="font-bold text-ink-2">{r.who}</span></> : null}
                  </p>
                </div>
                <div className="flex-none text-end">
                  <div className="text-[1rem] font-extrabold"><Money value={r.amount} currency="" /></div>
                  <Pill>{r.kindLabel}</Pill>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="px-5">
          <EmptyState icon="receipt" title="مفيش مستحقات مدفوعة" line="أي مستحق يتسدد من «اللي عليك» بيظهر هنا بتاريخه ومين دفعه." />
        </div>
      )}

      {(data.legacyPaid || []).length ? (
        <>
          <SectionHead title="مدفوع قبل تسجيل الدفعات" note={<Counted n={data.legacyPaid.length} forms={NOUN.due} />} />
          <div className="grid grid-cols-1 gap-2 px-5">
            <Card className="p-3 text-[0.7778rem] font-semibold leading-6 text-ink-2">
              دي مستحقات متعلّمة مدفوع من قبل ما الدفعات تتسجل، فمفيش لها تاريخ دفع ولا خزنة. مش محسوبة في الإجمالي اللي فوق، ومش داخلة في سجل الفلوس اللي خرجت.
            </Card>
            {(data.legacyPaid || []).map((r) => (
              <Card key={r.id} className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[1rem] font-extrabold">{r.title}</p>
                    <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                      كان مستحق <DateText>{arDateFull(r.date)}</DateText> · مدفوع قبل تسجيل الدفعات
                    </p>
                  </div>
                  <div className="flex-none text-end">
                    <div className="text-[1rem] font-extrabold"><Money value={r.amount} currency="" /></div>
                    <Pill>{r.kindLabel}</Pill>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <SectionHead title="كل الفلوس اللي خرجت" note={out.length ? <Counted n={out.length} forms={NOUN.entry} /> : ''} />
      {out.length ? (
        <div className="grid grid-cols-1 gap-2 px-5 pb-6">
          {out.map((r, i) => (
            <Card key={`${r.source}-${i}`} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="truncate text-[0.8333rem] font-extrabold">{r.what}</p>
                <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                  <DateText>{arDateFull(r.date)}</DateText>
                  {r.who ? <> · <span className="font-bold text-ink-2">{r.who}</span></> : null}
                </p>
              </div>
              <div className="flex-none text-end">
                <div className="text-[1rem] font-extrabold"><Money value={r.amount} currency="" /></div>
                <span className="text-[0.7778rem] font-bold text-ink-3">{r.sourceLabel}</span>
              </div>
            </Card>
          ))}
          <div className="pt-1 text-center text-[0.7778rem] font-bold text-ink-3">
            الإجمالي اللي خرج: {money(t.outflows || 0)} جنيه
          </div>
        </div>
      ) : (
        <div className="px-5 pb-6">
          <EmptyState icon="wallet" title="مفيش فلوس خرجت" line="أي دفعة أو مصروف بيتسجل هنا." />
        </div>
      )}
    </div>
  )
}
