import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet } from '../components/ui'
import { Num, Money, money, arDateFull, daysUntil, Counted, NOUN, DateText } from '../lib/format'
import { bootstrap, addDue } from '../lib/api'

const KIND = { machine: 'موتور', land: 'أرض', license: 'رخصة', loan: 'قسط' }

export default function Obligations() {
  const [d, setD] = useState(null)
  useEffect(() => { bootstrap().then(setD) }, [])
  if (!d) return <div className="px-5 py-10 text-[13px] font-semibold text-ink-3">بيتحمّل…</div>
  const list = [...d.obligations].sort((a, b) => a.due.localeCompare(b.due))
  const total = list.reduce((s, o) => s + o.amount, 0)
  const next = list[0]

  const addObligation = async () => {
    const r = await openSheet({
      title: 'أضف استحقاق',
      description: 'إيجار، رخصة، قسط، تأمين — أي حاجة ليها تاريخ.',
      fields: [
        { name: 'title', label: 'البيان', required: true, placeholder: 'إيجار الأرض' },
        { name: 'amount', label: 'المبلغ', type: 'number', required: true },
        { name: 'due_date', label: 'تاريخ الاستحقاق', type: 'date', required: true, hint: 'يوم / شهر / سنة' },
        { name: 'lead_days', label: 'تنبيه قبلها بكام يوم', type: 'number', defaultValue: '60' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await addDue('obligations', { title: v.title, amount: +v.amount, due_date: v.due_date, lead_days: +v.lead_days || 60 }); return v },
    })
    if (r) { showToast('اتضاف الاستحقاق'); const fresh = await bootstrap(); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="الاستحقاقات" note={<Counted n={list.length} forms={NOUN.due} />} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11.5px] font-semibold text-ink-3">إجمالي المستحق خلال السنة</div>
              <div className="mt-0.5 text-[24px] font-extrabold"><Money value={total} /></div>
            </div>
            <div className="text-end">
              <div className="text-[11.5px] font-semibold text-ink-3">أقرب واحد</div>
              <div className="mt-0.5 text-[13px] font-extrabold text-clay">{next.title}</div>
              <div className="text-[11px] font-bold text-clay">فاضل <Num>{daysUntil(next.due)}</Num> يوم</div>
            </div>
          </div>
        </Card>
      </div>

      <SectionHead title="بالترتيب" note="مع تنبيه قبلها" />
      <div className="grid gap-2 px-5">
        {list.map((o) => {
          const days = daysUntil(o.due)
          const soon = days <= o.warn
          return (
            <Card key={o.id} className="p-3.5">
              <div className="flex items-start gap-3">
                <div className={`grid h-9 w-9 flex-none place-items-center rounded-xl ${soon ? 'bg-clay-soft text-clay' : 'bg-paper-2 text-ink-2'}`}>
                  <Icon name="cal" size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[13.5px] font-extrabold">{o.title}</p>
                    <Pill>{KIND[o.kind] || 'استحقاق'}</Pill>
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold text-ink-3">
                    <DateText>{arDateFull(o.due)}</DateText> · تنبيه قبلها <Num>{o.warn}</Num> يوم
                  </p>
                </div>
                <div className="text-end">
                  <div className="text-[14px] font-extrabold"><Money value={o.amount} currency="" /></div>
                  <div className={`text-[11px] font-bold ${soon ? 'text-clay' : 'text-ink-3'}`}>فاضل <Num>{days}</Num> يوم</div>
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      <div className="mt-3 px-5">
        <button type="button" onClick={addObligation}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-surface text-[13px] font-bold text-ink-2">
          <Icon name="plus" size={16} /> أضف استحقاق
        </button>
      </div>
    </div>
  )
}
