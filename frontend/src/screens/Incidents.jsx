import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, LoadState } from '../components/ui'
import { Num, Money, money, arDate, DateText } from '../lib/format'
import { bootstrap, activeCycleId, setIncidentWorker } from '../lib/api'
import { pickRunningCycle } from '../lib/entries'
import { useData } from '../lib/useData'
import { openEntrySheet } from '../lib/entries'

export default function Incidents() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const list = d.incidents || []
  const workers = d.workers || []
  const total = list.reduce((s, i) => s + i.value, 0)
  const share = d.closed && d.closed.cost ? Math.round((total / d.closed.cost) * 100) : null
  const noWorker = list.filter((i) => !i.workerId).length

  const refresh = async () => { const fresh = await bootstrap({ force: true }); setD(fresh) }

  const addLoss = async () => {
    if (!workers.length) { showToast('ضيف العمال الأول، الحادثة لازم تكون على اسم واحد منهم', 'error'); return }
    const cycleId = await pickRunningCycle(d)
    if (!cycleId) return
    const r = await openEntrySheet({ kind: 'loss', cycleId, workers })
    if (r) await refresh()
  }

  // حادثة قديمة من غير عامل: بتتعيّن على اسم واحد موجود، مش بنخترع عامل
  const assign = async (i) => {
    if (!workers.length) { showToast('ضيف العمال الأول', 'error'); return }
    const r = await openSheet({
      title: `الحادثة على اسم مين؟`,
      description: `${i.title} · ${money(i.value)} جنيه · ${arDate(i.date)}`,
      submitLabel: 'احفظ',
      fields: [{
        name: 'worker_id', label: 'العامل', type: 'select', required: true,
        options: [{ value: '', label: 'اختار العامل' },
          ...workers.map((w) => ({ value: String(w.id), label: w.role ? `${w.name} · ${w.role}` : w.name }))],
      }],
      onSubmit: async (v) => {
        if (!v.worker_id) throw Object.assign(new Error('اختار العامل'), { fieldErrors: { worker_id: 'اختار العامل' } })
        await setIncidentWorker(i.id, Number(v.worker_id))
        return v
      },
    })
    if (r) { showToast('الحادثة بقت على اسم العامل'); await refresh() }
  }

  return (
    <div>
      <SectionHead title="الكوارث والخساير" note={<><Num>{list.length}</Num> حوادث</>} />
      <div className="px-5">
        <Card className="bg-clay-soft/60 p-4">
          <div className="text-[0.7778rem] font-semibold text-clay">خساير الموسم</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <b className="money text-[1.6667rem] font-black text-clay">{money(total)}</b>
            <span className="text-[0.8333rem] font-semibold text-clay/80">جنيه</span>
          </div>
          <p className="mt-0.5 text-[0.7778rem] font-semibold text-clay/90">
            {share !== null ? <>يعني <Num>{share}%</Num> من تكلفة الدورة اللي قفلت، وطالع من الربح على طول</> : 'طالع من الربح على طول'}
          </p>
        </Card>
        {noWorker ? (
          <button type="button" onClick={() => assign(list.find((i) => !i.workerId))}
            className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-clay/40 bg-clay-soft text-[0.8333rem] font-extrabold text-clay">
            <Icon name="user" size={15} /> فيه <Num>{noWorker}</Num> حادثة من غير عامل — عيّنها
          </button>
        ) : null}
      </div>

      <SectionHead title="الحوادث" note="الأحدث الأول" />
      {list.length === 0 ? (
        <EmptyState icon="alert" title="مفيش كوارث مسجّلة" line="لو حصل نفوق أو سرقة، سجّلها هنا عشان تتحسب في التكلفة وعلى اسم اللي مسؤول." />
      ) : (
        <div className="grid grid-cols-1 gap-2 px-5">
          {list.map((i) => (
            <Card key={i.id} className="p-3.5">
              <div className="flex items-start gap-3">
                <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-clay-soft text-clay"><Icon name="alert" size={17} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[1rem] font-extrabold">{i.title}</p>
                    <Pill tone="clay">{i.cause}</Pill>
                  </div>
                  <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                    <DateText>{arDate(i.date)}</DateText>{i.detail ? <> · {i.detail}</> : null}
                  </p>
                </div>
                <div className="text-end text-[1rem] font-extrabold text-clay"><Money value={i.value} currency="" /></div>
              </div>
              <div className="mt-2 flex items-center gap-2 border-t border-line-2 pt-2">
                {i.workerId ? (
                  <span className="inline-flex items-center gap-1.5 text-[0.7778rem] font-extrabold text-ink-2">
                    <Icon name="user" size={13} className="text-ink-3" /> على اسم {i.worker}
                  </span>
                ) : (
                  <span className="text-[0.7778rem] font-bold text-clay">من غير عامل</span>
                )}
                <button type="button" onClick={() => assign(i)}
                  className="ms-auto min-h-8 rounded-lg border border-line px-2.5 text-[0.7778rem] font-bold text-ink-2">
                  {i.workerId ? 'غيّر العامل' : 'عيّن العامل'}
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-3 px-5 pb-4">
        <button type="button" onClick={addLoss}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-clay/40 bg-clay-soft text-[0.8333rem] font-extrabold text-clay">
          <Icon name="plus" size={16} /> سجّل كارثة
        </button>
      </div>
    </div>
  )
}
