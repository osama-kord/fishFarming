import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Num, Money, money, one, avg, arDate, Counted, NOUN, today, DateText } from '../lib/format'
import { bootstrap, addFuel, addPower, deletePower, addMachine, updateMachine, deleteMachine } from '../lib/api'
import { useData } from '../lib/useData'
import AddButton from '../components/AddButton'

export default function Machines() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const ms = d.machines
  const liters = ms.reduce((s, m) => s + m.liters, 0)
  const cost = ms.reduce((s, m) => s + m.cost, 0)
  const price = avg(cost, liters, 1)

  const cuts = d.powerCuts || []
  const cutMin = cuts.reduce((s, c) => s + c.minutes, 0)
  const ponds = d.ponds || []
  const pondOf = (pid) => (pid ? ponds.find((p) => p.id === pid)?.name || 'حوض' : 'الفرع كله')
  const bare = ponds.filter((p) => !ms.some((m) => m.pondId === p.id))

  const removeCut = async (c) => {
    if (!(await askConfirm(`هنشيل قطع الكهربا المسجّل يوم ${arDate(c.date)}.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deletePower(c.id); showToast('اتمسح قطع الكهربا'); const fresh = await bootstrap({ force: true }); setD(fresh) } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  const powerSheet = async () => {
    const r = await openSheet({
      title: 'سجّل قطع الكهربا',
      description: 'المدة اللي الموتور وقف فيها، والحوض اللي وقف عليه.',
      submitLabel: 'احفظ',
      fields: [
        { name: 'pond_id', label: 'وقف على مين', type: 'select', options: [{ value: '', label: 'الفرع كله' }, ...ponds.map((p) => ({ value: String(p.id), label: p.name }))], defaultValue: '' },
        { name: 'duration_min', label: 'المدة بالدقايق', type: 'number', required: true },
        { name: 'cut_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'start_time', label: 'وقت القطع (اختياري)', type: 'text', hint: 'زي 2:30 العصر' },
        { name: 'note', label: 'ملاحظة (اختياري)', type: 'text' },
      ],
      onSubmit: async (v) => {
        await addPower({ pond_id: v.pond_id ? +v.pond_id : null, duration_min: +v.duration_min, cut_date: v.cut_date || today(), start_time: v.start_time || '', note: v.note || null })
        return v
      },
    })
    if (r) { showToast('اتسجل قطع الكهربا'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  // الموتور نفسه: إضافة وتعديل ومسح. السولار والصيانة ليهم سجلاتهم، والمسح بيترفض
  // لو الموتور عليه أي حركة — نفس قاعدة الحوض.
  const motorSheet = async (m) => {
    const r = await openSheet({
      title: m ? `تعديل ${m.name}` : 'ضيف موتور',
      description: m
        ? 'الاسم والحوض والحصان. السولار والصيانة متسجلين لوحدهم وما بيتغيروش من هنا.'
        : 'الموتور اللي بيشتغل على الحوض. بعد كده تسجّل تعبئته وصيانته وقطعات الكهربا.',
      submitLabel: m ? 'احفظ' : 'ضيف',
      fields: [
        { name: 'name', label: 'اسم الموتور', required: true, defaultValue: m ? m.name : '', placeholder: 'زي: موتور الحوض القبلي' },
        { name: 'pond_id', label: 'بيشتغل على', type: 'select', required: ponds.length > 0, hint: ponds.length > 0 ? 'لازم تحدد الحوض — عليه بيتحسب السولار وقطعة الكهربا' : '', options: [...(ponds.length > 0 ? [] : [{ value: '', label: 'المزرعة كلها' }]), ...ponds.map((p2) => ({ value: String(p2.id), label: p2.name }))], defaultValue: m && m.pondId ? String(m.pondId) : '' },
        { name: 'hp', label: 'الحصان (اختياري)', type: 'number', defaultValue: m && m.hp ? String(m.hp) : '' },
        { name: 'hours', label: 'ساعات كانت على الموتور قبل ما تسجّل', type: 'number', defaultValue: m ? String(m.baseHours ?? 0) : '0', hint: m && m.hours ? `المجموع دلوقتي ${m.hours} ساعة — ساعات التعبئات بتتضاف لوحدها` : 'سيبها صفر لو الموتور جديد — ساعات التعبئات بتتضاف لوحدها' },
        { name: 'note', label: 'ملاحظة (اختياري)', type: 'text', defaultValue: m ? m.note : '' },
      ],
      onSubmit: async (v) => {
        const payload = {
          name: v.name,
          pond_id: v.pond_id ? +v.pond_id : null,
          hp: v.hp ? +v.hp : 0,
          hours: v.hours === '' ? 0 : +v.hours,
          note: v.note || null,
        }
        if (m) await updateMachine(m.id, payload)
        else await addMachine(payload)
        return v
      },
    })
    if (r) { showToast(m ? 'اتحفظ الموتور' : 'اتضاف الموتور'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const removeMotor = async (m) => {
    if (!(await askConfirm(`هنمسح ${m.name} من الموتيرات.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteMachine(m.id); showToast('اتمسح الموتور'); const fresh = await bootstrap({ force: true }); setD(fresh) }
    catch (e) { showToast(e?.message || 'مش قادر أمسح الموتور', 'error') }
  }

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
      liveTotal: (v) => {
        const l = +v.liters, p = +v.price_per_liter
        if (!(l > 0) || !(p > 0)) return ''
        return `${l.toLocaleString('en-US')} لتر × ${p.toLocaleString('en-US')} جنيه = ${Math.round(l * p).toLocaleString('en-US')} جنيه`
      },
      liveWarn: (v) => {
        // التحذير بيتطلع بس لو السولار فعلًا مش هيدخل تكلفة أي دورة:
        // الموتور الحر بيتحسب لو فيه دورة على المزرعة كلها في التاريخ ده،
        // والموتور المربوط بيتحسب لو فيه دورة على حوضه في التاريخ ده (شغالة أو مقفولة).
        const m = ms.find((x) => String(x.id) === String(v.machine_id))
        if (!m) return ''
        const day = v.entry_date || today()
        const covers = (c, dt) => !!c && String(c.start_date || '') <= dt && (!c.end_date || String(c.end_date) >= dt)
        const cyc = (d.cycles || []).filter(Boolean)
        const pond = ponds.find((p2) => p2.id === m.pondId)
        if (!pond) {
          if (cyc.some((c) => !c.pond_id && covers(c, day))) return ''
          return 'السولار ده مش هيحسب على أي دورة — الموتور مش مربوط بحوض، ومفيش دورة على المزرعة كلها في التاريخ ده. اربطه بحوض من تعديل الموتور.'
        }
        if (cyc.some((c) => c.pond_id === pond.id && covers(c, day))) return ''
        return `السولار ده مش هيحسب على أي دورة — ${pond.name} مفيهوش دورة في التاريخ ده.`
      },
      onSubmit: async (v) => {
        // حماية: سعر اللتر مش سعر التعبئة كلها
        if (+v.price_per_liter > 50) {
          throw Object.assign(new Error('السعر مش منطقي'), {
            fieldErrors: { price_per_liter: `سعر اللتر ${(+v.price_per_liter).toLocaleString('en-US')} جنيه — الخانة دي سعر اللتر الواحد، مش إجمالي التعبئة.` },
          })
        }
        await addFuel({ machine_id: +v.machine_id, liters: +v.liters, price_per_liter: +v.price_per_liter, hours: v.hours ? +v.hours : 0, entry_date: v.entry_date })
        return v
      },
    })
    if (r) { showToast('اتسجّلت التعبئة'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="الموتيرات والسولار" note={<Counted n={ms.length} forms={NOUN.motor} />} />
      <div className="grid grid-cols-2 gap-2 px-5">
        <Card className="p-3.5">
          <div className="text-[0.7778rem] font-semibold text-ink-3">سولار اتاكل</div>
          <div className="mt-0.5 text-[1.2222rem] font-extrabold"><Money value={liters} currency="لتر" /></div>
          <div className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">على <Num>{ms.reduce((s, m) => s + m.hours, 0).toLocaleString('en-US')}</Num> ساعة تشغيل</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[0.7778rem] font-semibold text-ink-3">تكلفة السولار</div>
          <div className="mt-0.5 text-[1.2222rem] font-extrabold"><Money value={cost} /></div>
          <div className="mt-0.5 text-[0.7778rem] font-semibold leading-5 text-ink-3">{price === null ? 'متوسط اللتر —' : <>متوسط اللتر <Num>{one(price)}</Num> جنيه</>}</div>
        </Card>
      </div>

      <SectionHead title="قطع الكهربا" note={cuts.length ? 'متسجّل' : 'مفيش قطع مسجّل'} />
      <div className="px-5">
        <Card className="p-3.5">
          {cuts.length ? (
            <>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">الوقت اللي الموتور وقف فيه</div>
                  <div className="mt-0.5 text-[1.2222rem] font-extrabold"><Counted n={cutMin} forms={NOUN.minute} /></div>
                </div>
                <div className="text-end">
                  <div className="text-[0.7778rem] font-semibold text-ink-3">آخر مرة</div>
                  <div className="mt-0.5 text-[0.7778rem] font-extrabold"><DateText>{arDate(cuts[0].date)}</DateText></div>
                </div>
              </div>
              <div className="mt-2.5 grid gap-1.5 border-t border-line-2 pt-2.5">
                {cuts.slice(0, 6).map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-xl bg-paper-2 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.8333rem] font-extrabold"><Counted n={c.minutes} forms={NOUN.minute} /><span className="text-[0.7778rem] font-semibold text-ink-3"> · {pondOf(c.pondId)}</span></p>
                      <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3"><DateText>{arDate(c.date)}</DateText>{c.start ? <span dir="ltr"> · {c.start}</span> : null}{c.note ? ` · ${c.note}` : null}</p>
                    </div>
                    <button type="button" onClick={() => removeCut(c)}
                      className="min-h-8 shrink-0 rounded-lg border border-line px-2 text-[0.7778rem] font-bold text-clay">امسح</button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
              الكهربا لما تقطع، الموتور بيقف والأكسجين بيقل. سجّل كل مرة بمدةها، وتشوف بعدها أثرها على النافق.
            </p>
          )}
          {bare.length ? (
            <p className="mt-2 rounded-xl bg-clay-soft px-2.5 py-2 text-[0.7778rem] font-bold leading-5 text-clay">
              {bare.map((p) => p.name).join(' و ')} — مفيش موتور مسجّل عليهم، فمش عارفين لو الكهربا قطعت عليهم.
            </p>
          ) : null}
          <button type="button" onClick={powerSheet}
            className="mt-2.5 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">
            <Icon name="plus" size={15} className="text-gold" /> سجّل قطع الكهربا
          </button>
        </Card>
      </div>

      <SectionHead title="الموتيرات" note="ساعات · سولار · صيانة" />
      <div className="grid grid-cols-1 gap-2 px-5">
        {ms.map((m) => {
          const lph = m.hours > 0 ? Math.round((m.liters / m.hours) * 10) / 10 : null
          const days = typeof m.daysLeft === 'number' ? m.daysLeft : null
          const soon = days !== null && days < 30
          return (
            <Card key={m.id} className="p-3.5">
              <div className="flex items-center gap-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-gold-soft text-gold-ink"><Icon name="gear" size={17} /></div>
                <div className="min-w-0">
                  <p className="text-[1rem] font-extrabold">{m.name}</p>
                  <p className="text-[0.7778rem] font-semibold text-ink-3">{m.pondId ? pondOf(m.pondId) : 'المزرعة'} · <Num>{m.hours.toLocaleString('en-US')}</Num> ساعة</p>
                </div>
                <div className="ms-auto">{days === null ? <Pill>مفيش ميعاد</Pill> : soon ? <Pill tone="clay">صيانة قربت</Pill> : <Pill tone="green">تمام</Pill>}</div>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-line-2 pt-2.5">
                {[['سولار', money(m.liters), 'لتر'], ['تكلفة', money(m.cost), 'جنيه'], ['لتر/ساعة', lph === null ? '—' : String(lph), '']].map(([l, v, u], i) => (
                  <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                    <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                    <div className="mt-0.5 text-[0.8333rem] font-extrabold"><Num>{v}</Num>{u ? <span className="text-[0.7em] font-semibold opacity-70"> {u}</span> : null}</div>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between text-[0.7778rem] font-semibold text-ink-3">
                <span>آخر صيانة {m.lastService ? <DateText>{arDate(m.lastService)}</DateText> : '—'}</span>
                <span className={soon ? 'font-bold text-clay' : ''}>{m.nextService ? <>الجاية <DateText>{arDate(m.nextService)}</DateText> · فاضل <Num>{days}</Num> يوم</> : 'مفيش ميعاد صيانة مسجّل'}</span>
              </div>
              <div className="mt-2 flex gap-1.5 border-t border-line-2 pt-2">
                <button type="button" onClick={() => motorSheet(m)}
                  className="min-h-9 flex-1 rounded-lg border border-line text-[0.7778rem] font-bold text-ink-2">تعديل الموتور</button>
                <button type="button" onClick={() => removeMotor(m)}
                  className="min-h-9 rounded-lg border border-line px-3 text-[0.7778rem] font-bold text-clay">امسح</button>
              </div>
            </Card>
          )
        })}
      </div>

      {ms.length === 0 ? (
        <div className="px-5">
          <Card className="p-3.5">
            <p className="text-[0.8333rem] font-extrabold">مفيش موتور مسجّل</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">ضيف موتور الأول، وبعدها تسجّل تعبئته وصيانته وقطع الكهربا اللي وقف فيها.</p>
          </Card>
        </div>
      ) : null}
      <div className="mt-2 px-5">
        <AddButton onClick={() => motorSheet(null)}>ضيف موتور</AddButton>
      </div>

      <div className="mt-3 px-5">
        <button type="button" onClick={fuelSheet}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل تعبئة سولار
        </button>
      </div>
    </div>
  )
}
