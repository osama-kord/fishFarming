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

  // جسم المية: الحوض لوحده، ولا الأحواض المتوصلة مع بعض.
  // المتوصلين بيتحاسبوا مع بعض، وكل حوض بيفضل بماله: مية وعلاج وتجفيف ومواتير.
  const groups = (d.groups && d.groups.length)
    ? d.groups
    : (d.ponds || []).map((p) => ({ key: p.id, ids: [p.id], names: [p.name], size: 1, label: p.name }))
  const mode = d.farm?.pondMode || 'separate'
  const unitCycle = (g, status) => (d.cycles || []).filter((c) => c.status === status && (g.size > 1
    ? Number(c.groupKey) === Number(g.key)
    : Number(c.pond_id) === Number(g.ids[0]))).pop() || null

  const startUnit = async (g) => {
    const label = g.label || g.names.join(' + ')
    const r = await openSheet({
      title: g.size > 1 ? `دورة ${label}` : 'دورة جديدة',
      description: g.size > 1
        ? `${label} متوصلين مع بعض، فالدورة على الجسم ده كله: العدد والوزن والعلف والفلوس عليهم مع بعض.`
        : 'الدورة على الحوض ده لوحده.',
      fields: [
        { name: 'name', label: 'اسم الدورة', defaultValue: g.size > 1 ? `دورة ${label}` : 'دورة جديدة' },
        { name: 'start_date', label: 'تاريخ البداية', type: 'date', defaultValue: today() },
      ],
      submitLabel: 'ابدأ',
      onSubmit: async (v) => {
        await startCycle(g.size > 1
          ? { group_key: g.key, name: v.name || `دورة ${label}`, start_date: v.start_date }
          : { pond_id: g.ids[0], name: v.name || 'دورة جديدة', start_date: v.start_date })
        return v
      },
    })
    if (r) { showToast('الدورة بدأت'); await refresh() }
  }

  const addNewPond = async () => {
    const r = await openPondSheet({ fishTypes: d.fishTypes })
    if (r) await refresh()
  }
  const editPond = async (pond) => {
    const r = await openPondSheet({ pond, fishTypes: d.fishTypes })
    if (r) await refresh()
  }
  const dropPond = async (pond) => {
    if (await removePond(pond)) await refresh()
  }

  // كارت مجموعة: أحواض متوصلة مع بعض = جسم مية واحد
  const groupCard = (g) => {
    const pondsIn = (d.ponds || []).filter((p) => g.ids.includes(Number(p.id)))
    const feddan = pondsIn.reduce((s, p) => s + (Number(p.feddan) || 0), 0)
    const run = unitCycle(g, 'running')
    const done = unitCycle(g, 'closed')
    const label = g.label || g.names.join(' + ')
    const stats = run
      ? [['صرفت', <Money key="c" value={run.totals.cost} />], ['في الأحواض', run.totals.inPondKg === null || run.totals.inPondKg === undefined ? 'مش معروف' : <><Num key="k">{money(run.totals.inPondKg)}</Num> كجم</>], ['اليوم', run.day === null || run.day === undefined ? 'مش معروف' : <Num key="d">{run.day}</Num>]]
      : done
        ? [['الربح', <Money key="p" value={done.totals.profit} />], ['تكلفة الكيلو الفعلية', (done.totals.costPerKg === null || done.totals.costPerKg === undefined) ? costPerKgText(null, done.totals.costPerKgWhy) : <Num key="k">{one(done.totals.costPerKg)}</Num>], ['خرج', <><Num key="s">{money(done.totals.kgSold)}</Num> كجم</>]]
        : null
    return (
      <Card key={`g${g.key}`} className="p-4">
        <div className="flex items-start gap-2">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-green-soft text-green"><Icon name="pond" size={17} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[1rem] font-extrabold leading-6">{label}</p>
            <p className="text-[0.7778rem] font-semibold text-ink-3">
              متوصلين مع بعض · <Counted n={pondsIn.length} forms={NOUN.pond} />{feddan > 0 ? <> · <Counted n={feddan} forms={NOUN.feddan} /></> : null}
            </p>
          </div>
          <div className="shrink-0">{run ? <Pill tone="green">شغالة</Pill> : done ? <Pill>مقفولة</Pill> : null}</div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {pondsIn.map((p) => (
            <button key={p.id} type="button" onClick={() => onTab(`pond:${p.id}`)}
              className="rounded-lg border border-line bg-paper-2 px-2 py-1 text-[0.7778rem] font-bold text-deep-ink">
              {p.name}
            </button>
          ))}
        </div>
        {stats ? (
          <div className="mt-3 ff-stats border-t border-line-2 pt-3">
            {stats.map(([l, v]) => (
              <div key={l} className="min-w-0">
                <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                <div className="mt-0.5 text-[1rem] font-extrabold">{v}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-[0.7778rem] font-semibold leading-6 text-ink-3">مفيش دورة على الأحواض دي لسه.</p>
        )}
        {run ? (
          <button type="button" onClick={() => onTab(`pond:${g.ids[0]}`)}
            className="mt-2 min-h-10 w-full rounded-xl border border-line text-[0.7778rem] font-extrabold text-deep-ink">
            افتح الدورة
          </button>
        ) : (
          <button type="button" onClick={() => startUnit(g)}
            className="mt-2 min-h-10 w-full rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">
            ابدأ دورة على {label}
          </button>
        )}
      </Card>
    )
  }

  const singleCard = (p) => (
    <Card key={`p${p.id}`} className="p-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => onTab(`pond:${p.id}`)} className="flex min-w-0 flex-1 items-center gap-2 text-start">
          <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-green-soft text-green"><Icon name="pond" size={17} /></span>
          <span className="min-w-0">
            <span className="block truncate text-[1rem] font-extrabold">{p.name}</span>
            <span className="block truncate text-[0.7778rem] font-semibold text-ink-3">{Number(p.feddan) > 0 ? `${p.feddan} فدان` : 'المساحة مش متسجّلة'} · {p.species}</span>
          </span>
        </button>
        <div className="shrink-0">{p.status === 'none' ? null : (p.status === 'running' ? <Pill tone="green">شغالة</Pill> : <Pill>مقفولة</Pill>)}</div>
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <button type="button" onClick={() => editPond(p)} className="text-[0.7778rem] font-bold text-green">تعديل</button>
        <button type="button" onClick={() => dropPond(p)} className="text-[0.7778rem] font-bold text-clay">امسح</button>
        {p.openNext ? <span className="ms-auto text-[0.7778rem] font-semibold text-ink-3">متوصل باللي بعده</span> : null}
      </div>
      {p.status === 'none' ? null : (
        <div className="mt-3 ff-stats border-t border-line-2 pt-3">
          {(p.status === 'closed'
            ? [['الربح', p.closed ? p.closed.profit : 'مش معروف', p.closed ? 'جنيه' : ''], ['تكلفة الكيلو الفعلية', p.closed ? (p.closed.costPerKg === null || p.closed.costPerKg === undefined ? costPerKgText(null, p.closed.costPerKgWhy) : one(p.closed.costPerKg)) : 'مش معروف', ''], ['خرج', p.closed ? p.closed.kgSold : 'مش معروف', p.closed ? 'كجم' : '']]
            : [['صرفت', p.running ? p.running.cost : 'مش معروف', p.running ? 'جنيه' : ''], ['في الحوض', p.running && p.running.inPondKg !== null && p.running.inPondKg !== undefined ? p.running.inPondKg : 'مش معروف', p.running && p.running.inPondKg !== null && p.running.inPondKg !== undefined ? 'كجم' : ''], ['اليوم', p.running && p.running.day !== null && p.running.day !== undefined ? p.running.day : 'مش معروف', '']]
          ).map(([l, v, u]) => (
            <div key={l} className="min-w-0">
              <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
              <div className="mt-0.5 text-[1rem] font-extrabold">
                <Money value={v} currency={u} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )

  return (
    <div className="fade-up">
      <SectionHead title="الأحواض" note={<><Counted n={d.ponds.length} forms={NOUN.pond} /> · <Counted n={d.farm.feddan} forms={NOUN.feddan} /></>} />
      {mode !== 'separate' ? (
        <div className="px-5 pb-2">
          <Card className="p-3.5">
            <p className="text-[0.9444rem] font-extrabold">
              {mode === 'open' ? 'الأحواض مفتوحة على بعضها' : 'الأحواض مختلطة'}
            </p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              {mode === 'open'
                ? 'كل الأحواض جسم مية واحد: العدد والوزن والعلف والفلوس بيتحسبوا عليهم مع بعض، وكل حوض بيفضل بماله — مية وعلاج وتجفيف ومواتير.'
                : <>بعض الأحواض متوصلة مع بعض وبعضها لوحده: {groups.map((g) => g.label || g.names.join(' + ')).join(' · ')}. المتوصلين بيتحاسبوا مع بعض، وكل حوض بيفضل بماله من مية وعلاج.</>}
            </p>
          </Card>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2.5 px-5">
        {groups.map((g) => (g.size > 1 ? groupCard(g) : singleCard((d.ponds || []).find((p) => Number(p.id) === Number(g.ids[0])) || { id: g.ids[0], name: g.names[0] || '', feddan: 0, species: '', status: 'none' })))}
      </div>
      <div className="mt-3 px-5">
        <AddButton onClick={addNewPond}>ضيف حوض</AddButton>
      </div>
    </div>
  )
}
