import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Num, Money, money, one, Counted, NOUN, arDate, today, DateText } from '../lib/format'
import { bootstrap, closeCycle, startCycle } from '../lib/api'
import { useData } from '../lib/useData'
import { openEntrySheet } from '../lib/entries'
import { deleteSample } from '../lib/api'

export default function Pond({ pondId, onTab }) {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const pond = d.ponds.find((p) => Number(p.id) === Number(pondId)) || d.ponds[0]
  const cycles = (d.cycles || []).filter((c) => Number(c.cycle.pond_id) === Number(pond?.id))
  const live = cycles.find((c) => c.cycle.status === 'running') || null
  const past = cycles.filter((c) => c.cycle.status === 'closed')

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
          <SectionHead title="عينات الوزن" note={(live.samples || []).length ? `${(live.samples || []).length} عينة` : 'مفيش عينات لسه'} />
          <div className="px-5">
            <Card className="p-3.5">
              {(live.samples || []).length === 0 ? (
                <p className="text-[11.5px] font-semibold leading-6 text-ink-3">
                  سجّل عينة وزن من الرئيسية، ومتوسط الوزن وكيلو الحوض بيتحدّثوا لوحدهم.
                </p>
              ) : (
                <>
                  <Growth samples={live.samples} />
                  <div className="mt-2 divide-y divide-line-2">
                    {[...(live.samples || [])].reverse().map((sm) => (
                      <div key={sm.id} className="flex items-center gap-2 py-2">
                        <span className="min-w-0 flex-1 text-[11.5px] font-semibold text-ink-3"><DateText>{arDate(sm.date)}</DateText>{sm.fishCount ? <> · <Num>{sm.fishCount}</Num> سمكة</> : null}</span>
                        <span className="text-[13px] font-extrabold"><Num>{one(sm.avgG)}</Num> <span className="text-[10.5px] font-semibold text-ink-3">جم</span></span>
                        <button type="button" aria-label={`احذف عينة ${sm.date}`}
                          onClick={async () => {
                            if (!(await askConfirm(`هنشيل عينة ${arDate(sm.date)} من سجل الوزن.`, { danger: true, confirmLabel: 'امسح' }))) return
                            try { await deleteSample(sm.id); showToast('اتمسحت العينة'); const fresh = await bootstrap(); setD(fresh) } catch (e) { showToast(e?.message || 'مش قادر أمسح العينة', 'error') }
                          }}
                          className="grid h-8 w-8 place-items-center rounded-lg border border-line text-clay">
                          <Icon name="x" size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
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

      {past.length === 0 ? null : (
        <>
          <SectionHead title="الدورات السابقة" note={<Counted n={past.length} forms={NOUN.cycle} />} />
          <div className="grid gap-2 px-5">
          {[...past].reverse().map((c) => {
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
        </>
      )}
    </div>
  )
}


// منحنى الوزن: خط بسيط على الأرقام اللي هو سجلها، من غير محاور معقدة
function Growth({ samples }) {
  const list = (samples || []).filter((s) => s.avgG > 0)
  if (list.length < 2) return null
  const w = 280
  const h = 54
  const max = Math.max(...list.map((s) => s.avgG))
  const min = Math.min(...list.map((s) => s.avgG))
  const span = max - min || 1
  const pts = list.map((s, i) => {
    const x = (i / (list.length - 1)) * (w - 8) + 4
    const y = h - 6 - ((s.avgG - min) / span) * (h - 14)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full" role="img" aria-label={`الوزن من ${list[0].avgG} إلى ${list[list.length - 1].avgG} جرام`}>
      <polyline points={pts} fill="none" stroke="var(--color-green)" strokeWidth="2" strokeLinecap="round" />
      {list.map((s, i) => {
        const [x, y] = pts.split(' ')[i].split(',')
        return <circle key={s.id} cx={x} cy={y} r="2.6" fill="var(--color-deep)" />
      })}
    </svg>
  )
}
