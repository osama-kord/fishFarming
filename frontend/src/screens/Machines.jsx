import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet } from '../components/ui'
import { Num, Money, money, one, arDate, Counted, NOUN, today, DateText } from '../lib/format'
import { bootstrap, addFuel } from '../lib/api'

export default function Machines() {
  const [d, setD] = useState(null)
  useEffect(() => { bootstrap().then(setD) }, [])
  if (!d) return <div className="px-5 py-10 text-[13px] font-semibold text-ink-3">بيتحمّل…</div>
  const ms = d.machines
  const liters = ms.reduce((s, m) => s + m.liters, 0)
  const cost = ms.reduce((s, m) => s + m.cost, 0)
  const price = Math.round((cost / liters) * 10) / 10

  const fuelSheet = async () => {
    const r = await openSheet({
      title: 'سجّل تعبئة سولار',
      fields: [
        { name: 'machine_id', label: 'الموتور', type: 'select', options: ms.map((m) => ({ value: String(m.id), label: m.name })), defaultValue: String(ms[0]?.id || '') },
        { name: 'liters', label: 'عدد اللترات', type: 'number', required: true },
        { name: 'price_per_liter', label: 'سعر اللتر', type: 'number', required: true, defaultValue: '20.5' },
        { name: 'hours', label: 'ساعات التشغيل (اختياري)', type: 'number' },
        { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await addFuel({ machine_id: +v.machine_id, liters: +v.liters, price_per_liter: +v.price_per_liter, hours: v.hours ? +v.hours : 0, entry_date: v.entry_date })
        return v
      },
    })
    if (r) { showToast('اتسجلت التعبئة'); const fresh = await bootstrap(); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="الموتيرات والسولار" note={<Counted n={ms.length} forms={NOUN.motor} />} />
      <div className="grid grid-cols-2 gap-2 px-5">
        <Card className="p-3.5">
          <div className="text-[11.5px] font-semibold text-ink-3">سولار اتاكل</div>
          <div className="mt-0.5 text-[19px] font-extrabold"><Money value={liters} currency="لتر" /></div>
          <div className="mt-0.5 text-[11px] font-semibold text-ink-3">على <Num>{ms.reduce((s, m) => s + m.hours, 0).toLocaleString('en-US')}</Num> ساعة تشغيل</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11.5px] font-semibold text-ink-3">تكلفة السولار</div>
          <div className="mt-0.5 text-[19px] font-extrabold"><Money value={cost} /></div>
          <div className="mt-0.5 text-[11px] font-semibold text-ink-3">متوسط <Num>{price}</Num> جنيه للتر</div>
        </Card>
      </div>

      <SectionHead title="الموتيرات" note="ساعات · سولار · صيانة" />
      <div className="grid gap-2 px-5">
        {ms.map((m) => {
          const lph = Math.round((m.liters / m.hours) * 10) / 10
          const days = Math.round((new Date(m.next) - new Date()) / 86400000)
          return (
            <Card key={m.id} className="p-3.5">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-gold-soft text-deep"><Icon name="gear" size={17} /></div>
                <div className="min-w-0">
                  <p className="text-[14px] font-extrabold">{m.name}</p>
                  <p className="text-[11px] font-semibold text-ink-3">{m.pond} · <Num>{m.hours.toLocaleString('en-US')}</Num> ساعة</p>
                </div>
                <div className="ms-auto">{days < 30 ? <Pill tone="clay">صيانة قربت</Pill> : <Pill tone="green">تمام</Pill>}</div>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-line-2 pt-2.5">
                {[['سولار', money(m.liters), 'لتر'], ['تكلفة', money(m.cost), 'جنيه'], ['لتر/ساعة', String(lph), '']].map(([l, v, u], i) => (
                  <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                    <div className="text-[10.5px] font-semibold text-ink-3">{l}</div>
                    <div className="mt-0.5 text-[13px] font-extrabold"><Num>{v}</Num>{u ? <span className="text-[0.7em] font-semibold opacity-70"> {u}</span> : null}</div>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-ink-3">
                <span>آخر صيانة <DateText>{arDate(m.service)}</DateText></span>
                <span className={days < 30 ? 'font-bold text-clay' : ''}>الجاية <DateText>{arDate(m.next)}</DateText> · فاضل <Num>{days}</Num> يوم</span>
              </div>
            </Card>
          )
        })}
      </div>

      <div className="mt-3 px-5">
        <button type="button" onClick={fuelSheet}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[13px] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل تعبئة سولار
        </button>
      </div>
    </div>
  )
}
