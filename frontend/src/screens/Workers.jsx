import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Num, Money, money, arDateFull, Counted, NOUN, countedText, DateText, today } from '../lib/format'
import { bootstrap, addWorker, updateWorker, deleteWorker, payWorker, listNames, listOptions } from '../lib/api'
import { useData } from '../lib/useData'

// وظايف العمال وطريقة الأجر جايين من قوايم المزرعة. طريقة الأجر ليها أكواد
// محفوظة على العامل (month/day/sale_pct) فالاسم في الليستة بيتطابق بالكود.
const PAY_CODES = [
  { value: 'month', label: 'شهري' },
  { value: 'day', label: 'باليوم' },
  { value: 'sale_pct', label: 'نسبة من البيعة' },
]
const roleOptions = () => listNames('worker_role').map((n) => ({ value: n, label: n }))
const payOptions = () => listOptions('pay_kind', PAY_CODES, 'month')

const payKindLabel = (k) => {
  const hit = payOptions().find((p) => p.value === k)
  if (hit) return hit.label
  return k === 'day' ? 'باليوم' : k === 'sale_pct' ? 'نسبة من البيعة' : 'شهري'
}

// إزاي أجره بيتحسب، مكتوب بالعامية على كل عامل
function payLine(w) {
  const rate = <Num>{money(w.rate)}</Num>
  if (w.payKind === 'day') return <>باليوم بـ {rate} جنيه</>
  if (w.payKind === 'sale_pct') return <>نسبة {rate}% من البيعة</>
  return <>{rate} جنيه في الشهر</>
}

