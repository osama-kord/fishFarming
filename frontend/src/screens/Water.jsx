import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm, LoadState, usePaged, MoreButton } from '../components/ui'
import Icon from '../components/Icon'
import WaterTurnCard from '../components/WaterTurn'
import { Counted, NOUN, DateText, arDate, timeAr, today } from '../lib/format'
import { bootstrap, addWaterTurn, answerWaterTurn, deleteWaterTurn, listNames } from '../lib/api'
import { useData } from '../lib/useData'
import { TURN_TIMES, sortTurns, turnState, turnWindow, turnDay, tapTime, answerLabel } from '../lib/water'

const timeOptions = [{ value: '', label: 'اختار' }, ...TURN_TIMES.map((t) => ({ value: t, label: timeAr(t) }))]

function statePill(t, now) {
  if (t.answer === 'arrived') return <Pill tone="green">وصلت</Pill>
  if (t.answer === 'missed') return <Pill tone="clay">ماوصلتش</Pill>
  const s = turnState(t, now)
  if (s === 'soon') return <Pill>لسه جاية</Pill>
  return <Pill tone="clay">محدش قال</Pill>
}

export default function Water() {
  const { d, error, reload, setD } = useData()
  const now = new Date()
  const turns = sortTurns(d?.waterTurns || []).reverse()
  const workers = d?.workers || []
  const pg = usePaged(turns.length, 30)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const refresh = async () => setD(await bootstrap({ force: true }))

  const answer = async (t, a) => {
    try {
      await answerWaterTurn(t.id, a)
      showToast(a === 'arrived' ? 'اتسجلت إن المية وصلت' : a === 'missed' ? 'اتسجل إنها ماوصلتش' : 'الرد اترجع، بقت من غير رد')
      await refresh()
    } catch (e) {
      showToast(e?.message || 'مش قادر أسجل الرد', 'error')
    }
  }

  const addTurn = async () => {
    const r = await openSheet({
      title: 'مناوبة مية',
      description: 'اكتب الميعاد اللي المية بتوصلك فيه. التطبيق يفضل يوريهالك على الرئيسية قبل الميعاد وفي وقته.',
      submitLabel: 'احفظ',
      fields: [
        { name: 'worker_id', label: 'مين نازل؟', type: 'select', options: [{ value: '', label: 'اختار العامل' }, ...workers.map((w) => ({ value: String(w.id), label: w.role ? `${w.name} · ${w.role}` : w.name }))], hint: 'اللي هيفتح المية ويراقبها' },
        { name: 'date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'from', label: 'من', type: 'select', options: timeOptions, required: true },
        { name: 'to', label: 'لحد', type: 'select', options: timeOptions, required: true },
        { name: 'source', label: 'المية جاية منين', ...(listNames('water').length ? { type: 'select', options: listNames('water'), defaultValue: listNames('water')[0] } : { type: 'text', required: true }) },
        { name: 'note', label: 'ملاحظة', placeholder: 'مش لازم' },
      ],
      onSubmit: async (v) => {
        if (!v.from || !v.to) throw Object.assign(new Error('اختار وقت المناوبة'), { fieldErrors: { from: !v.from ? 'اختار من امتى' : undefined, to: !v.to ? 'اختار لحد امتى' : undefined } })
        if (String(v.to) <= String(v.from)) throw Object.assign(new Error('وقت النهاية لازم يكون بعد البداية'), { fieldErrors: { to: 'لازم يكون بعد البداية' } })
        await addWaterTurn({ date: v.date || today(), from: v.from, to: v.to, source: v.source || '', note: v.note || null, worker_id: v.worker_id || null })
        return v
      },
    })
    if (r) { showToast('اتسجلت المناوبة'); await refresh() }
  }

  const remove = async (t) => {
    const ok = await askConfirm(`هنمسح مناوبة ${arDate(t.date)} (${turnWindow(t)}). القرايات المرتبطة بيها تفضل موجودة، بس من غير مناوبة.`,
      { danger: true, confirmLabel: 'امسح' })
    if (!ok) return
    try { await deleteWaterTurn(t.id); showToast('اتمسحت المناوبة'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  return (
    <div className="fade-up">
      <div className="px-5 pt-3">
        <WaterTurnCard turns={d.waterTurns} onAnswer={answer} />
        <button type="button" onClick={addTurn}
          className="mt-2.5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-deep text-[0.8333rem] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل مناوبة
        </button>
      </div>

      <SectionHead title="سجل المناوبات" note={turns.length ? <Counted n={turns.length} forms={NOUN.waterTurn} /> : 'مفيش مناوبات'} />
      <div className="grid grid-cols-1 gap-2 px-5">
        {turns.length === 0 ? (
          <EmptyState icon="drop" title="مفيش مناوبات مسجّلة"
            line="سجّل المناوبة بتاريخها ووقتها، والتطبيق يفضل يوريهالك على الرئيسية قبل ميعادها وفي وقته، وتقول وصلت ولا لأ بضغطة." />
        ) : turns.slice(0, pg.cap).map((t) => (
          <Card key={t.id} className="p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0">
                <p className="truncate text-[1rem] font-extrabold">
                  <DateText>{arDate(t.date)}</DateText>
                  <span className="font-semibold text-ink-3"> · <DateText>{turnWindow(t)}</DateText></span>
                </p>
                <p className="text-[0.7778rem] font-semibold text-ink-3">
                  {t.worker ? <>{t.worker} · </> : null}
                  {t.source || 'مش محدد'}
                  {t.note ? ` · ${t.note}` : null}
                </p>
              </div>
              <div className="ms-auto flex flex-none items-center gap-1.5">
                {statePill(t, now)}
                <button type="button" onClick={() => remove(t)} aria-label="امسح"
                  className="grid h-7 w-7 place-items-center rounded-full border border-line text-ink-3">
                  <Icon name="x" size={12} />
                </button>
              </div>
            </div>
            <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
              {t.answer
                ? <>{answerLabel(t)}{t.answeredAt ? <> · اتسجل <DateText>{tapTime(t.answeredAt)}</DateText></> : null}{t.answeredBy ? ` · ${t.answeredBy}` : null}</>
                : turnState(t, now) === 'soon' ? <><DateText>{turnDay(t, now)}</DateText> · لسه ماجتش</> : 'محدش قال وصلت ولا لأ'}
            </p>
            {turnState(t, now) !== 'soon' ? (
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => answer(t, t.answer === 'arrived' ? null : 'arrived')}
                  className={`min-h-9 flex-1 rounded-xl text-[0.7778rem] font-extrabold ${t.answer === 'arrived' ? 'bg-green-soft text-green' : 'border border-line text-ink-2'}`}>
                  وصلت المية
                </button>
                <button type="button" onClick={() => answer(t, t.answer === 'missed' ? null : 'missed')}
                  className={`min-h-9 flex-1 rounded-xl text-[0.7778rem] font-extrabold ${t.answer === 'missed' ? 'bg-clay-soft text-clay' : 'border border-line text-ink-2'}`}>
                  ماوصلتش
                </button>
              </div>
            ) : null}
          </Card>
        ))}
        <MoreButton more={pg.more} onClick={pg.grow} />
      </div>
    </div>
  )
}
