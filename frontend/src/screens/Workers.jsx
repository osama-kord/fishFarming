import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Num, Money, money, arDateFull, Counted, NOUN, DateText, today } from '../lib/format'
import { bootstrap, addWorker, updateWorker, deleteWorker, payWorker } from '../lib/api'
import { useData } from '../lib/useData'

// العمال: اسم ومرتب شهري، واللي اتدفع بيتسجل مصروف على الدورة،
// والباقي ليه بيبان هنا وفي الفلوس.
export default function Workers() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const workers = d.workers || []
  const due = workers.reduce((s, w) => s + Math.max(0, w.due), 0)
  const paid = workers.reduce((s, w) => s + w.paid, 0)

  const refresh = async () => { const fresh = await bootstrap(); setD(fresh) }

  const addOne = async () => {
    const r = await openSheet({
      title: 'ضيف عامل',
      description: 'المرتب بيتحسب مستحق كل شهر، والدفعة بتتسجل مصروف على الدورة.',
      fields: [
        { name: 'name', label: 'اسم العامل', required: true, placeholder: 'مثال: محمود' },
        { name: 'salary', label: 'المرتب في الشهر (جنيه)', type: 'number', required: true },
        { name: 'hired_on', label: 'اشتغل من', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await addWorker({ name: v.name, salary: +v.salary, hired_on: v.hired_on }); return v },
    })
    if (r) { showToast('اتضاف العامل'); await refresh() }
  }

  const pay = async (w) => {
    const r = await openSheet({
      title: `دفعة لـ ${w.name}`,
      description: w.due > 0 ? `المستحق عليه ${money(w.due)} جنيه` : 'دفعة زيادة عن المستحق',
      fields: [
        { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true, defaultValue: w.due > 0 ? String(Math.round(w.due)) : '' },
        { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'note', label: 'ملاحظة (اختياري)', placeholder: 'مرتب شهر نوفمبر' },
      ],
      submitLabel: 'سجّل الدفعة',
      onSubmit: async (v) => { await payWorker(w.id, { amount: +v.amount, entry_date: v.entry_date, note: v.note || null }); return v },
    })
    if (r) { showToast('اتسجلت الدفعة على الدورة'); await refresh() }
  }

  const editOne = async (w) => {
    const r = await openSheet({
      title: `عدّل ${w.name}`,
      fields: [
        { name: 'name', label: 'الاسم', defaultValue: w.name, required: true },
        { name: 'salary', label: 'المرتب في الشهر (جنيه)', type: 'number', defaultValue: String(w.salary) },
        { name: 'hired_on', label: 'اشتغل من', type: 'date', defaultValue: w.hiredOn || today() },
        { name: 'active', label: 'شغال دلوقتي؟', type: 'select', options: [{ value: '1', label: 'شغال' }, { value: '0', label: 'مش شغال' }], defaultValue: String(w.active) },
      ],
      submitLabel: 'احفظ التعديل',
      onSubmit: async (v) => { await updateWorker(w.id, { name: v.name, salary: +v.salary, hired_on: v.hired_on, active: +v.active }); return v },
    })
    if (r) { showToast('اتحفظ التعديل'); await refresh() }
  }

  const removeOne = async (w) => {
    if (!(await askConfirm(`هتمسح ${w.name} من العمال. الحساب اللي اتسجل مش هيتمسح.`, { danger: true, confirmLabel: 'امسح' }))) return
    try {
      await deleteWorker(w.id)
      showToast('اتمسح العامل')
      await refresh()
    } catch (e) {
      showToast(e?.message || 'مش قادر أمسح العامل', 'error')
    }
  }

  return (
    <div>
      <SectionHead title="العمال" note={<Counted n={workers.length} forms={NOUN.worker} />} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[11.5px] font-semibold text-ink-3">فاضل لهم</div>
              <div className="mt-0.5 text-[24px] font-extrabold"><Money value={due} /></div>
            </div>
            <div className="text-end">
              <div className="text-[11.5px] font-semibold text-ink-3">اتدفع</div>
              <div className="mt-0.5 text-[14px] font-extrabold text-ink-2"><Money value={paid} /></div>
            </div>
          </div>
          <p className="mt-2 border-t border-line-2 pt-2 text-[11.5px] font-semibold leading-5 text-ink-3">
            كل دفعة بتتسجل مصروف على الدورة الشغالة، فبتدخل في تكلفة الكيلو.
          </p>
        </Card>
      </div>

      <SectionHead title="اللي في المزرعة" note="اضغط على العامل تسجّل له دفعة" />
      <div className="grid gap-2 px-5">
        {workers.length === 0 ? (
          <Card className="p-4 text-center">
            <p className="text-[13.5px] font-extrabold">مفيش عمال مسجّلين</p>
            <p className="mt-1 text-[11.5px] font-semibold text-ink-3">ضيف اسم ومرتب، والنظام يحسب اللي ليه واللي اتدفع.</p>
          </Card>
        ) : workers.map((w) => (
          <Card key={w.id} className={`p-3.5 ${w.active ? '' : 'opacity-70'}`}>
            <div className="flex items-start gap-3">
              <button type="button" onClick={() => pay(w)} aria-label={`دفعة لـ ${w.name}`}
                className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-green-soft text-green">
                <Icon name="user" size={17} />
              </button>
              <button type="button" onClick={() => pay(w)} className="min-w-0 flex-1 text-start">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13.5px] font-extrabold">{w.name}</p>
                  {!w.active ? <Pill>موقوف</Pill> : null}
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-3">
                  <Num>{money(w.salary)}</Num> جنيه في الشهر · اتدفع <Num>{money(w.paid)}</Num>
                  {w.payments.length ? <> · آخر دفعة <DateText>{arDateFull(w.payments[0].date)}</DateText></> : null}
                </p>
              </button>
              <div className="text-end">
                <div className={`text-[14px] font-extrabold ${w.due > 0 ? 'text-clay' : 'text-green'}`}>
                  {w.due > 0 ? <Money value={w.due} currency="" /> : w.due < 0 ? `+${money(-w.due)}` : '—'}
                </div>
                <div className="text-[10.5px] font-bold text-ink-3">{w.due > 0 ? 'فاضل له' : w.due < 0 ? 'زيادة' : 'متساوي'}</div>
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-2 border-t border-line-2 pt-2">
              <button type="button" onClick={() => pay(w)}
                className="min-h-9 rounded-lg bg-deep px-3 text-[12px] font-extrabold text-white">سجّل دفعة</button>
              <button type="button" onClick={() => editOne(w)}
                className="min-h-9 rounded-lg border border-line px-3 text-[12px] font-bold text-ink-2">عدّل</button>
              <button type="button" onClick={() => removeOne(w)}
                className="ms-auto min-h-9 rounded-lg border border-line px-3 text-[12px] font-bold text-clay">امسح</button>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-3 px-5">
        <button type="button" onClick={addOne}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-surface text-[13px] font-bold text-ink-2">
          <Icon name="plus" size={16} /> ضيف عامل
        </button>
      </div>
    </div>
  )
}