// العمال والغفير: اسم ووظيفة وأجر، واللي اتدفع بيتسجل مصروف على الدورة.
// نصيب العامل من البيعة بيتحسب مصروف لوحده، والحوادث بتتعلم على اسمه.
export default function Workers() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const workers = d.workers || []
  const known = workers.filter((w) => w.due !== null)
  const due = known.reduce((s, w) => s + Math.max(0, w.due), 0)
  const paid = workers.reduce((s, w) => s + w.paid, 0)
  const unknownCount = workers.length - known.length

  const refresh = async () => { const fresh = await bootstrap({ force: true }); setD(fresh) }

  const workerFields = (w) => [
    { name: 'name', label: 'الاسم', required: true, defaultValue: w?.name || '', placeholder: 'مثال: محمود' },
    { name: 'role', label: 'وظيفته', ...(roleOptions().length ? { type: 'select', options: roleOptions(), defaultValue: w?.role || roleOptions()[0].value } : { type: 'text', defaultValue: w?.role || '' }) },
    { name: 'phone', label: 'رقمه (اختياري)', ltr: true, defaultValue: w?.phone || '', placeholder: '01xxxxxxxxx' },
    { name: 'pay_kind', label: 'بيتقاضى إزاي', type: 'select', options: payOptions(), defaultValue: w?.payKind || (payOptions()[0]?.value || 'month') },
    { name: 'salary', label: 'الأجر أو النسبة', type: 'number', defaultValue: w ? String(w.rate) : '', required: true,
      hint: 'شهري: جنيه في الشهر · باليوم: جنيه في اليوم · بالنسبة: % من البيعة' },
    { name: 'hired_on', label: 'من تاريخ', type: 'date', defaultValue: w?.hiredOn || today(), hint: 'يوم / شهر / سنة' },
  ]

  const addOne = async () => {
    const r = await openSheet({
      title: 'ضيف عامل',
      description: 'الوظيفة وطريقة الأجر بتفرق: الشهري بيستحق كل شهر، وصاحب النسبة بياخد نصيبه من البيعة.',
      fields: workerFields(null),
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await addWorker({ name: v.name, role: v.role, phone: v.phone || '', pay_kind: v.pay_kind, salary: +v.salary, hired_on: v.hired_on })
        return v
      },
    })
    if (r) { showToast('اتضاف العامل'); await refresh() }
  }

  const pay = async (w) => {
    const r = await openSheet({
      title: `دفعة لـ ${w.name}`,
      description: w.due === null
        ? 'المستحق مش معروف (أجره باليوم وأيامه مش مسجلة). اللي هتسجله هنا بيتحسب مدفوع.'
        : w.due > 0 ? `المستحق عليه ${money(w.due)} جنيه` : 'دفعة زيادة عن المستحق',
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
      fields: [...workerFields(w),
        { name: 'active', label: 'شغال دلوقتي؟', type: 'select', options: [{ value: '1', label: 'شغال' }, { value: '0', label: 'مش شغال' }], defaultValue: String(w.active) }],
      submitLabel: 'احفظ التعديل',
      onSubmit: async (v) => {
        await updateWorker(w.id, {
          name: v.name, role: v.role, phone: v.phone || '', pay_kind: v.pay_kind,
          salary: +v.salary, hired_on: v.hired_on, active: +v.active,
        })
        return v
      },
    })
    if (r) { showToast('اتحفظ التعديل'); await refresh() }
  }

  const removeOne = async (w) => {
    if (!(await askConfirm(`هتمسح ${w.name} من العمال. الدفعات والحوادث اللي اتسجلت مش هتتمسح.`, { danger: true, confirmLabel: 'امسح' }))) return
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
      <SectionHead title="العمال والغفير" note={<Counted n={workers.length} forms={NOUN.worker} />} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">فاضل لهم</div>
              <div className="mt-0.5 text-[1.5556rem] font-extrabold"><Money value={due} /></div>
            </div>
            <div className="text-end">
              <div className="text-[0.7778rem] font-semibold text-ink-3">اتدفع</div>
              <div className="mt-0.5 text-[1rem] font-extrabold text-ink-2"><Money value={paid} /></div>
            </div>
          </div>
          <p className="mt-2 border-t border-line-2 pt-2 text-[0.7778rem] font-semibold leading-5 text-ink-3">
            كل دفعة بتتسجل مصروف على الدورة الشغالة، فبتدخل في تكلفة الكيلو.
            {unknownCount ? <> الرقم فوق مش شامل <Num>{unknownCount}</Num> أجره باليوم وأيامه مش مسجلة.</> : null}
          </p>
        </Card>
      </div>

      <SectionHead title="اللي في المزرعة" note="اضغط على العامل تسجّل له دفعة" />
      <div className="grid grid-cols-1 gap-2 px-5">
        {workers.length === 0 ? (
          <Card className="p-4 text-center">
            <p className="text-[1rem] font-extrabold">مفيش عمال مسجّلين</p>
            <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">ضيف الاسم والوظيفة وطريقة الأجر، والنظام يحسب اللي ليه واللي اتدفع.</p>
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
                  <p className="truncate text-[1rem] font-extrabold">{w.name}</p>
                  <Pill>{w.role}</Pill>
                  {!w.active ? <Pill tone="clay">موقوف</Pill> : null}
                </div>
                <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                  {payLine(w)}
                  {w.hiredOn ? <> · من <DateText>{arDateFull(w.hiredOn)}</DateText></> : null}
                  {w.payments.length ? <> · آخر دفعة <DateText>{arDateFull(w.payments[0].date)}</DateText></> : null}
                </p>
              </button>
              <div className="text-end">
                <div className={`text-[1rem] font-extrabold ${w.due === null ? 'text-ink-3' : w.due > 0 ? 'text-clay' : 'text-green'}`}>
                  {w.due === null ? 'مش معروف' : w.due > 0 ? <Money value={w.due} currency="" /> : w.due < 0 ? `+${money(-w.due)}` : '—'}
                </div>
                <div className="text-[0.7778rem] font-bold text-ink-3">{w.due === null ? 'أيامه مش مسجلة' : w.due > 0 ? 'فاضل له' : w.due < 0 ? 'زيادة' : 'متساوي'}</div>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line-2 pt-2">
              {[
                ['نصيبه من البيع', money(w.shares), w.salesCount ? countedText(w.salesCount, NOUN.sale) : 'مفيش بيع'],
                ['اتدفع له', money(w.paid), w.payments.length ? 'دفعات مسجلة' : 'مفيش دفعات'],
                ['حوادث على اسمه', w.incidents ? money(w.incidentValue) : '—', w.incidents ? countedText(w.incidents, NOUN.incident) : 'مفيش'],
              ].map(([l, v, sub], i) => (
                <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                  <div className="mt-0.5 text-[0.8333rem] font-extrabold"><Num>{v}</Num></div>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{sub}</div>
                </div>
              ))}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => pay(w)}
                className="min-h-9 rounded-lg bg-deep px-3 text-[0.7778rem] font-extrabold text-white">سجّل دفعة</button>
              <button type="button" onClick={() => editOne(w)}
                className="min-h-9 rounded-lg border border-line px-3 text-[0.7778rem] font-bold text-ink-2">عدّل</button>
              {w.phone ? (
                <a href={`tel:${w.phone}`} className="min-h-9 rounded-lg border border-line px-3 text-[0.7778rem] font-bold text-ink-2 leading-9">اتصل</a>
              ) : null}
              <button type="button" onClick={() => removeOne(w)}
                className="ms-auto min-h-9 rounded-lg border border-line px-3 text-[0.7778rem] font-bold text-clay">امسح</button>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-3 px-5 pb-4">
        <button type="button" onClick={addOne}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
          <Icon name="plus" size={16} /> ضيف عامل
        </button>
      </div>
    </div>
  )
}
