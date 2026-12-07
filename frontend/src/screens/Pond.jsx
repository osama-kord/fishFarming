import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm } from '../components/ui'
import { Num, Money, money, one, Counted, NOUN, arDate, today, DateText } from '../lib/format'
import { bootstrap, closeCycle, startCycle } from '../lib/api'
import { openEntrySheet } from '../lib/entries'

export default function Pond({ pondId, onTab }) {
  const [d, setD] = useState(null)
  useEffect(() => { bootstrap().then(setD) }, [])
  if (!d) return <div className="px-5 py-10 text-[13px] font-semibold text-ink-3">بيتحمّل…</div>

  const pond = d.ponds.find((p) => Number(p.id) === Number(pondId)) || d.ponds[0]
  const cycles = (d.cycles || []).filter((c) => Number(c.cycle.pond_id) === Number(pond?.id))
  const live = cycles.find((c) => c.cycle.status === 'running') || null
  const done = cycles.filter((c) => c.cycle.status === 'closed')

  const start = async () => {
    const r = await openSheet({
      title: `ابدأ دورة في ${pond.name}`,
      fields: [
        { name: 'name', label: 'اسم الدورة', required: true, placeholder: 'دورة مارس' },
        { name: 'stocked_count', label: 'عدد الإصبعية', type: 'number', required: true, hint: 'تقديري مقبول' },
        { name: 'start_date', label: 'تاريخ التسكين', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      submitLabel: 'ابدأ',
      onSubmit: async (v) => { await startCycle({ pond_id: pond.id, name: v.name, stocked_count: +v.stocked_count, start_date: v.start_date }); return v },
    })
    if (r) { showToast('بدأت الدورة'); const fresh = await bootstrap(); setD(fresh) }
  }

  const close = async () => {
    if (!live) return
    const t = live.totals
    const ok = await askConfirm(
      `هتقفل ${live.cycle.name}. الأرقام اللي هتتثبت: التكلفة ${money(t.cost)} جنيه، المبيعات ${money(t.revenue)} جنيه، الربح ${money(t.profit)} جنيه، وتكلفة الكيلو ${one(t.costPerKg)} جنيه. بعد التقفيل الأرقام دي متتغيرش.`,
      { title: 'اقفل الدورة', danger: true, confirmLabel: 'اقفل' },
    )
    if (!ok) return
    await closeCycle(live.cycle.id)
    showToast('اتقفلت الدورة')
    const fresh = await bootstrap(); setD(fresh)
  }

  return (
    <div>
      <div className="mt-2 flex items-center gap-2 px-5">
        <button type="button" onClick={() => onTab('ponds')} aria-label="رجوع"
          className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="back" size={16} className="-scale-x-100" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-[17px] font-extrabold">{pond.name}</p>
          <p className="text-[11.5px] font-semibold text-ink-3">
            <Counted n={pond.feddan} forms={NOUN.feddan} /> · {pond.species || 'بدون نوع'}
          </p>
        </div>
      </div>

      {live ? (
        <>
          <SectionHead title="الدورة الشغالة" note={live.cycle.name} />
          <div className="px-5">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <Pill tone="sky">يوم <Num>{Math.max(0, Math.round((new Date(`${today()}T00:00:00`) - new Date(`${live.cycle.start_date}T00:00:00`)) / 86400000))}</Num></Pill>
                <span className="text-[11.5px] font-semibold text-ink-3">اتسكنت <DateText>{arDate(live.cycle.start_date)}</DateText></span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[10.5px] font-semibold text-ink-3">التكلفة لحد دلوقتي</div>
                  <div className="text-[15px] font-extrabold"><Money value={live.totals.cost} currency="" /></div>
                </div>
                <div className="border-s border-line-2 ps-2">
                  <div className="text-[10.5px] font-semibold text-ink-3">في الحوض</div>
                  <div className="text-[15px] font-extrabold"><Money value={live.totals.inPondKg} currency="كجم" /></div>
                </div>
                <div className="border-s border-line-2 ps-2">
                  <div className="text-[10.5px] font-semibold text-ink-3">تكلفة الكيلو</div>
                  <div className="text-[15px] font-extrabold"><Num>{one(live.totals.costPerKg)}</Num></div>
                </div>
              </div>
            </Card>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 px-5">
            <button type="button" onClick={() => openEntrySheet({ kind: 'feed', cycleId: live.cycle.id, onSaved: () => bootstrap().then(setD) })}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-deep text-[12.5px] font-extrabold text-white">
              <Icon name="plus" size={15} className="text-gold" /> علف أو مصروف
            </button>
            <button type="button" onClick={close}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-clay/40 bg-clay-soft text-[12.5px] font-extrabold text-clay">
              <Icon name="chart" size={15} /> اقفل الدورة
            </button>
          </div>
        </>
      ) : (
        <div className="mt-3 px-5">
          <Card className="flex items-center justify-between p-4">
            <div>
              <p className="text-[13px] font-extrabold">مفيش دورة شغالة في الحوض ده</p>
              <p className="text-[11px] font-semibold text-ink-3">ابدأ دورة جديدة وابدأ تسجّل عليها.</p>
            </div>
            <button type="button" onClick={start}
              className="flex min-h-10 items-center gap-1 rounded-xl bg-deep px-3 text-[12px] font-extrabold text-white">
              <Icon name="plus" size={14} className="text-gold" /> ابدأ
            </button>
          </Card>
        </div>
      )}

      <SectionHead title="دورات الحوض" note={<Counted n={cycles.length} forms={NOUN.entry} />} />
      {cycles.length === 0 ? (
        <div className="px-5"><EmptyState icon="fish" title="مفيش دورات مسجّلة" line="أول ما تبدأ دورة، هتظهر هنا بتاريخها ونتيجتها." /></div>
      ) : (
        <div className="grid gap-2 px-5">
          {[...cycles].reverse().map((c) => {
            const t = c.totals
            const open = c.cycle.status !== 'closed'
            return (
              <Card key={c.cycle.id} className="p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[13.5px] font-extrabold">{c.cycle.name}</p>
                  <Pill tone={open ? 'sky' : 'neutral'}>{open ? 'شغالة' : 'مقفولة'}</Pill>
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-3">
                  <DateText>{arDate(c.cycle.start_date)}</DateText>
                  {c.cycle.end_date ? <> — <DateText>{arDate(c.cycle.end_date)}</DateText></> : null}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line-2 pt-2">
                  <div>
                    <div className="text-[10.5px] font-semibold text-ink-3">تكلفة</div>
                    <div className="text-[13px] font-extrabold"><Money value={t.cost} currency="" /></div>
                  </div>
                  <div className="border-s border-line-2 ps-2">
                    <div className="text-[10.5px] font-semibold text-ink-3">{open ? 'في الحوض' : 'مبيعات'}</div>
                    <div className="text-[13px] font-extrabold"><Money value={open ? t.inPondKg : t.revenue} currency={open ? 'كجم' : ''} /></div>
                  </div>
                  <div className="border-s border-line-2 ps-2">
                    <div className="text-[10.5px] font-semibold text-ink-3">{open ? 'تكلفة الكيلو' : 'ربح'}</div>
                    <div className="text-[13px] font-extrabold">{open ? <Num>{one(t.costPerKg)}</Num> : <Money value={t.profit} currency="" />}</div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
