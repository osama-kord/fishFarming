import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import Icon from '../components/Icon'
import { Num, money, Counted, NOUN, arDate, today, DateText } from '../lib/format'
import { bootstrap, addDrying, updateDrying, deleteDrying } from '../lib/api'
import { useData } from '../lib/useData'

// التجفيف: الحوض بيفضل فاضي بين الحصاد والتسكينة اللي بعده. الفترة دي مش بتتحسب في أي دورة،
// فهي اللي بتخلي الدورة الجديدة تبان كأنها بدأت متأخرة من غير سبب. هنا بنسجلها وبنعد أيامها.
export default function Drying() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const ponds = d.ponds || []
  const dryings = d.dryings || []
  const empty = d.emptyPonds || []
  const refresh = async () => setD(await bootstrap({ force: true }))

  // القفلة بتبدأ من يوم الحصاد. لو مفيش طلعة مسجلة، من آخر يوم في دورة قفلت على الحوض.
  const startOf = (pondId) => {
    const hs = (d.harvests || [])
      .filter((h) => Number(h.pondId) === Number(pondId))
      .map((h) => h.date)
      .filter(Boolean)
      .sort()
    if (hs.length) return hs[hs.length - 1]
    const ends = (d.cycles || [])
      .filter((c) => Number(c.pond_id) === Number(pondId) && c.status === 'closed')
      .map((c) => c.end_date)
      .filter(Boolean)
      .sort()
    return ends.length ? ends[ends.length - 1] : today()
  }

  const sheet = async (rec, pondId) => {
    const isNew = !rec
    const opts = ponds.map((p) => ({ value: String(p.id), label: p.name }))
    const chosen = rec ? rec.pondId : (pondId || ponds[0]?.id)
    const fields = []
    if (isNew) {
      fields.push({ name: 'pond_id', label: 'الحوض', type: 'select', options: opts, required: true, defaultValue: String(chosen || '') })
    }
    fields.push(
      { name: 'from_date', label: 'من إمتى الحوض قافل', type: 'date', required: true, defaultValue: rec?.from || startOf(chosen), hint: 'يوم الحصاد أو اليوم اللي الحوض فضى' },
      { name: 'to_date', label: 'آخر يوم تجفيف', type: 'date', defaultValue: rec?.to || '', hint: 'لو التجفيف خلص' },
      { name: 'treatments', label: 'عملت إيه', type: 'text', defaultValue: rec?.treatments || '', placeholder: 'جير، شمس، ملح…' },
      { name: 'ready_date', label: 'بقى جاهز للتسكين امتى', type: 'date', allowFuture: true, defaultValue: rec?.ready || '', hint: 'اليوم اللي ينفع تسكّن فيه' },
      { name: 'cost', label: 'اتصرف عليه (جنيه)', type: 'number', defaultValue: rec?.cost ? String(rec.cost) : '', hint: 'لو دفعت حاجة، اكتبها' },
      { name: 'note', label: 'ملاحظة', placeholder: 'مش لازم' },
    )
    const res = await openSheet({
      title: isNew ? 'سجّل تجفيف' : 'عدّل التجفيف',
      description: isNew
        ? 'من يوم ما الحوض فضى لحد ما يبقى جاهز. الأيام بتتحسب لوحدها، والتطبيق يقولك الحوض قعد فاضي كام يوم.'
        : `${rec.pondName} · قافل من ${arDate(rec.from)}`,
      submitLabel: isNew ? 'احفظ' : 'احفظ التعديل',
      fields,
      onSubmit: async (v) => {
        if (!v.from_date) throw Object.assign(new Error('اكتب من إمتى الحوض قافل'), { fieldErrors: { from_date: 'مطلوب' } })
        const body = {
          from_date: v.from_date,
          to_date: v.to_date || '',
          ready_date: v.ready_date || '',
          treatments: v.treatments || '',
          cost: v.cost ? +v.cost : 0,
          note: v.note || '',
        }
        if (isNew) await addDrying({ ...body, pond_id: +v.pond_id })
        else await updateDrying(rec.id, body)
        return v
      },
    })
    if (res) { showToast(isNew ? 'اتسجل التجفيف' : 'اتحفظ التعديل'); await refresh() }
  }

  // اللي بيخلص على طول: الحوض بقى جاهز النهاردة
  const readyNow = async (rec) => {
    try {
      await updateDrying(rec.id, { ready_date: today(), ...(rec.to ? {} : { to_date: today() }) })
      showToast('اتسجل إن الحوض بقى جاهز')
      await refresh()
    } catch (e) {
      showToast(e?.message || 'مش قادر أسجل', 'error')
    }
  }

  const remove = async (rec) => {
    const ok = await askConfirm(`هنمسح تجفيف ${rec.pondName} من ${arDate(rec.from)}. التسكينات المسجلة تفضل زي ما هي، بس من غير قفلة.`, { danger: true, confirmLabel: 'امسح' })
    if (!ok) return
    try { await deleteDrying(rec.id); showToast('اتمسح التجفيف'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  return (
    <div className="fade-up">
      <div className="px-5 pt-3">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[0.8333rem] font-extrabold">{empty.length ? 'الحوض فاضي دلوقتي' : 'مفيش حوض فاضي'}</p>
            {empty.length === 0
              ? null
              : empty.length === 1
                ? <Pill tone="clay">حوض فاضي</Pill>
                : <Pill tone="clay"><Counted n={empty.length} forms={NOUN.pond} /></Pill>}
          </div>
          {empty.length ? (
            <div className="mt-2 grid gap-1.5">
              {empty.map((e) => (
                <div key={e.pondId} className="flex items-center gap-2 rounded-xl border border-line-2 bg-paper-2/50 px-2.5 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[0.8333rem] font-extrabold">{e.pondName}</p>
                    <p className="text-[0.7778rem] font-semibold text-ink-3">
                      قافل من <DateText>{arDate(e.since)}</DateText> · {e.ready ? 'جاهز ومستني التسكين' : 'لسه بيتجفف'}
                    </p>
                  </div>
                  <div className="ms-auto flex-none text-end">
                    <p className="text-[1.1111rem] font-extrabold leading-5"><Num>{e.days}</Num></p>
                    <p className="text-[0.7778rem] font-semibold text-ink-3">يوم فاضي</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              كل الأحواض شغالة. أول ما حوض يفضى سجّل القفلة، والتطبيق يعد الأيام لوحده.
            </p>
          )}
        </Card>
        <button type="button" onClick={() => sheet(null, empty[0]?.pondId)}
          className="mt-2.5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-deep text-[0.8333rem] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل تجفيف
        </button>
      </div>

      <SectionHead title="التجفيف المسجّل" note={dryings.length ? <Counted n={dryings.length} forms={NOUN.drying} /> : 'مفيش تجفيف مسجّل'} />
      <div className="grid grid-cols-1 gap-2 px-5 pb-4">
        {dryings.length === 0 ? (
          <EmptyState icon="sun" title="مفيش تجفيف مسجّل"
            line="بعد الحصاد الحوض بيفضل فاضي شوية. سجّل من إمتى وهو قافل وإمتى بقى جاهز، والتطبيق يوريك الحوض قعد فاضي كام يوم، ويقولك أنهي حوض واقف فاضي دلوقتي." />
        ) : dryings.map((x) => (
          <Card key={x.id} className="p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0">
                <p className="truncate text-[1rem] font-extrabold">{x.pondName}</p>
                <p className="text-[0.7778rem] font-semibold text-ink-3">
                  من <DateText>{arDate(x.from)}</DateText>
                  {x.to ? <> لـ<DateText>{arDate(x.to)}</DateText></> : null}
                  {x.ready ? <> · جاهز <DateText>{arDate(x.ready)}</DateText></> : null}
                </p>
              </div>
              <div className="ms-auto flex-none">
                {x.empty ? <Pill tone="clay">لسه فاضي</Pill> : <Pill tone="green">اتسكن</Pill>}
              </div>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-dashed border-line-2 bg-paper-2/50 px-2.5 py-2">
              {[
                ['قعد فاضي', String(x.days ?? '—'), 'يوم'],
                ['لحد ما بقى جاهز', x.daysReady === null || x.daysReady === undefined ? '—' : String(x.daysReady), x.daysReady === null || x.daysReady === undefined ? '' : 'يوم'],
                ['اتصرف عليه', x.cost ? money(x.cost) : '—', x.cost ? 'جنيه' : ''],
              ].map(([l, v, u], i) => (
                <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                  <div className="mt-0.5 text-[0.8333rem] font-extrabold"><Num>{v}</Num>{u ? <span className="text-[0.7em] font-semibold opacity-70"> {u}</span> : null}</div>
                </div>
              ))}
            </div>

            {x.treatments ? <p className="mt-1.5 text-[0.7778rem] font-semibold text-ink-2">عملت: {x.treatments}</p> : null}
            {x.note ? <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{x.note}</p> : null}
            {x.restocked ? (
              <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
                اتسكن <DateText>{arDate(x.restocked.date)}</DateText> — الدورة بدأت من هنا.
              </p>
            ) : null}
            {x.cost ? (
              <p className="mt-1 text-[0.7778rem] font-semibold leading-5 text-ink-3">
                تكلفة التجفيف مسجلة هنا، ومش محسوبة على أي دورة.
              </p>
            ) : null}

            <div className="mt-2 flex items-center gap-2">
              {x.empty && !x.ready ? (
                <button type="button" onClick={() => readyNow(x)}
                  className="min-h-9 flex-1 rounded-xl bg-green-soft text-[0.7778rem] font-extrabold text-green">بقى جاهز النهاردة</button>
              ) : null}
              <button type="button" onClick={() => sheet(x)}
                className="min-h-9 flex-1 rounded-xl border border-line text-[0.7778rem] font-bold text-ink-2">عدّل</button>
              <button type="button" onClick={() => remove(x)} aria-label="امسح"
                className="grid h-9 w-9 flex-none place-items-center rounded-xl border border-line text-ink-3">
                <Icon name="x" size={12} />
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
