import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet, askConfirm, LoadState, EmptyState } from '../components/ui'
import { Num, Money, money, arDateFull, daysUntil, Counted, NOUN, DateText, today } from '../lib/format'
import { bootstrap, addDue, saveObligation, deleteObligation, listOptions, payObligation, undoObligationPay } from '../lib/api'
import { useData } from '../lib/useData'

// أنواع الالتزامات جاية من قوايم المزرعة. النوع ليه كود محفوظ في الداتا
// (land/license/…) فالاسم في الليستة بيتطابق بالكود، وأي بند جديد بياخد other.
const KIND_CODES = [
  { value: 'land', label: 'إيجار أرض' },
  { value: 'license', label: 'رخصة' },
  { value: 'insurance', label: 'تأمين' },
  { value: 'loan', label: 'قسط' },
  { value: 'fry', label: 'زريعة' },
  { value: 'machine', label: 'موتور' },
  { value: 'other', label: 'حاجة تانية' },
]
const kindOptions = () => listOptions('obligation', KIND_CODES, 'other')
const KIND_LABEL = { land: 'أرض', license: 'رخصة', insurance: 'تأمين', loan: 'قسط', fry: 'زريعة', machine: 'موتور' }

const fieldsFor = (o = {}) => [
  { name: 'title', label: 'البيان', required: true, placeholder: 'إيجار الأرض', defaultValue: o.title || '' },
  { name: 'kind', label: 'نوعه', ...(kindOptions().length ? { type: 'select', options: kindOptions(), defaultValue: o.kind || kindOptions()[0].value } : { type: 'text' }) },
  { name: 'amount', label: 'المبلغ', type: 'number', required: true, defaultValue: o.amount ? String(o.amount) : '' },
  { name: 'due_date', label: 'تاريخ الاستحقاق', type: 'date', required: true, hint: 'يوم / شهر / سنة', defaultValue: o.due || '' },
  { name: 'lead_days', label: 'تنبيه قبلها بكام يوم', type: 'number', defaultValue: String(o.warn ?? 60) },
  { name: 'note', label: 'ملاحظة (مش لازم)', defaultValue: o.note || '' },
]

const fromSheet = (v) => ({
  title: v.title, kind: v.kind || 'other', amount: +v.amount,
  due_date: v.due_date, lead_days: +v.lead_days || 60, note: v.note || '',
})

