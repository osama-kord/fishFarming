import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, LoadState } from '../components/ui'
import { Num, Money, money, one, costPerKgText, Counted, NOUN, today } from '../lib/format'
import { bootstrap, startCycle } from '../lib/api'
import { openPondSheet, removePond } from '../lib/pondSheets'
import { useData } from '../lib/useData'
import AddButton from '../components/AddButton'

export default function Ponds({ onTab }) {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const refresh = async () => { try { setD(await bootstrap({ force: true })) } catch { /* الشاشة هتتحدث مع أول تحميل */ } }
  // المزرعة المفتوحة: دورة واحدة للمزرعة من غير حوض
  const open = d.farm?.pondMode === 'open'
  const farmCycle = open ? (d.cycles || []).find((c) => c.status === 'running') || null : null
  const startFarmCycle = async () => {
    const r = await openSheet({
      title: 'دورة المزرعة',
      description: 'المزرعة مفتوحة على بعضها، فالدورة على المزرعة كلها مش على حوض.',
      fields: [
        { name: 'name', label: 'اسم الدورة', defaultValue: 'دورة المزرعة' },
        { name: 'start_date', label: 'تاريخ البداية', type: 'date', defaultValue: today() },
      ],
      submitLabel: 'ابدأ',
      onSubmit: async (v) => { await startCycle({ name: v.name || 'دورة المزرعة', start_date: v.start_date }); return v },
    })
    if (r) { showToast('دورة المزرعة بدأت'); await refresh() }
  }
  const addNewPond = async () => {
    const r = await openPondSheet({})
    if (r) await refresh()
  }
  const editPond = async (pond) => {
    const r = await openPondSheet({ pond })
    if (r) await refresh()
  }
  const dropPond = async (pond) => {
    if (await removePond(pond)) await refresh()
  }
  return (
    <div className="fade-up">
      <SectionHead title="الأحواض" note={<><Counted n={d.ponds.length} forms={NOUN.pond} /> · <Counted n={d.farm.feddan} forms={NOUN.feddan} /></>} />
      {open ? (
        <div className="px-5 pb-2">
          <Card className="p-3.5">
            <p className="text-[0.9444rem] font-extrabold">الأحواض مفتوحة على بعضها</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              السمك والفلوس على المزرعة كلها. الأحواض هنا للمية والعلاج والتجفيف والمواتير.
            </p>
            {farmCycle ? (
              <button type="button" onClick={() => onTab('home')} className="mt-2 flex w-full items-center justify-between rounded-xl border border-line-2 px-3 py-2 text-start">
                <span className="text-[0.8333rem] font-extrabold">{farmCycle.name}</span>
                <span className="text-[0.7778rem] font-semibold text-ink-3">أرقام المزرعة في الرئيسية</span>
              </button>
            ) : (
              <button type="button" onClick={startFarmCycle} className="mt-2 min-h-11 w-full rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
                ابدأ دورة المزرعة
              </button>
            )}
          </Card>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2.5 px-5">
        {d.ponds.map((p) => (
          <Card key={p.id} className="p-4">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => onTab(`pond:${p.id}`)} className="flex min-w-0 flex-1 items-center gap-2 text-start">
                <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-green-soft text-green"><Icon name="pond" size={17} /></span>
                <span className="min-w-0">
                  <span className="block truncate text-[1rem] font-extrabold">{p.name}</span>
                  <span className="block truncate text-[0.7778rem] font-semibold text-ink-3">{Number(p.feddan) > 0 ? `${p.feddan} فدان` : 'المساحة مش متسجّلة'} · {p.species}</span>
                </span>
              </button>
              <div className="shrink-0">{open || p.status === 'none' ? null : (p.status === 'running' ? <Pill tone="green">شغالة</Pill> : <Pill>مقفولة</Pill>)}</div>
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <button type="button" onClick={() => editPond(p)} className="text-[0.7778rem] font-bold text-green">تعديل</button>
              <button type="button" onClick={() => dropPond(p)} className="text-[0.7778rem] font-bold text-clay">امسح</button>
            </div>
            {open || p.status === 'none' ? null : <div className="mt-3 ff-stats border-t border-line-2 pt-3">
              {(p.status === 'closed'
                ? [['الربح', p.closed ? p.closed.profit : 'مش معروف', p.closed ? 'جنيه' : ''], ['تكلفة الكيلو الفعلية', p.closed ? (p.closed.costPerKg === null || p.closed.costPerKg === undefined ? costPerKgText(null, p.closed.costPerKgWhy) : one(p.closed.costPerKg)) : 'مش معروف', ''], ['خرج', p.closed ? p.closed.kgSold : 'مش معروف', p.closed ? 'كجم' : '']]
                : [['صرفت', p.running ? p.running.cost : 'مش معروف', p.running ? 'جنيه' : ''], ['في الحوض', p.running && p.running.inPondKg !== null && p.running.inPondKg !== undefined ? p.running.inPondKg : 'مش معروف', p.running && p.running.inPondKg !== null && p.running.inPondKg !== undefined ? 'كجم' : ''], ['اليوم', p.running && p.running.day ? p.running.day : 'مش معروف', '']]
              ).map(([l, v, u]) => (
                <div key={l} className="min-w-0">
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                  <div className="mt-0.5 text-[1rem] font-extrabold">
                    <Money value={v} currency={u} />
                  </div>
                </div>
              ))}
            </div>}
          </Card>
        ))}
      </div>
      <div className="mt-3 px-5">
        <AddButton onClick={addNewPond}>ضيف حوض</AddButton>
      </div>
    </div>
  )
}
