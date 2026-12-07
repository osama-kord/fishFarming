import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast } from '../components/ui'
import { Num, Money, money, arDate, DateText } from '../lib/format'
import { bootstrap, activeCycleId } from '../lib/api'
import { openEntrySheet } from '../lib/entries'

export default function Incidents() {
  const [d, setD] = useState(null)
  useEffect(() => { bootstrap().then(setD) }, [])
  if (!d) return <div className="px-5 py-10 text-[13px] font-semibold text-ink-3">بيتحمّل…</div>
  const list = d.incidents
  const total = list.reduce((s, i) => s + i.value, 0)
  const share = Math.round((total / d.closed.cost) * 100)

  const addLoss = async () => {
    const r = await openEntrySheet({ kind: 'loss', cycleId: activeCycleId(d) })
    if (r) { const fresh = await bootstrap(); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="الكوارث والخسائر" note={<><Num>{list.length}</Num> حوادث</>} />
      <div className="px-5">
        <Card className="bg-clay-soft/60 p-4">
          <div className="text-[11.5px] font-semibold text-clay">خسائر الموسم</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <b className="money text-[26px] font-black text-clay">{money(total)}</b>
            <span className="text-[12.5px] font-semibold text-clay/80">جنيه</span>
          </div>
          <p className="mt-0.5 text-[11.5px] font-semibold text-clay/90">
            يعني <Num>{share}%</Num> من تكلفة الدورة اللي قفلت، وطالع من الربح على طول
          </p>
        </Card>
      </div>

      <SectionHead title="الحوادث" note="الأحدث أولاً" />
      {list.length === 0 ? (
        <EmptyState icon="alert" title="مفيش كوارث مسجّلة" line="لو حصل نفوق أو سرقة، سجّلها هنا عشان تتحسب في التكلفة." action="سجّل كارثة" />
      ) : (
        <div className="grid gap-2 px-5">
          {list.map((i) => (
            <Card key={i.id} className="flex items-start gap-3 p-3.5">
              <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-clay-soft text-clay"><Icon name="alert" size={17} /></div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13.5px] font-extrabold">{i.title}</p>
                  <Pill tone="clay">{i.cause}</Pill>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-3"><DateText>{arDate(i.date)}</DateText> · {i.detail}</p>
              </div>
              <div className="text-end text-[14px] font-extrabold text-clay"><Money value={i.value} currency="" /></div>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-3 px-5">
        <button type="button" onClick={addLoss}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-clay/40 bg-clay-soft text-[13px] font-extrabold text-clay">
          <Icon name="plus" size={16} /> سجّل كارثة
        </button>
      </div>
    </div>
  )
}