export default function Obligations() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const all = [...d.obligations].sort((a, b) => a.due.localeCompare(b.due))
  const open = all.filter((o) => !o.paid)
  const done = all.filter((o) => o.paid)
  const total = open.reduce((s, o) => s + o.amount, 0)
  const next = open[0]

  const refresh = async () => { const fresh = await bootstrap({ force: true }); setD(fresh) }

  const addObligation = async () => {
    const r = await openSheet({
      title: 'ضيف استحقاق',
      description: 'إيجار، رخصة، قسط، تأمين، زريعة — أي حاجة ليها تاريخ.',
      fields: fieldsFor(),
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await addDue('obligations', fromSheet(v)); return v },
    })
    if (r) { showToast('اتضاف الاستحقاق'); await refresh() }
  }

  const editObligation = async (o) => {
    const r = await openSheet({
      title: 'عدّل الاستحقاق',
      fields: fieldsFor(o),
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await saveObligation(o.id, fromSheet(v)); return v },
    })
    if (r) { showToast('اتعدّل'); await refresh() }
  }

  // السداد: مفيش تعليم مدفوع بضغطة. شيت فيه المبلغ (الباقي افتراضيًا) والتاريخ والخزنة،
  // والفلوس بتطلع من إيد اللي دفع، والسيرفر بيرفض أي مبلغ أكبر من الباقي على المستحق.
  const payFor = async (o) => {
    const left = Math.max(0, o.leftAmount === undefined ? o.amount : o.leftAmount)
    const r = await openSheet({
      title: `سداد ${o.title}`,
      description: 'الفلوس بتطلع من إيد اللي دفعها، والسداد بيتسجل على المستحق ده.',
      fields: [
        { name: 'amount', label: 'المبلغ', type: 'number', required: true, defaultValue: String(left) },
        { name: 'on', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'hand', label: 'اتدفع من إيد مين؟', required: true, placeholder: 'أسامة' },
        { name: 'note', label: 'ملاحظة (اختياري)' },
      ],
      submitLabel: 'سجّل الدفع',
      onSubmit: async (v) => {
        const amt = +v.amount
        if (!(amt > 0)) throw Object.assign(new Error('اكتب مبلغ أكبر من صفر'), { fieldErrors: { amount: 'اكتب مبلغ أكبر من صفر' } })
        if (amt > left + 0.009) throw Object.assign(new Error(`الباقي على المستحق ${money(left)} جنيه`), { fieldErrors: { amount: `الباقي على المستحق ${money(left)} جنيه` } })
        await payObligation({ id: o.id, amount: amt, on: v.on || today(), hand: v.hand, title: o.title, note: v.note || null })
        return v
      },
    })
    if (r) { showToast('اتسجّل السداد'); await refresh() }
  }

  // التراجع بيسأل الأول، وبعدها دفعات المستحق بتتشال ويرجع غير مدفوع
  const undoPay = async (o) => {
    const ok = await askConfirm(`هنرجّع «${o.title}» غير مدفوع، ودفعاته المسجلة هتتشال من الخزنة كمان.`, { danger: true, confirmLabel: 'ارجع' })
    if (!ok) return
    try { await undoObligationPay(o.id); showToast('رجّع غير مدفوع'); await refresh() }
    catch (e) { showToast(e?.message || 'مش قادر أرجّعه', 'error') }
  }

  const remove = async (o) => {
    const ok = await askConfirm(`هنشيل «${o.title}» من القايمة خالص.`, { danger: true, confirmLabel: 'امسح' })
    if (!ok) return
    try { await deleteObligation(o.id); showToast('اتشال'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  const Row = ({ o }) => {
    const days = daysUntil(o.due)
    const soon = !o.paid && days !== null && days <= o.warn
    return (
      <Card className={`p-3.5 ${o.paid ? 'opacity-70' : ''}`}>
        <div className="flex items-start gap-3">
          <div className={`grid h-9 w-9 flex-none place-items-center rounded-xl ${soon ? 'bg-clay-soft text-clay' : 'bg-paper-2 text-ink-2'}`}>
            <Icon name={o.paid ? 'check' : 'cal'} size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className={`truncate text-[1rem] font-extrabold ${o.paid ? 'line-through' : ''}`}>{o.title}</p>
              <Pill>{KIND_LABEL[o.kind] || 'استحقاق'}</Pill>
            </div>
            <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
              <DateText>{arDateFull(o.due)}</DateText>
              {o.paid ? ' · اتسدد' : (o.paidAmount > 0 ? <> · باقي <Num>{o.leftAmount}</Num></> : <> · تنبيه قبلها <Num>{o.warn}</Num> يوم</>)}
            </p>
          </div>
          <div className="text-end">
            <div className="text-[1rem] font-extrabold"><Money value={o.amount} currency="" /></div>
            {!o.paid && <div className={`text-[0.7778rem] font-bold ${soon ? 'text-clay' : 'text-ink-3'}`}>فاضل <Num>{days}</Num> يوم</div>}
            {!o.paid && o.paidAmount > 0 ? <div className="text-[0.7778rem] font-bold text-ink-3">اتدفع منه <Num>{o.paidAmount}</Num></div> : null}
          </div>
        </div>
        <div className="mt-2.5 flex gap-1.5 border-t border-line-2 pt-2.5">
          <button type="button" onClick={() => (o.paid ? undoPay(o) : payFor(o))}
            className={`flex h-11 flex-1 items-center justify-center gap-1 rounded-lg border text-[0.7778rem] font-extrabold ${o.paid ? 'border-ink-3/40 bg-surface text-ink-2' : 'border-pick bg-pick text-pick-ink'}`}>
            <Icon name="check" size={13} /> {o.paid ? 'تراجع' : 'اتدفع'}
          </button>
          <button type="button" onClick={() => editObligation(o)}
            className="flex h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-line text-[0.7778rem] font-extrabold text-ink-2">
            <Icon name="paper" size={13} /> عدّل
          </button>
          <button type="button" onClick={() => remove(o)}
            className="flex h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-line text-[0.7778rem] font-extrabold text-clay">
            <Icon name="x" size={13} /> امسح
          </button>
        </div>
      </Card>
    )
  }

  return (
    <div>
      <SectionHead title="اللي عليك" note={<Counted n={open.length} forms={NOUN.due} />} />

      {all.length === 0 ? (
        <div className="px-5">
          <EmptyState icon="cal" title="مفيش استحقاقات مسجّلة" line="إيجار الأرض والرخصة والتأمين والأقساط — سجّل كل واحد بتاريخه، وهتلاقي اللي قرّب منه فوق."
            action="ضيف استحقاق" onAction={addObligation} />
        </div>
      ) : (
        <>
          <div className="px-5">
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">إجمالي اللي عليه</div>
                  <div className="mt-0.5 text-[1.5556rem] font-extrabold"><Money value={total} /></div>
                </div>
                <div className="text-end">
                  {next ? (
                    <>
                      <div className="text-[0.7778rem] font-semibold text-ink-3">أقرب واحد</div>
                      <div className="mt-0.5 text-[0.8333rem] font-extrabold text-clay">{next.title}</div>
                      <div className="text-[0.7778rem] font-bold text-clay">فاضل <Num>{daysUntil(next.due)}</Num> يوم</div>
                    </>
                  ) : (
                    <div className="text-[0.8333rem] font-extrabold text-deep-ink">كله متسدد</div>
                  )}
                </div>
              </div>
            </Card>
          </div>

          {open.length > 0 && (
            <>
              <SectionHead title="مستنية" note="مع تنبيه قبلها" />
              <div className="grid grid-cols-1 gap-2 px-5">
                {open.map((o) => <Row key={o.id} o={o} />)}
              </div>
            </>
          )}

          {done.length > 0 && (
            <>
              <SectionHead title="خلصت" note={<Counted n={done.length} forms={NOUN.due} />} />
              <div className="grid grid-cols-1 gap-2 px-5">
                {done.map((o) => <Row key={o.id} o={o} />)}
              </div>
            </>
          )}

          <div className="mt-3 px-5">
            <button type="button" onClick={addObligation}
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
              <Icon name="plus" size={16} /> ضيف استحقاق
            </button>
          </div>
        </>
      )}
    </div>
  )
}
