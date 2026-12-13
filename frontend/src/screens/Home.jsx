import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, showToast, openSheet, LoadState, Pill } from '../components/ui'
import { Num, Money, money, one, costPerKgText, arDate, Counted, NOUN, DateText, today } from '../lib/format'
import { activeCycleId, bootstrap, addSample } from '../lib/api'
import { useData } from '../lib/useData'
import { openEntrySheet, openLotSheet, pickRunningCycle } from '../lib/entries'
import { buildNeeds, useFeedRunout, lastSaleForPondGrade, lastFarmSale, pondGrade } from '../lib/needs'
import { NeedRow, NeedsSheet } from '../components/NeedsList'

// تسجيل سريع: 4 أنواع فوق، والباقي في شيت تاني عشان السطح يفضل قصير
const QUICK = [
  { key: 'feed', label: 'علف', icon: 'sack' },
  { key: 'expense', label: 'مصروف', icon: 'receipt' },
  { key: 'sale', label: 'بيع سمك', icon: 'fish' },
  { key: 'sample', label: 'عينة وزن', icon: 'scale' },
]

const QUICK_MORE = [
  { key: 'delivery', label: 'نقلة', icon: 'download' },
  { key: 'stock', label: 'تسكين', icon: 'download' },
  { key: 'death', label: 'نافق', icon: 'alert' },
  { key: 'custom', label: 'سجل حر', icon: 'log' },
]

function clockText(dt) {
  const t = dt || new Date()
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
}

