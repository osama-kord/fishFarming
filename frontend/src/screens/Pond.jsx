import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Num, Money, money, one, costPerKgText, count, Counted, NOUN, countedText, arDate, today, DateText } from '../lib/format'
import { turnWindow } from '../lib/water'
import { bootstrap, closeCycle, startCycle, updateCycle } from '../lib/api'
import { useData } from '../lib/useData'
import { openEntrySheet, openLotSheet } from '../lib/entries'
import { openPondSheet } from '../lib/pondSheets'
import { deleteSample, addWater, deleteWater, addTreatment, deleteTreatment, deleteLot, updateLot, addTransfer, deleteTransfer } from '../lib/api'

export default function Pond({ pondId, onTab }) {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const pond = d.ponds.find((p) => Number(p.id) === Number(pondId)) || d.ponds[0]
  // جسم المية: الحوض لوحده، ولا مجموعة أحواض متوصلة مع بعض.
  // المية والعلاج والتجفيف على الحوض نفسه، والعدد والوزن والفلوس على الجسم كله.
  const unitSize = Number(pond?.groupSize) || 1
  const unitKey = pond?.groupKey ?? pond?.id
  const unitLabel = pond?.unitLabel || pond?.name || ''
  const isGroupUnit = unitSize > 1
  const cycles = (d.cycles || []).filter((c) => (isGroupUnit
    ? Number(c.groupKey) === Number(unitKey)
    : Number(c.pond_id) === Number(pond?.id)))
  const live = cycles.find((c) => c.status === 'running') || null
  // النافق: الكيلو جاي من السيرفر، والعدد من حركات النافق على نفس الدورة.
  // الرقم المجهول بيتكتب «مش معروف»، ما يتقريش صفر.
  const deathKgNow = Number(live?.totals?.deathKg) || 0
  const deathCountNow = (d.entries || [])
    .filter((e) => e.kind === 'death' && Number(e.cycleId) === Number(live?.id))
    .reduce((s, e) => s + (Number(e.fish_count) || 0), 0)

  // تعديل الحوض من صفحته: الحوض اللي جوه مجموعة مالهوش كارت لوحده،
  // فلازم يتفتح من هنا عشان يوصل باللي بعده أو يتغيّر نوعه.
  const editPond = async () => {
    const r = await openPondSheet({ pond, fishTypes: d.fishTypes || d.species || [] })
    if (r) await reload()
  }

  // درجة الحوض: اختيارية. «مخلوط» معناها أكتر من درجة، وساعتها ما ينفعش نقارن بسعر واحد
  const gradeSheet = async () => {
    const names = (d.grades || []).map((g) => g.name)
    const r = await openSheet({
      title: 'درجة الحوض',
      description: 'لو الحوض كله درجة واحدة اختارها. لو فيه أكتر من درجة اختار «مخلوط»، وساعتها المقارنة بسعر واحد ما بتنفعش.',
      fields: [{
        name: 'grade', label: 'الدرجة', type: 'select',
        options: [{ value: '', label: 'مش محددة' }, { value: 'مخلوط', label: 'مخلوط' }, ...names.map((n) => ({ value: n, label: n }))],
        defaultValue: (live && live.grade) || '',
      }],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await updateCycle(live.id, { grade: v.grade || '' }); return v },
    })
    if (r) { showToast('اتحفظت درجة الحوض'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const treatSheet = async () => {
    const r = await openSheet({
      title: 'سجّل علاج',
      description: 'اسم الدوا والجرعة، والتكلفة لو دفعتها.',
      submitLabel: 'احفظ',
      fields: [
        { name: 'product', label: 'اسم الدوا', type: 'text', required: true },
        { name: 'dose', label: 'الجرعة', type: 'number' },
        { name: 'unit', label: 'الوحدة', type: 'select', options: ['لتر', 'مل', 'كجم', 'جرام', 'كيس'].map((u) => ({ value: u, label: u })), defaultValue: 'لتر' },
        { name: 'reason', label: 'السبب (اختياري)', type: 'text' },
        { name: 'cost', label: 'التكلفة (اختياري)', type: 'number', hint: 'لو دفعتها، بتتحسب مصروف على الدورة' },
        { name: 'treat_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      onSubmit: async (v) => {
        await addTreatment({ pond_id: pond?.id, product: v.product, dose: v.dose || null, unit: v.unit || null, reason: v.reason || null, cost: v.cost ? +v.cost : 0, treat_date: v.treat_date || today() })
        return v
      },
    })
    if (r) { showToast('اتسجل العلاج'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const removeTreat = async (t) => {
    if (!(await askConfirm(`هنشيل علاج ${t.product} بتاع ${arDate(t.date)}.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteTreatment(t.id); showToast('اتمسح العلاج'); const fresh = await bootstrap({ force: true }); setD(fresh) } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  const pondDryings = (d.dryings || []).filter((x) => Number(x.pondId) === Number(pond?.id))
  const lots = (d.stockingLots || []).filter((l) => live && Number(l.cycleId) === Number(live.id))
  const lotCount = lots.reduce((s, l) => s + l.count, 0)
  const lotCost = lots.reduce((s, l) => s + (l.cost || 0), 0)
  const lotWn = lots.reduce((s, l) => s + (l.avgG ? l.count : 0), 0)
  const lotAvg = lotWn > 0 ? Math.round((lots.reduce((s, l) => s + (l.avgG ? l.avgG * l.count : 0), 0) / lotWn) * 10) / 10 : null
  const speciesRows = Object.values(lots.reduce((acc, l) => {
    const k = l.species || 'غير محدد'
    acc[k] = acc[k] || { species: k, count: 0, cost: 0, wn: 0, w: 0, avgG: null }
    acc[k].count += l.count
    acc[k].cost += l.cost || 0
    if (l.avgG) { acc[k].wn += l.count; acc[k].w += l.avgG * l.count }
    return acc
  }, {})).map((s) => ({ ...s, avgG: s.wn > 0 ? Math.round((s.w / s.wn) * 10) / 10 : null }))

  const lotSheet = async () => {
    const r = await openLotSheet({ pondId: pond?.id, cycleId: live?.cycle?.id, fishTypes: d.fishTypes, dryings: pondDryings })
    if (r) { const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const removeLot = async (l) => {
    if (!(await askConfirm(`هنشيل تسكينة ${l.species} بعدد ${l.count}.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteLot(l.id); showToast('اتمسحت التسكينة'); const fresh = await bootstrap({ force: true }); setD(fresh) } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  // سعر التسكينة: التسكين اللي اتسجل من غير سعر بيسيب تكلفة الدورة ناقصة،
  // فالسعر بيتحدد هنا على نفس التسكينة، وحركة الإصبعية بتتظبط معاها.
  // خلصت الحضانة: الحوض انتقل للعلف العادي، فمرحلة الكونة بتتقفل بتاريخها
  const closeNursery = async (c) => {
    const ok = await askConfirm('هيتسجل إن الحضانة خلصت النهاردة والحوض بقى على العلف العادي.', { title: 'خلصت الحضانة', confirmLabel: 'سجّل' })
    if (!ok) return
    try {
      await updateCycle(c.id, { nursery_closed_on: today() })
      showToast('اتسجلت نهاية الحضانة')
      const fresh = await bootstrap({ force: true }); setD(fresh)
    } catch (e) { showToast(e?.message || 'مش قادر أسجل', 'error') }
  }

  const priceLot = async (l) => {
    const r = await openSheet({
      title: `سعر تسكينة ${l.species || 'الإصبعية'}`,
      description: 'سعر الألف إصبعية زي ما هو في فاتورة المفرخ. التكلفة بتتحسب لوحدها.',
      fields: [{ name: 'unit_price', label: 'السعر للألف (جنيه)', type: 'number', required: true, defaultValue: l.unitPrice ? String(l.unitPrice) : '' }],
      submitLabel: 'احفظ السعر',
      liveTotal: (v) => {
        const n = Number(l.count) || 0
        const p = Number(v.unit_price) || 0
        if (!(p > 0) || !n) return ''
        return `${n.toLocaleString('en-US')} إصبعية × ${p.toLocaleString('en-US')} جنيه للألف = ${money(Math.round((n / 1000) * p))} جنيه`
      },
      onSubmit: async (v) => { await updateLot(l.id, { unit_price: +v.unit_price }); return v },
    })
    if (r) { showToast('اتحفظ السعر'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const nameLot = async (l) => {
    const types = (d.fishTypes || []).map((t) => (typeof t === 'string' ? t : t.name)).filter(Boolean)
    const opts = (types.length ? types : ['بلطي', 'بوري', 'قراميط']).map((t) => ({ value: t, label: t }))
    // "سيبه غير محدد" الأول والافتراضي، عشان اللي بيحفظ على طول ما يسمّيش غلط
    const withClear = [{ value: '', label: 'سيبه غير محدد' }, ...opts]
    const r = await openSheet({
      title: 'نوع التسكينة',
      description: 'اختار نوعها، أو سيبها غير محدد لحد ما تتأكد.',
      submitLabel: 'احفظ',
      fields: [{ name: 'species', label: 'نوع السمك', type: 'select', options: withClear, defaultValue: '' }],
      onSubmit: async (v) => { await updateLot(l.id, { species: v.species || '' }); return v },
    })
    if (r) { showToast(r.species ? 'اتحدد النوع' : 'سبتها غير محدد'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }
  const past = cycles.filter((c) => c.status === 'closed')

  const start = async () => {
    const r = await openSheet({
      title: isGroupUnit ? `ابدأ دورة على ${unitLabel}` : `ابدأ دورة في ${pond.name}`,
      description: isGroupUnit
        ? `${unitLabel} متوصلين مع بعض، فالدورة على الجسم ده كله مش على حوض لوحده.`
        : undefined,
      fields: [
        { name: 'name', label: 'اسم الدورة', required: true, placeholder: 'دورة مارس' },
        { name: 'stocked_count', label: 'عدد الإصبعية', type: 'number', required: true, hint: 'تقديري مقبول' },
        { name: 'start_date', label: 'تاريخ التسكين', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      submitLabel: 'ابدأ',
      onSubmit: async (v) => {
        await startCycle(isGroupUnit
          ? { group_key: unitKey, name: v.name, stocked_count: +v.stocked_count, start_date: v.start_date }
          : { pond_id: pond.id, name: v.name, stocked_count: +v.stocked_count, start_date: v.start_date })
        return v
      },
    })
    if (r) { showToast('بدأت الدورة'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  // نقل سمك من الحوض ده لحوض تاني: العدد والوزن بينقصوا من هنا ويزيدوا هناك،
  // وما بيتعملش بيع ولا مصروف ولا نافق.
  const myTransfers = (d.transfers || []).filter((t) => Number(t.fromPondId) === Number(pond?.id) || Number(t.toPondId) === Number(pond?.id))
  const transferSheet = async () => {
    const others = (d.ponds || []).filter((p) => Number(p.id) !== Number(pond?.id))
    if (!others.length) { showToast('مفيش حوض تاني يتنقل له', 'error'); return }
    const r = await openSheet({
      title: 'نقل سمك',
      description: `من ${pond.name} لحوض تاني. العدد والوزن بينقصوا من هنا ويزيدوا هناك، ومفيش بيع ولا نافق.`,
      fields: [
        { name: 'to_pond_id', label: 'يتنقل لحوض', type: 'select', options: others.map((p) => ({ value: String(p.id), label: p.name })), defaultValue: String(others[0].id) },
        { name: 'fish_count', label: 'عدد السمك', type: 'number', required: true },
        { name: 'avg_g', label: 'متوسط وزن السمكة (جم)', type: 'number', hint: 'منه بيتحسب كيلو النقل' },
        { name: 'transfer_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'note', label: 'ملاحظة (اختياري)' },
      ],
      submitLabel: 'انقل',
      onSubmit: async (v) => {
        await addTransfer({
          from_pond_id: pond.id, to_pond_id: +v.to_pond_id,
          fish_count: +v.fish_count, avg_g: v.avg_g ? +v.avg_g : null,
          transfer_date: v.transfer_date || today(), note: v.note || null,
        })
        return v
      },
    })
    if (r) { showToast('اتنقل السمك'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const close = async () => {
    if (!live) return
    const t = live.totals
    // التقفيل بيجمع كل تسكينات الحوض في تكلفة كيلو واحدة، حتى لو الأنواع دخلت في أوقات مختلفة
    const lotsLine = lots.length > 1
      ? `الدورة فيها ${count(lots.length, NOUN.lot)}، وكلهم هيتجمعوا في تكلفة كيلو واحدة. `
      : ''
    // تكلفة ناقصة معناها ربح أعلى من الحقيقة، فالتقفيل بيقول اللي ناقص قبل ما يثبت رقم
    const gaps = live.complete === false ? (live.missing || []).map((g) => g.label) : []
    const gapLine = gaps.length
      ? `الدورة دي تكلفتها ناقصة: ${gaps.join('، ')}. الربح هيتحسب على اللي اتسجل بس وهيبقى أعلى من الحقيقة، والفرق مش هيتصلح بعد التقفيل. `
      : ''
    // فيه سمك لسه في الماية؟ التقفيل بيقف هنا، والرقم بيتقال قبل أي حاجة
    const leftKg = live.totals?.inPondKg
    const leftLine = (leftKg === null || leftKg === undefined)
      ? 'مش معروف كام كيلو لسه في الحوض — سجّل عينة وزن الأول عشان التقفيل يبقى على رقم حقيقي. '
      : (Number(leftKg) > 0
        ? `لسه فيه ${money(Number(leftKg))} كجم في ${isGroupUnit ? 'الأحواض' : 'الحوض'}. سجّل الطلعة الباقية، أو انقلهم لحوض تاني من «نقل سمك»، أو قول إنهم نافق — وبعدها اقفل، عشان تكلفة الكيلو تتحسب على اللي خرج فعلاً. `
        : '')
    if (leftLine) {
      await askConfirm(leftLine, { title: 'لسه فيه سمك في الماية', confirmLabel: 'تمام' })
      return
    }
    const ok = await askConfirm(
      `${gapLine}${lotsLine}هتقفل ${live.name}. الأرقام اللي هتتثبت: التكلفة ${money(t.cost)} جنيه، المبيعات ${money(t.revenue)} جنيه، الربح ${money(t.profit)} جنيه. وتكلفة الكيلو على وزن ${isGroupUnit ? 'الأحواض' : 'الحوض'} دلوقتي ${t.costPerKgPond === null || t.costPerKgPond === undefined ? costPerKgText(null, t.costPerKgPondWhy) : Number(t.costPerKgPond).toFixed(2) + ' جنيه'} — دي تقديرية على الوزن اللي في الحوض، وبعد القفل بتتحسب «تكلفة الكيلو الفعلية» على كيلو الإنتاج.`,
      { title: gaps.length ? 'تكلفة ناقصة' : 'اقفل الدورة', danger: true, confirmLabel: gaps.length ? 'اقفل برضه' : 'اقفل' },
    )
    if (!ok) return
    try {
      await closeCycle(live.id)
    } catch (e) {
      showToast(e?.message || 'الدورة ما اتقفلتش', 'error')
      return
    }
    showToast('اتقفلت الدورة')
    const fresh = await bootstrap({ force: true }); setD(fresh)
  }

  // قسم التجفيف بيظهر للحوض اللي ليه دورة شغالة وللحوض اللي واقف فاضي، لأن الحوض الفاضي
  // هو اللي محتاج قفلة أصلاً.
  const dryingSection = (
    <>
            <SectionHead title="التجفيف" note={pondDryings.length ? <Counted n={pondDryings.length} forms={NOUN.drying} /> : 'مفيش تجفيف مسجّل'} />
            <div className="px-5">
              <Card className="p-3.5">
                {pondDryings.length ? (
                  <div className="grid gap-1.5">
                    {pondDryings.slice(0, 3).map((x) => (
                      <div key={x.id} className="rounded-xl border border-line-2 bg-paper-2/40 px-2.5 py-2">
                        <div className="flex items-center gap-2">
                          <p className="min-w-0 text-[0.7778rem] font-extrabold">
                            من <DateText>{arDate(x.from)}</DateText>
                            {x.ready ? <> · جاهز <DateText>{arDate(x.ready)}</DateText></> : null}
                          </p>
                          <span className="ms-auto flex-none">{x.empty ? <Pill tone="clay">قافل</Pill> : null}</span>
                        </div>
                        <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                          قعد فاضي <Counted n={x.days} forms={NOUN.day} />
                          {x.treatments ? ` · ${x.treatments}` : ''}
                          {x.cost ? ` · ${money(x.cost)} جنيه` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
                    الحوض بين دورة ودورة بيقف فاضي. سجّل القفلة، والتطبيق يعد الأيام ويوريك الحوض قعد فاضي كام يوم.
                  </p>
                )}
                <button type="button" onClick={() => onTab('dryings')}
                  className="mt-2 min-h-10 w-full rounded-xl border border-line text-[0.7778rem] font-bold text-ink-2">شاشة التجفيف</button>
              </Card>
            </div>
    </>
  )

  // المية والعلاج حاجات على الحوض نفسه، مش على دورة الحوض.
  // عشان كده برّه بلوك الدورة: بيظهروا في الوضع المفتوح كمان، والحوض من غير دورة كمان.
  const waterSection = (
    <>
          <SectionHead title="قراءات المية" note={(d.water || []).filter((w) => w.pondId === pond?.id).length ? countedText((d.water || []).filter((w) => w.pondId === pond?.id).length, { one: 'قراية', two: 'قرايتين', few: 'قرايات', many: 'قراية' }) : 'مفيش قراءات'} />
          <div className="px-5">
            <Card className="p-3.5">
              {(() => {
                const rows = (d.water || []).filter((w) => w.pondId === pond?.id)
                const last = rows[0]
                const ranges = d.waterRanges || {}
                return (
                  <>
                    {last ? (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-[0.7778rem] font-semibold text-ink-3">آخر قراية <DateText>{arDate(last.date)}</DateText></span>
                          {last.flags && last.flags.length ? <Pill tone="clay">{countedText(last.flags.length, { one: 'قراية', two: 'قرايتين', few: 'قرايات', many: 'قراية' })} برا المعدل</Pill> : <Pill tone="green">في المعدل</Pill>}
                        </div>
                        <div className="mt-2 grid grid-cols-4 ff-chips gap-1.5">
                          {[['الأكسجين', last.do, ranges.do_mg?.unit], ['الحرارة', last.temp, '°م'], ['pH', last.ph, ''], ['أمونيا', last.ammonia, '']].map(([l, v, u]) => {
                            const bad = (last.flags || []).some((f) => f.label === l)
                            return (
                              <div key={l} className={`ff-chip rounded-xl px-1.5 py-1.5 text-center ${bad ? 'bg-clay-soft' : 'bg-paper-2'}`}>
                                <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                                <div className={`text-[0.8333rem] font-extrabold ${bad ? 'text-clay' : ''}`}>{v === null ? '—' : <Num>{v}</Num>}{u ? <span className="text-[0.7778rem] font-semibold opacity-70"> {u}</span> : null}</div>
                              </div>
                            )
                          })}
                        </div>
                        {last.flags && last.flags.length ? (
                          <p className="mt-2 text-[0.7778rem] font-bold leading-5 text-clay">
                            {last.flags.map((f) => `${f.label} ${f.side === 'low' ? 'أقل من' : 'أعلى من'} ${f.limit}`).join(' · ')}
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
                        الأكسجين والحرارة وpH والأمونيا — دي اللي بتسبق النافق، وسجّلها كل يوم.
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <button type="button"
                        onClick={async () => {
                          const r = await openSheet({
                            title: 'قراية مية',
                            description: 'اكتب اللي عندك، وسيب الباقي فاضي.',
                            submitLabel: 'احفظ',
                            fields: [
                              { name: 'do_mg', label: 'الأكسجين (ملجم/لتر)', type: 'number', hint: 'المعدل 4 وطالع' },
                              { name: 'temp_c', label: 'حرارة المية (°م)', type: 'number', hint: 'المعدل من 20 لـ 32' },
                              { name: 'ph', label: 'pH (قلوية المية)', type: 'number', hint: 'المعدل من 6.5 لـ 9' },
                              { name: 'ammonia', label: 'الأمونيا (ملجم/لتر)', type: 'number', hint: 'المعدل أقل من 0.5' },
                              { name: 'water_change_pct', label: 'تغيير المية (%)', type: 'number' },
                              { name: 'aerator_hours', label: 'ساعات الهوا', type: 'number' },
                              { name: 'turn_id', label: 'مناوبة المية', type: 'select', hint: 'لو القراية على مناوبة، اربطها بيها',
                                options: [{ value: '', label: 'من غير مناوبة' }, ...(d.waterTurns || []).slice(0, 12).map((t) => ({ value: String(t.id), label: `${arDate(t.date)} · ${turnWindow(t)}` }))] },
                              { name: 'reading_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
                            ],
                            onSubmit: async (v) => {
                              await addWater({ pond_id: pond?.id, turn_id: v.turn_id ? Number(v.turn_id) : null, do_mg: v.do_mg || null, temp_c: v.temp_c || null, ph: v.ph || null, ammonia: v.ammonia || null, water_change_pct: v.water_change_pct || null, aerator_hours: v.aerator_hours || null, reading_date: v.reading_date || today() })
                              return v
                            },
                          })
                          if (r) { showToast('اتسجلت القراية'); const fresh = await bootstrap({ force: true }); setD(fresh) }
                        }}
                        className="min-h-10 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">
                        سجّل قراية
                      </button>
                      {rows.length ? (
                        <button type="button"
                          onClick={async () => {
                            if (!(await askConfirm(`هنشيل قراية ${arDate(last.date)}.`, { danger: true, confirmLabel: 'امسح' }))) return
                            try { await deleteWater(last.id); showToast('اتمسحت القراية'); const fresh = await bootstrap({ force: true }); setD(fresh) } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
                          }}
                          className="min-h-10 rounded-xl border border-line px-3 text-[0.7778rem] font-bold text-clay">
                          امسح الأخيرة
                        </button>
                      ) : null}
                    </div>
                  </>
                )
              })()}
            </Card>
          </div>
    </>
  )
  const treatSection = (
    <>
          <SectionHead title="العلاج" note={(d.treatments || []).filter((t) => t.pondId === pond?.id).length ? 'متسجّل' : 'مفيش علاج مسجّل'} />
          <div className="px-5">
            <Card className="p-3.5">
              {(() => {
                const rows = (d.treatments || []).filter((t) => t.pondId === pond?.id)
                const last = rows[0]
                return (
                  <>
                    {last ? (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[1rem] font-extrabold">{last.product}</p>
                            <p className="mt-0.5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
                              {last.dose ? <><Num>{last.dose}</Num> {last.unit || ''} · </> : null}
                              <DateText>{arDate(last.date)}</DateText>
                              {last.reason ? ` · ${last.reason}` : ''}
                            </p>
                          </div>
                          {last.cost > 0 ? <Pill tone="gold"><Money value={last.cost} /></Pill> : null}
                        </div>
                        {rows.length > 1 ? (
                          <div className="mt-2 grid gap-1 border-t border-line-2 pt-2">
                            {rows.slice(1, 4).map((t) => (
                              <p key={t.id} className="text-[0.7778rem] font-semibold text-ink-3">
                                {t.product} · <DateText>{arDate(t.date)}</DateText>
                              </p>
                            ))}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
                        الدوا اللي بتحطه، وجرعته، والسبب. التكلفة لو كتبتها بتتحسب مصروف على الدورة.
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <button type="button" onClick={treatSheet}
                        className="min-h-10 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">سجّل علاج</button>
                      {rows.length ? (
                        <button type="button" onClick={() => removeTreat(rows[0])}
                          className="min-h-10 rounded-xl border border-line px-3 text-[0.7778rem] font-bold text-clay">امسح الأخير</button>
                      ) : null}
                    </div>
                  </>
                )
              })()}
            </Card>
          </div>
    </>
  )

  return (
    <div>
      <div className="mt-2 flex items-center gap-2 px-5">
        <button type="button" onClick={() => onTab('ponds')} aria-label="رجوع"
          className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="back" size={16} className="-scale-x-100" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-[1.1111rem] font-extrabold">{pond.name}</p>
          <p className="text-[0.7778rem] font-semibold text-ink-3">
            {Number(pond.feddan) > 0 ? <Counted n={pond.feddan} forms={NOUN.feddan} /> : 'المساحة مش متسجّلة'} · {pond.species || 'بدون نوع'}
          </p>
        </div>
        <button type="button" onClick={editPond}
          className="ms-auto shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-[0.7778rem] font-bold text-green">تعديل</button>
      </div>

      {live ? (
        <>
          <SectionHead title="الدورة الشغالة" note={live.name} />
          {isGroupUnit ? (
            <p className="px-5 pb-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              الأرقام تحت على <b className="text-ink">{unitLabel}</b> مع بعض — العدد والوزن والعلف والفلوس. المية والعلاج والتجفيف على {pond.name} لوحده.
            </p>
          ) : null}
          <div className="px-5">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <Pill tone="sky">يوم <Num>{Math.max(0, Math.round((new Date(`${today()}T00:00:00`) - new Date(`${live.start_date}T00:00:00`)) / 86400000))}</Num></Pill>
                <span className="text-[0.7778rem] font-semibold text-ink-3">اتسكنت <DateText>{arDate(live.start_date)}</DateText></span>
              </div>
              <button type="button" onClick={gradeSheet} className="mt-2 flex w-full items-center gap-2 rounded-xl border border-line-2 px-2.5 py-1.5 text-start">
                <span className="text-[0.7778rem] font-semibold text-ink-3">درجة الحوض</span>
                <span className="ms-auto text-[0.8333rem] font-extrabold">{live.grade || 'مش محددة'}</span>
                <span className="text-[0.7778rem] font-bold text-green">غيّر</span>
              </button>
              <div className="mt-3 grid grid-cols-3 ff-grid3 gap-2">
                <div>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">التكلفة لحد دلوقتي</div>
                  <div className="text-[1rem] font-extrabold"><Money value={live.totals.cost} currency="" /></div>
                </div>
                <div className="border-s border-line-2 ps-2">
                  <div className="text-[0.7778rem] font-semibold text-ink-3">في الحوض</div>
                  <div className="text-[1rem] font-extrabold">{live.totals.inPondKg === null || live.totals.inPondKg === undefined ? 'مش معروف' : <Money value={live.totals.inPondKg} currency="كجم" />}</div>
                </div>
                <div className="border-s border-line-2 ps-2">
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{isGroupUnit ? 'تكلفة الكيلو على وزن الأحواض' : 'تكلفة الكيلو على وزن الحوض'}</div>
                  <div className="text-[1rem] font-extrabold">
                    {live.totals.costPerKgPond === null || live.totals.costPerKgPond === undefined
                      ? <span className="text-[0.8333rem]">{costPerKgText(null, live.totals.costPerKgPondWhy)}</span>
                      : <Num>{one(live.totals.costPerKgPond)}</Num>}
                  </div>
                </div>
              </div>
              {/* قيمة النافق: خسارة معروضة لوحدها. الفلوس اللي فيها متسجلة أصلاً في
                  الزريعة والعلف، فما بتتضافش على التكلفة تاني */}
              {live.nurseryClosedOn ? (
                <p className="mt-2 border-t border-line-2 pt-2 text-[0.7778rem] font-semibold text-ink-3">
                  الحضانة خلصت <DateText>{arDate(live.nurseryClosedOn)}</DateText> — الحوض بقى على العلف العادي.
                </p>
              ) : (d.entries || []).some((e) => e.feedKind === 'kona' && Number(e.cycleId) === Number(live.id)) ? (
                <button type="button" onClick={() => closeNursery(live)}
                  className="mt-2 flex w-full items-center justify-between rounded-xl border border-line-2 px-2.5 py-2 text-start">
                  <span className="text-[0.7778rem] font-semibold text-ink-3">الحوض لسه على الكونة</span>
                  <span className="text-[0.7778rem] font-extrabold text-green">خلصت الحضانة</span>
                </button>
              ) : null}
              {deathKgNow > 0 || deathCountNow > 0 ? (
                <p className="mt-2 border-t border-line-2 pt-2 text-[0.7778rem] font-semibold text-ink-3">
                  قيمة النافق{' '}
                  {live.totals.deathValue === null || live.totals.deathValue === undefined
                    ? <b className="text-ink">مش معروف</b>
                    : <b className="text-ink"><Num>{money(live.totals.deathValue)}</Num> جنيه</b>}
                  {deathKgNow > 0 ? <> · <Num>{one(deathKgNow)}</Num> كجم</> : null}
                  {' '}— خسارة، ومش محسوبة في التكلفة
                  {live.totals.deathValue === null || live.totals.deathValue === undefined
                    ? <> · القيمة مش معروفة لأن مفيش كيلو إنتاج يتقسم عليه (مفيش بيعة ولا وزن في الحوض)</>
                    : null}
                </p>
              ) : null}
            </Card>
          </div>
          <SectionHead title="التسكين" note={lots.length ? <Counted n={lots.length} forms={NOUN.lot} /> : 'مفيش تسكين مسجّل'} />
          <div className="px-5">
            <Card className="p-3.5">
              {lots.length ? (
                <>
                  <div className="rounded-xl border border-line-2 bg-paper-2/50 px-2.5 pb-2.5 pt-2">
                  <p className="mb-1.5 text-[0.7778rem] font-extrabold text-ink-3">إجمالي التسكين</p>
                  <div className="grid grid-cols-3 ff-grid3 gap-2">
                    {[['عدد الإصبعية', lotCount.toLocaleString('en-US'), 'سمكة'], ['وزن التسكين', lotAvg === null ? '—' : String(lotAvg), lotAvg === null ? '' : 'جم'], ['تكلفة التسكين', lotCost > 0 ? money(lotCost) : '—', lotCost > 0 ? 'جنيه' : '']].map(([l, v, u], i) => (
                      <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                        <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                        <div className="mt-0.5 text-[0.8333rem] font-extrabold"><Num>{v}</Num>{u ? <span className="text-[0.7em] font-semibold opacity-70"> {u}</span> : null}</div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2.5 grid gap-1.5 border-t border-line-2 pt-2.5">
                    {speciesRows.map((s) => (
                      <div key={s.species} className="flex items-center justify-between rounded-xl bg-paper-2 px-2.5 py-2">
                        <div>
                          <p className="text-[0.8333rem] font-extrabold">{s.species}</p>
                          <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                            <Num>{s.count.toLocaleString('en-US')}</Num> سمكة{s.avgG !== null ? <> · <Num>{s.avgG}</Num> جم</> : null}
                          </p>
                        </div>
                        <span className="text-[0.7778rem] font-extrabold">
                          {s.cost > 0 ? <><Num>{money(s.cost)}</Num> <span className="text-[0.8em] font-semibold opacity-70">جنيه</span></> : <span className="text-ink-3">من غير سعر</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                  {lots.some((l) => l.dryingDays !== null && l.dryingDays !== undefined) ? (
                    <p className="mt-2 text-[0.7778rem] font-semibold text-ink-3">
                      الحوض كان قافل <Counted n={Math.max(...lots.map((l) => Number(l.dryingDays) || 0))} forms={NOUN.day} /> قبل التسكين.
                    </p>
                  ) : null}
                  </div>
                  <div className="mt-2 grid gap-1">
                    {lots.map((l) => (
                      <div key={l.id} className="rounded-xl border border-line-2 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 text-[0.7778rem] font-extrabold">
                            {l.species} · <Num>{l.count.toLocaleString('en-US')}</Num> سمكة
                            {l.stockKind && l.stockKind !== 'زريعة' ? <span className="text-ink-3"> · {l.stockKind}</span> : null}
                          </p>
                          {(() => {
                            // التسكينة اللي اتشال نوعها بترجع null من السيرفر، مش نص "غير محدد"
                            const unnamed = !l.species || l.species === 'غير محدد'
                            return (
                              <button type="button" onClick={() => nameLot(l)}
                                className={`shrink-0 rounded-lg border border-line px-2 py-1 text-[0.7778rem] font-bold ${unnamed ? 'text-clay' : 'text-ink-3'}`}>
                                {unnamed ? 'حدّد النوع' : 'غيّر النوع'}
                              </button>
                            )
                          })()}
                        </div>
                        <p className="mt-0.5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
                          <DateText>{arDate(l.date)}</DateText>
                          {typeof l.days === 'number' ? <> · <Num>{l.days}</Num> يوم في الحوض</> : null}
                          {l.avgG !== null && l.avgG !== undefined ? <> · دخل <Num>{l.avgG}</Num> جم</> : null}
                          {l.nowAvgG !== null && l.nowAvgG !== undefined ? <> · دلوقتي <Num>{l.nowAvgG}</Num> جم</> : null}
                          {l.growthG !== null && l.growthG !== undefined ? <> · نمو <Num>{l.growthG}</Num> جم</> : null}
                        </p>
                        {l.cost > 0 ? (
                          <p className="mt-0.5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
                            إصبعية <Num>{money(l.cost)}</Num> جنيه
                            {l.costPer1000 ? <> (<Num>{one(l.costPer1000)}</Num> للألف)</> : null}
                            {l.runShare ? <> · نصيبه من تكاليف الحوض <Num>{money(l.runShare)}</Num> تقديري</> : null}
                            {' '}· إجمالي <Num>{money(l.totalCost || l.cost)}</Num> جنيه
                          </p>
                        ) : (
                          <div className="mt-1 flex items-center justify-between gap-2 rounded-xl bg-clay-soft px-2.5 py-1.5">
                            <p className="min-w-0 text-[0.7778rem] font-bold leading-5 text-clay">
                              التسكينة دي من غير سعر، وتكلفة الدورة ناقصة بسببها
                            </p>
                            <button type="button" onClick={() => priceLot(l)}
                              className="shrink-0 rounded-lg border border-clay px-2 py-1 text-[0.7778rem] font-extrabold text-clay">حدّد السعر</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
                  سجّل كل نوع لوحده: عدده ووزنه يوم التسكين وسعره. من هنا الحوض يعرف عدده وكتلته.
                </p>
              )}
              <div className="mt-2 flex items-center gap-2">
                <button type="button" onClick={lotSheet}
                  className="min-h-10 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">سجّل تسكينة</button>
                {lots.length ? (
                  <button type="button" onClick={() => removeLot(lots[lots.length - 1])}
                    className="min-h-10 rounded-xl border border-line px-3 text-[0.7778rem] font-bold text-clay">امسح الأخيرة</button>
                ) : null}
              </div>
            </Card>
          </div>
          <SectionHead title="نقل سمك" note={myTransfers.length ? countedText(myTransfers.length, { one: 'نقلة', two: 'نقلتين', few: 'نقلات', many: 'نقلة' }) : 'مفيش نقل'} />
          <div className="px-5">
            <Card className="p-3.5">
              {myTransfers.length ? (
                <div className="grid gap-1.5">
                  {myTransfers.slice(0, 4).map((t) => {
                    const out = Number(t.fromPondId) === Number(pond?.id)
                    const otherId = out ? t.toPondId : t.fromPondId
                    const other = (d.ponds || []).find((p) => Number(p.id) === Number(otherId))
                    return (
                      <div key={t.id} className="rounded-xl border border-line-2 bg-paper-2/40 px-2.5 py-2">
                        <p className="text-[0.7778rem] font-extrabold">
                          {out ? 'اتنقل لـ' : 'جاي من'} {other ? other.name : `حوض ${otherId}`}
                        </p>
                        <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                          <Num>{t.count}</Num> سمكة{t.kg !== null ? <> · <Num>{money(t.kg)}</Num> كجم</> : null} · <DateText>{arDate(t.date)}</DateText>
                        </p>
                        {t.cost > 0 ? (
                          <p className={`mt-0.5 text-[0.7778rem] font-extrabold ${out ? 'text-clay' : 'text-green'}`}>
                            {out ? 'خرجت مع السمك تكلفة' : 'تكلفة جاية مع السمك من'} {out ? '' : (other ? other.name : 'حوض تاني')}
                            {out ? ' ' : ' '}<Money value={t.cost} /> جنيه
                          </p>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
                  السمك اللي بيتنقل من الحوض ده لحوض تاني بيتسجل هنا: العدد والوزن بينقصوا من هنا ويزيدوا هناك، ومفيش بيع ولا فلوس.
                </p>
              )}
              <div className="mt-2 flex items-center gap-2">
                <button type="button" onClick={transferSheet}
                  className="min-h-10 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">نقل سمك</button>
                {myTransfers.length ? (
                  <button type="button" onClick={async () => {
                    const t = myTransfers[0]
                    if (!(await askConfirm(`هيتمسح نقل ${t.count} سمكة. العدد يرجع زي ما كان في الحوضين.`, { title: 'مسح النقل', danger: true, confirmLabel: 'امسح' }))) return
                    try { await deleteTransfer(t.id); const fresh = await bootstrap({ force: true }); setD(fresh); showToast('اتمسح النقل') } catch (e) { showToast(e?.message || 'ما اتمسحش', 'error') }
                  }}
                    className="min-h-10 rounded-xl border border-line px-3 text-[0.7778rem] font-bold text-clay">امسح الأخير</button>
                ) : null}
              </div>
            </Card>
          </div>
          {waterSection}
          {dryingSection}
          {treatSection}
          <SectionHead title="عينات الوزن" note={(live.samples || []).length ? `${(live.samples || []).length} عينة` : 'مفيش عينات لسه'} />
          <div className="px-5">
            <Card className="p-3.5">
              {(live.samples || []).length === 0 ? (
                <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
                  سجّل عينة وزن من الرئيسية، ومتوسط الوزن وكيلو الحوض بيتحدّثوا لوحدهم.
                </p>
              ) : (
                <>
                  <Growth samples={live.samples} />
                  <div className="mt-2 divide-y divide-line-2">
                    {[...(live.samples || [])].reverse().map((sm) => (
                      <div key={sm.id} className="flex items-center gap-2 py-2">
                        <span className="min-w-0 flex-1 text-[0.7778rem] font-semibold text-ink-3"><DateText>{arDate(sm.date)}</DateText>{sm.fishCount ? <> · <Num>{sm.fishCount}</Num> سمكة</> : null}</span>
                        <span className="text-[0.8333rem] font-extrabold"><Num>{one(sm.avgG)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">جم</span></span>
                        <button type="button" aria-label={`امسح عينة ${sm.date}`}
                          onClick={async () => {
                            if (!(await askConfirm(`هنشيل عينة ${arDate(sm.date)} من سجل الوزن.`, { danger: true, confirmLabel: 'امسح' }))) return
                            try { await deleteSample(sm.id); showToast('اتمسحت العينة'); const fresh = await bootstrap({ force: true }); setD(fresh) } catch (e) { showToast(e?.message || 'مش قادر أمسح العينة', 'error') }
                          }}
                          className="grid h-8 w-8 place-items-center rounded-lg border border-line text-clay">
                          <Icon name="x" size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Card>
          </div>
          <div className="mt-3 grid grid-cols-2 ff-grid2 gap-2 px-5">
            <button type="button" onClick={() => openEntrySheet({ kind: 'feed', cycleId: live.id, onSaved: () => bootstrap({ force: true }).then(setD) })}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
              <Icon name="plus" size={15} className="text-gold" /> علف أو مصروف
            </button>
            <button type="button" onClick={close}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-clay/40 bg-clay-soft text-[0.8333rem] font-extrabold text-clay">
              <Icon name="chart" size={15} /> اقفل الدورة
            </button>
          </div>
        </>
      ) : (
        <div className="mt-3 px-5">
          {isGroupUnit ? (
            // الحوض متوصل مع أحواض تانية: جسم مية واحد، وأرقام السمك عليه كله
            <Card className="p-4">
              <p className="text-[0.8333rem] font-extrabold">{unitLabel} متوصلين مع بعض</p>
              <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
                العدد والوزن والعلف والفلوس بيتسجلوا على الجسم ده كله مش على حوض لوحده. {pond.name} بيفضل بماله: مية وعلاج وتجفيف ومواتير.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" onClick={start}
                  className="min-h-10 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">ابدأ دورة على {unitLabel}</button>
                <button type="button" onClick={() => onTab('home')}
                  className="min-h-10 rounded-xl border border-line px-3 text-[0.7778rem] font-bold text-deep-ink">الرئيسية</button>
              </div>
            </Card>
          ) : (
          <Card className="flex items-center justify-between p-4">
            <div>
              <p className="text-[0.8333rem] font-extrabold">مفيش دورة شغالة في الحوض ده</p>
              <p className="text-[0.7778rem] font-semibold text-ink-3">ابدأ دورة جديدة وابدأ تسجّل عليها.</p>
            </div>
            <button type="button" onClick={start}
              className="flex min-h-10 items-center gap-1 rounded-xl bg-deep px-3 text-[0.7778rem] font-extrabold text-white">
              <Icon name="plus" size={14} className="text-gold" /> ابدأ
            </button>
          </Card>
          )}
          {waterSection}
          {dryingSection}
          {treatSection}
        </div>
      )}

      {past.length === 0 ? null : (
        <>
          <SectionHead title="الدورات السابقة" note={<Counted n={past.length} forms={NOUN.cycle} />} />
          <div className="grid grid-cols-1 gap-2 px-5">
          {[...past].reverse().map((c) => {
            const t = c.totals
            const open = c.status !== 'closed'
            return (
              <Card key={c.id} className="p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[1rem] font-extrabold">{c.name}</p>
                  <Pill tone={open ? 'sky' : 'neutral'}>{open ? 'شغالة' : 'مقفولة'}</Pill>
                </div>
                <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                  <DateText>{arDate(c.start_date)}</DateText>
                  {c.end_date ? <> — <DateText>{arDate(c.end_date)}</DateText></> : null}
                </p>
                <div className="mt-2 grid grid-cols-3 ff-grid3 gap-2 border-t border-line-2 pt-2">
                  <div>
                    <div className="text-[0.7778rem] font-semibold text-ink-3">تكلفة</div>
                    <div className="text-[0.8333rem] font-extrabold"><Money value={t.cost} currency="" /></div>
                  </div>
                  <div className="border-s border-line-2 ps-2">
                    <div className="text-[0.7778rem] font-semibold text-ink-3">{open ? 'في الحوض' : 'مبيعات'}</div>
                    <div className="text-[0.8333rem] font-extrabold"><Money value={open ? t.inPondKg : t.revenue} currency={open ? 'كجم' : ''} /></div>
                  </div>
                  <div className="border-s border-line-2 ps-2">
                    <div className="text-[0.7778rem] font-semibold text-ink-3">{open ? (isGroupUnit ? 'تكلفة الكيلو على وزن الأحواض' : 'تكلفة الكيلو على وزن الحوض') : 'ربح'}</div>
                    <div className="text-[0.8333rem] font-extrabold">{open ? (t.costPerKgPond === null || t.costPerKgPond === undefined ? costPerKgText(null, t.costPerKgPondWhy) : <Num>{one(t.costPerKgPond)}</Num>) : <Money value={t.profit} currency="" />}</div>
                  </div>
                </div>
              </Card>
            )
          })}
          </div>
        </>
      )}
    </div>
  )
}


// منحنى الوزن: خط بسيط على الأرقام اللي هو سجلها، من غير محاور معقدة
function Growth({ samples }) {
  const list = (samples || []).filter((s) => s.avgG > 0)
  if (list.length < 2) return null
  const w = 280
  const h = 54
  const max = Math.max(...list.map((s) => s.avgG))
  const min = Math.min(...list.map((s) => s.avgG))
  const span = max - min || 1
  const pts = list.map((s, i) => {
    const x = (i / (list.length - 1)) * (w - 8) + 4
    const y = h - 6 - ((s.avgG - min) / span) * (h - 14)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-14 w-full" role="img" aria-label={`الوزن من ${list[0].avgG} لـ ${list[list.length - 1].avgG} جرام`}>
      <polyline points={pts} fill="none" stroke="var(--color-green)" strokeWidth="2" strokeLinecap="round" />
      {list.map((s, i) => {
        const [x, y] = pts.split(' ')[i].split(',')
        return <circle key={s.id} cx={x} cy={y} r="2.6" fill="var(--color-deep)" />
      })}
    </svg>
  )
}