export default function Home({ onOpen, onTab }) {
  const { d, error, reload, setD } = useData()
  const ro = useFeedRunout()
  const [allOpen, setAllOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [syncedAt] = useState(() => new Date())
  const opened = useRef(false)
  useEffect(() => {
    if (!d || opened.current) return
    const qs = new URLSearchParams(location.search)
    const k = qs.get('sheet')
    if (!k) return
    opened.current = true
    openEntrySheet({ kind: k, cycleId: activeCycleId(d), initial: { kg: qs.get('kg') || undefined, unit_price: qs.get('price') || undefined } })
  }, [d])
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const needs = buildNeeds(d, ro)
  const go = (k) => { if (k && onTab) onTab(k) }

  const openMode = d.farm?.pondMode === 'open'
  const runningCycles = (d.cycles || []).filter((c) => c.status === 'running')
    .map((c) => {
      const pond = (d.ponds || []).find((p) => Number(p.id) === Number(c.pond_id)) || null
      // جسم المية: مجموعة أحواض متوصلة مع بعض، ولا حوض لوحده
      const grp = c.groupKey ? (d.groups || []).find((g) => Number(g.key) === Number(c.groupKey)) || null : null
      const unitLabel = grp ? grp.label : (pond ? pond.name : c.name)
      const isGroupUnit = Boolean(grp && grp.size > 1)
      const grade = pondGrade(pond, c)
      // المزرعة المفتوحة: آخر بيعة على المزرعة، مش على حوض
      return { c, pond, grade, unitLabel, isGroupUnit, price: (d.farm?.pondMode !== 'separate') ? lastFarmSale(d) : lastSaleForPondGrade(d, c.pond_id, grade) }
    })
    .sort((a, b) => (Number(b.c.day) || 0) - (Number(a.c.day) || 0) || (Number(b.c.cost) || 0) - (Number(a.c.cost) || 0))
    .slice(0, 3)

  const cash = (d.cashHands || []).reduce((s, h) => s + (Number(h.inHand) || 0), 0)
  const owedToMe = (d.receivables || []).reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const iOwe = (d.payables || []).reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const net = owedToMe - iOwe
  const closed = d.closed
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false

  const quick = async (q) => {
    const cycleId = await pickRunningCycle(d)
    if (!cycleId) return null
    // جسم المية اللي اتختار فوق، مش أول دورة في القايمة
    const runC = (d.cycles || []).find((c) => Number(c?.id) === Number(cycleId)) || null
    if (q.key === 'stock') {
      if (!runC) { showToast('مفيش دورة شغالة تتسجل عليها التسكينة', 'error'); return null }
      const lot = await openLotSheet({ pondId: runC.pond_id, cycleId: runC.id, fishTypes: d.fishTypes })
      if (lot) { const fresh = await bootstrap({ force: true }); setD(fresh) }
      return lot
    }
    if (q.key !== 'sample') {
      const r = await openEntrySheet({ kind: q.key, cycleId, workers: d.workers, fishTypes: d.fishTypes, harvests: d.harvests })
      if (r) { const fresh = await bootstrap({ force: true }); setD(fresh) }
      return r
    }
    if (!runC) { showToast('مفيش دورة شغالة تتسجل عليها العينة', 'error'); return null }
    const r = await openSheet({
      title: 'عينة وزن',
      description: `بتتسجل على ${runC.name}، ومتوسط الوزن بيتحدّث من آخر عينة.`,
      submitLabel: 'احفظ',
      fields: [
        { name: 'weight', label: 'متوسط وزن السمكة', type: 'number', required: true, hint: 'جرام' },
        { name: 'count', label: 'عدد السمك اللي اتوزن', type: 'number', hint: 'لو وزنت 30 سمكة، اكتب 30' },
        { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      onSubmit: async (v) => {
        await addSample({ cycle_id: runC.id, avg_g: +v.weight, fish_count: v.count ? +v.count : 0, sample_date: v.entry_date || today() })
        showToast('اتسجلت العينة، ومتوسط الوزن اتحدّث')
        const fresh = await bootstrap({ force: true }); setD(fresh)
        return v
      },
    })
    return r
  }

  return (
    <div className="fade-up">
      <SectionHead
        title="محتاج منك النهاردة"
        note={needs.count ? <Counted n={needs.count} forms={{ one: 'حاجة', two: 'حاجتين', few: 'حاجات', many: 'حاجة' }} /> : null}
        action={needs.count ? 'شوف الكل' : undefined}
        onAction={() => setAllOpen(true)}
      />
      <div className="px-5">
        {needs.count === 0 ? (
          <Card className="p-4 text-center">
            <p className="text-[1rem] font-extrabold">مفيش حاجة مستعجلة النهاردة</p>
            {needs.next ? (
              <p className="mt-1 text-[0.8333rem] font-semibold text-ink-3">أقرب حاجة: {needs.next.title} بعد {needs.next.days} يوم</p>
            ) : null}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-2">
            {needs.rows.slice(0, 3).map((r) => <NeedRow key={r.key} row={r} onGo={go} />)}
          </div>
        )}
      </div>

      {/* ملخص المزرعة: مدخل بضغطة واحدة، والشريط السفلي بيفضل أربع تابات */}
      <div className="mt-3 px-5">
        <Card as="button" className="w-full p-3 text-start" onClick={() => go('summary')}>
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-gold-soft text-gold-ink">
              <Icon name="chart" size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[1rem] font-extrabold text-ink">ملخص المزرعة</span>
              <span className="block text-[0.7778rem] font-semibold text-ink-3">نقلات العلف · الطلعات · الأنواع · الفلوس</span>
            </span>
            <span className="shrink-0 text-[0.7778rem] font-bold text-green">افتح</span>
          </div>
        </Card>
      </div>

      <SectionHead
        title="الدورات الشغالة"
        note={runningCycles.length
          ? (openMode
            ? <>{d.farm.feddan > 0 ? <><Counted n={d.farm.feddan} forms={NOUN.feddan} /> · </> : null}الأحواض مفتوحة على بعضها</>
            : (d.farm.pondMode === 'mixed'
              ? <>{d.farm.feddan > 0 ? <><Counted n={d.farm.feddan} forms={NOUN.feddan} /> · </> : null}{(d.groups || []).map((g) => g.label).join(' · ')}</>
              : <><Counted n={runningCycles.length} forms={NOUN.pond} /> · <Counted n={d.farm.feddan || 0} forms={NOUN.feddan} /></>))
          // الفدادين جنب عدد الأحواض: حجم المزرعة يبان من غير ما يفتح شاشة الأحواض
          : <><Counted n={(d.ponds || []).length} forms={NOUN.pond} />{Number(d.farm?.feddan) > 0 ? <> · <Counted n={d.farm.feddan} forms={NOUN.feddan} /></> : null} · مفيش دورة شغالة</>}
        action={runningCycles.length ? 'كل الأحواض' : undefined}
        onAction={() => go('ponds')}
      />
      <div className="grid grid-cols-1 gap-2 px-5">
        {d.farm.pondMode !== 'open' && d.farm.accountingMode === 'pooled' && d.farmPool && runningCycles.length ? (
          <Card className="w-full p-3">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <b className="text-[1rem] font-extrabold">المزرعة كلها في بعضها</b>
              <span className="ms-auto shrink-0 text-[0.7778rem] font-semibold text-ink-3">
                <Counted n={d.farmPool.ponds} forms={NOUN.pond} /> · <Counted n={d.farm.feddan || 0} forms={NOUN.feddan} />
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 ff-grid3 gap-2 border-t border-line-2 pt-2">
              {[['صرفت', <Money key="c" value={d.farmPool.cost} />],
                ['تكلفة الكيلو', d.farmPool.costPerKg === null ? 'مش معروف' : <Num key="k">{one(d.farmPool.costPerKg)}</Num>],
                ['الربح', <Money key="p" value={d.farmPool.profit} />]].map(([l, v], i) => (
                <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                  <div className="mt-0.5 text-[1rem] font-extrabold">{v}</div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[0.7778rem] font-semibold text-ink-3">
              الأرقام دي مجموع كل الأحواض الشغالة. الحوض لوحده تحت زي ما هو.
            </p>
          </Card>
        ) : null}
        {runningCycles.length === 0 ? (
          <EmptyState icon="pond" title="مفيش دورة شغالة" line={d.farm.pondMode === 'open' ? 'المزرعة مفتوحة على بعضها: ابدأ دورة المزرعة من شاشة الأحواض، وبعدها تسجّل العلف والمصاريف والبيع هنا.' : 'ابدأ دورة من شاشة الأحواض، وبعدها تسجّل العلف والمصاريف والبيع هنا.'} />
        ) : runningCycles.map(({ c, pond, grade, price, unitLabel, isGroupUnit }) => {
          // الشغالة رقمها على وزن الحوض، والمقفولة رقمها الفعلي على كيلو الإنتاج
          const costRaw = c.status === 'running' ? c.costPerKgPond : c.costPerKg
          const cost = costRaw === null || costRaw === undefined ? null : Number(costRaw)
          // المطابقة معروفة بس لما الدرجة اللي في الحوض معروفة وآخر بيعة مسجّلة بنفس الدرجة
          const perKg = price ? price.perKg : null
          const diff = cost !== null && perKg !== null ? perKg - cost : null
          const verdict = diff === null
            ? (price
              // فيه سعر بس التكلفة لسه مش معروفة: نقول كده بدل ما نقول «مفيش سعر» وفوقه السعر
              ? { text: 'التكلفة لسه مش معروفة عشان نقارن', tone: 'text-ink-3' }
              : (grade === 'مخلوط'
                ? { text: 'مخلوط — مفيش سعر واحد للمقارنة', tone: 'text-ink-3' }
                : { text: 'لسه ما فيش سعر', tone: 'text-ink-3' }))
            : diff >= 0
              ? { text: `رابح ${one(Math.abs(diff))} جنيه في الكيلو`, tone: 'text-ink' }
              : { text: `خسران ${one(Math.abs(diff))} في الكيلو`, tone: 'text-clay' }
          // العمود التالت ما بيتكتبش «مفيش» والتحت كمان «لسه ما فيش سعر»: الحقيقة تقال مرة واحدة
          const stats = [
            ['صرفت', <Money key="c" value={c.cost} />],
            [c.status === 'running' ? (openMode ? 'تكلفة الكيلو على وزن المزرعة' : (isGroupUnit ? 'تكلفة الكيلو على وزن الأحواض' : 'تكلفة الكيلو على وزن الحوض')) : 'تكلفة الكيلو الفعلية', cost === null ? costPerKgText(null, c.status === 'running' ? c.costPerKgPondWhy : c.costPerKgWhy) : <Num key="k">{one(cost)}</Num>],
          ]
          if (price) stats.push(['آخر بيعة', <Num key="p">{one(price.perKg)}</Num>])
          else if (grade === 'مخلوط') stats.push(['آخر بيعة', 'مخلوط'])
          return (
            <Card key={c.id} as="button" className="w-full p-3 text-start"
              onClick={() => go(`pond:${(grp && grp.ids.length) ? grp.ids[0] : c.pond_id}`)}>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <b className="text-[1rem] font-extrabold">{unitLabel}</b>
                {isGroupUnit ? <Pill>{openMode ? 'أرقام المزرعة' : 'متوصلين مع بعض'}</Pill> : null}
                <span className="shrink-0 text-[0.7778rem] font-semibold text-ink-3">
                  {c.day === null || c.day === undefined ? null : <>يوم <Num>{c.day}</Num></>}
                </span>
                <span className="ms-auto shrink-0 whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">
                  {openMode ? 'في المزرعة' : (isGroupUnit ? 'في الأحواض' : 'في الحوض')} <b className="text-ink">{c.totals && c.totals.inPondKg !== null && c.totals.inPondKg !== undefined ? <><Num>{money(c.totals.inPondKg)}</Num> كجم</> : 'مش معروف'}</b>
                </span>
              </div>
              <div className={`mt-2 grid gap-2 border-t border-line-2 pt-2 ${stats.length > 2 ? 'grid-cols-3 ff-grid3' : 'grid-cols-2 ff-grid2'}`}>
                {stats.map(([l, v], i) => (
                  <div key={i} className={i ? 'border-s border-line-2 ps-2' : ''}>
                    <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                    <div className="mt-0.5 text-[1rem] font-extrabold">{v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-baseline gap-2 border-t border-line-2 pt-2">
                <span className={`text-[0.8333rem] font-extrabold ${verdict.tone}`}>{verdict.text}</span>
                {price ? (
                  <span className="ms-auto text-[0.72rem] font-semibold text-ink-3">
                    سعر آخر بيعة ليك{price.grade ? ` · ${price.grade}` : ''}{price.date ? <> · <DateText>{arDate(price.date)}</DateText></> : null}
                  </span>
                ) : null}
              </div>
            </Card>
          )
        })}
      </div>

      <SectionHead title="تسجيل سريع" />
      <div className="px-5">
        <div className="grid grid-cols-4 gap-2">
          {QUICK.map((q) => (
            <button key={q.key} type="button" onClick={() => quick(q)}
              className="flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface text-[0.8333rem] font-bold text-ink">
              <Icon name={q.icon} size={19} className="text-green" />
              {q.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setMoreOpen(true)}
          className="mt-2 w-full text-center text-[0.8333rem] font-bold text-green">
          كل الأنواع (<Num>8</Num>)
        </button>
      </div>

      <SectionHead title="الفلوس" action="التفاصيل" onAction={() => go('money')} />
      <div className="px-5">
        <Card className="p-3">
          <button type="button" onClick={() => go('cash')} className="flex w-full items-baseline gap-2 text-start">
            <span className="text-[0.8333rem] font-bold text-ink-2">في الإيد</span>
            <b className="ms-auto text-[1.5556rem] font-black leading-8"><Money value={cash} /></b>
          </button>
          <button type="button" onClick={() => go('money')}
            className="mt-2 flex w-full flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-line-2 pt-2 text-start text-[0.8333rem] font-semibold text-ink-2">
            <span>ليه عند الناس <b className="text-ink"><Money value={owedToMe} /></b></span>
            <span className="text-ink-3">·</span>
            <span>عليه للناس <b className="text-ink"><Money value={iOwe} /></b></span>
            <span className="text-ink-3">·</span>
            <span>الصافي <b className={net >= 0 ? 'text-green' : 'text-clay'}><Money value={net} /></b></span>
          </button>
        </Card>
      </div>

      <SectionHead title="آخر دورة قفلت" />
      <div className="px-5">
        {closed ? (
          <Card className="flex items-center gap-2 p-3">
            <p className="min-w-0 flex-1 text-[0.8333rem] font-semibold leading-5 text-ink-2">
              آخر دورة: {Number(closed.profit) < 0 ? 'خسارة' : 'ربح'} <b className="text-ink"><Money value={Math.abs(Number(closed.profit) || 0)} /></b>
              {closed.complete === false ? <span className="text-clay"> · تكلفة ناقصة</span> : null}
              {closed.costPerKg !== null && closed.costPerKg !== undefined ? <> · تكلفة الكيلو <b className="text-ink"><Num>{one(closed.costPerKg)}</Num></b></> : null}
              {closed.avgPrice !== null && closed.avgPrice !== undefined ? <> · اتبيع بـ <b className="text-ink"><Num>{one(closed.avgPrice)}</Num></b></> : null}
            </p>
            <button type="button" onClick={() => onOpen && onOpen()} className="shrink-0 text-[0.7778rem] font-bold text-green">شوف التقفيل</button>
          </Card>
        ) : (
          <Card className="p-3">
            <p className="text-[0.8333rem] font-semibold text-ink-3">لسه مفيش دورة قفلت. أول دورة تقفلها هتلاقي أرقامها هنا.</p>
          </Card>
        )}
      </div>

      <p className="mt-4 px-5 pb-2 text-center text-[0.72rem] font-semibold text-ink-3">
        {online ? <>آخر تحديث <Num>{clockText(syncedAt)}</Num> · متزامن</> : <>مش متزامن، البيانات من <Num>{clockText(syncedAt)}</Num></>}
      </p>

      <NeedsSheet open={allOpen} needs={needs} onClose={() => setAllOpen(false)} onGo={go} />

      {moreOpen ? (
        <div className="fixed inset-0 z-[70] flex items-end bg-black/45" onClick={() => setMoreOpen(false)}>
          <div onClick={(e) => e.stopPropagation()}
            className="sheet-panel w-full rounded-t-3xl bg-surface p-5 shadow-2xl"
            style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
            <div className="flex items-center justify-between">
              <p className="text-[1.1111rem] font-extrabold">كل الأنواع</p>
              <button type="button" onClick={() => setMoreOpen(false)} aria-label="اقفل"
                className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-2">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {QUICK_MORE.map((q) => (
                <button key={q.key} type="button" onClick={() => { setMoreOpen(false); quick(q) }}
                  className="flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface text-[0.8333rem] font-bold text-ink">
                  <Icon name={q.icon} size={19} className="text-green" />
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
