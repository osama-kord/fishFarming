import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import FarmArt from '../components/FarmArt'
import { Card, SectionHead, Pill, Bar, EmptyState, showToast, openSheet, LoadState } from '../components/ui'
import { Num, Money, money, one, arDate, daysUntil, Counted, NOUN, countedText, DateText, pct, today } from '../lib/format'
import { activeCycleId, bootstrap, addSample, answerWaterTurn, uploadFarmPhoto } from '../lib/api'
import WaterTurnCard from '../components/WaterTurn'
import { useData } from '../lib/useData'
import { openEntrySheet, openLotSheet } from '../lib/entries'

const QUICK = [
  { key: 'delivery', label: 'نقلة', icon: 'download' },
  { key: 'sale', label: 'بيع سمك', icon: 'fish', primary: true },
  { key: 'feed', label: 'علف', icon: 'sack' },
  { key: 'expense', label: 'مصروف', icon: 'receipt' },
  { key: 'stock', label: 'تسكين', icon: 'download' },
  { key: 'death', label: 'نافق', icon: 'alert' },
  { key: 'sample', label: 'عينة وزن', icon: 'scale' },
  { key: 'custom', label: 'سجل حر', icon: 'log' },
]

// A date the farm cares about, said the way a farmer says it.
function dueText(days) {
  if (days === null || days === undefined) return ''
  if (days < 0) return `متأخر ${countedText(Math.abs(days), NOUN.day)}`
  if (days === 0) return 'النهاردة'
  return `فاضل ${countedText(days, NOUN.day)}`
}

function cycleLine(cycle, pond, extra) {
  const bits = []
  if (pond) bits.push(`${one(pond.feddan)} فدان`)
  if (pond && pond.species) bits.push(pond.species)
  if (cycle && cycle.start_date) bits.push(`من ${arDate(cycle.start_date)}`)
  if (extra) bits.push(extra)
  return bits.join(' · ')
}


// صورة المزرعة: خانة واحدة فوق الهيرو. بتتصوّر من الموبايل وبتتصغّر قبل الرفع، عشان الشبكة عنده ضعيفة.
function shrinkImage(file, maxW = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const sw = img.naturalWidth || maxW
      const sh = img.naturalHeight || maxW
      const scale = Math.min(1, maxW / sw)
      const w = Math.max(1, Math.round(sw * scale))
      const h = Math.max(1, Math.round(sh * scale))
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      c.getContext('2d').drawImage(img, 0, 0, w, h)
      URL.revokeObjectURL(url)
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('الصورة ما اتصغرتش'))), 'image/jpeg', 0.82)
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('الملف مش صورة')) }
    img.src = url
  })
}

function FarmPhoto({ photo, onChanged }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const send = async (e) => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    try {
      const blob = await shrinkImage(f)
      await uploadFarmPhoto(blob)
      showToast('صورة المزرعة اتحفظت')
      await onChanged()
    } catch (err) { showToast(err?.message || 'الصورة ما اترفعتش', 'error') }
    setBusy(false)
  }
  return (
    <div className="mt-3 px-5">
      <input ref={input} type="file" accept="image/*" onChange={send} className="hidden" />
      <button type="button" onClick={() => input.current && input.current.click()} disabled={busy}
        className="relative block w-full overflow-hidden rounded-[18px] border border-line bg-surface text-start">
        {photo ? (
          <>
            <img src={photo} alt="صورة المزرعة" className="h-[104px] w-full object-cover" />
            <span className="absolute bottom-2 start-2 rounded-lg bg-black/45 px-2 py-1 text-[0.7778rem] font-bold text-white">
              {busy ? 'بيرفع…' : 'غيّر الصورة'}
            </span>
          </>
        ) : (
          <span className="relative block h-[104px] w-full overflow-hidden bg-green-soft">
            <FarmArt className="absolute inset-0 h-full w-full" />
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/45 to-transparent px-3 pb-2 pt-6">
              <span className="min-w-0 text-[0.7778rem] font-extrabold text-white">
                {busy ? 'بيرفع الصورة…' : 'صوّر مزرعتك — صورة واحدة تفضل هنا'}
              </span>
              <span className="ms-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/90 text-ink-2"><Icon name="plus" size={14} /></span>
            </span>
          </span>
        )}
      </button>
    </div>
  )
}

export default function Home({ onOpen, onTab }) {
  const { d, error, reload, setD } = useData()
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

  const { closed, running, obligations, costBreakdown, farm } = d
  // اللي اتدفع خلاص ما يفضلش في "مستحق قريب"
  const dues = (obligations || []).filter((o) => !o.paid)
  const top = costBreakdown.slice(0, 3)
  const rest = costBreakdown.slice(3).reduce((s, c) => s + c.amount, 0)
  const parts = [...top.map((c) => ({ key: c.key, value: c.amount, color: c.color })), { key: 'rest', value: rest, color: 'var(--color-line)' }]
  const hasCycle = Boolean(closed || running)

  // رد المناوبة بضغطة: الوقت اللي بيتسجل هو وقت الضغط نفسه
  const answerWater = async (t, a) => {
    try {
      await answerWaterTurn(t.id, a)
      showToast(a === 'arrived' ? 'اتسجلت إن المية وصلت' : a === 'missed' ? 'اتسجل إنها ماوصلتش' : 'الرد اترجع، بقت من غير رد')
      setD(await bootstrap())
    } catch (e) { showToast(e?.message || 'مش قادر أسجل الرد', 'error') }
  }

  const quick = async (q) => {
    const cycleId = activeCycleId(d)
    const runC = (d.cycles || []).find((c) => c?.status === 'running') || null
    // التسكين بقى لوط: نوع وعدد ووزن ومفرخ، مش حركة بمبلغ
    if (q.key === 'stock') {
      if (!runC) { showToast('مفيش دورة شغالة تتسجل عليها التسكينة', 'error'); return null }
      const lot = await openLotSheet({ pondId: runC.pond_id, cycleId: runC.id, fishTypes: d.fishTypes })
      if (lot) { const fresh = await bootstrap(); setD(fresh) }
      return lot
    }
    if (q.key !== 'sample') {
      const r = await openEntrySheet({ kind: q.key, cycleId, workers: d.workers, fishTypes: d.fishTypes })
      if (r) { const fresh = await bootstrap(); setD(fresh) }
      return r
    }
    // عينة الوزن بتتحفظ على الدورة نفسها: متوسط الوزن هو اللي بيحرك كيلو الحوض وتكلفة الكيلو
    const runningCycle = (d.cycles || []).find((c) => c?.status === 'running') || null
    if (!runningCycle) { showToast('مفيش دورة شغالة تتسجل عليها العينة', 'error'); return null }
    const r = await openSheet({
      title: 'عينة وزن',
      description: `بتتسجل على ${runningCycle.name}، ومتوسط الوزن بيتحدّث من آخر عينة.`,
      submitLabel: 'احفظ',
      fields: [
        { name: 'weight', label: 'متوسط وزن السمكة', type: 'number', required: true, hint: 'جرام' },
        { name: 'count', label: 'عدد السمك اللي اتوزن', type: 'number', hint: 'لو وزنت 30 سمكة، اكتب 30' },
        { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ],
      onSubmit: async (v) => {
        await addSample({ cycle_id: runningCycle.id, avg_g: +v.weight, fish_count: v.count ? +v.count : 0, sample_date: v.entry_date || today() })
        showToast('اتسجلت العينة، ومتوسط الوزن اتحدّث')
        const fresh = await bootstrap(); setD(fresh)
        return v
      },
    })
    return r
  }

  return (
    <div className="fade-up">
      <FarmPhoto photo={farm.photo} onChanged={async () => setD(await bootstrap())} />
      {/* hero: the last closed cycle, one number, nothing competing with it */}
      <button type="button" onClick={onOpen} className="mt-3 block w-full px-5 text-start">
        <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-bl from-deep to-deep-2 p-4 text-white">
          <div className="pointer-events-none absolute -start-10 -top-16 h-48 w-48 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(201,166,90,.22), rgba(201,166,90,0) 68%)' }} />
          {closed ? (
            <>
              <div className="flex items-center gap-1.5 text-[0.7778rem] font-bold text-gold">
                <i className="h-1.5 w-1.5 rounded-full bg-gold" /> آخر دورة قفلت
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <b className="money text-[1.8889rem] font-black leading-[44px]">{money(closed.profit)}</b>
                <span className="text-[1rem] font-semibold text-white/70">جنيه</span>
              </div>
              <p className="text-[0.8333rem] font-semibold text-white/75">
                {closed.pond ? `${closed.pond.name} · ` : ''}{closed.cycle.name}
                {closed.cycle.end_date ? <> · خلصت <DateText>{arDate(closed.cycle.end_date)}</DateText></> : null}
              </p>
              <div className="mt-3 flex ff-flex3 border-t border-white/15 pt-3">
                {[['تكلفة الكيلو', one(closed.costPerKg)], ['اتبيع بـ', one(closed.avgPrice)], ['ربح الكيلو', closed.avgPrice !== null && closed.costPerKg !== null ? one(closed.avgPrice - closed.costPerKg) : '—']].map(([l, v], i) => (
                  <div key={l} className={`flex-1 ${i ? 'border-s border-white/15 ps-3' : ''}`}>
                    <div className="text-[0.7778rem] font-semibold text-white/55">{l}</div>
                    <div className="mt-0.5 text-[1.1111rem] font-extrabold">{v}</div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 text-[0.7778rem] font-bold text-gold">
                <i className="h-1.5 w-1.5 rounded-full bg-gold" /> لسه مفيش دورة قفلت
              </div>
              <div className="mt-2 text-[1.1111rem] font-extrabold leading-7">أول دورة تقفلها هتلاقي أرقامها هنا</div>
              <p className="mt-1 text-[0.8333rem] font-semibold text-white/75">
                سجّل العلف والمصاريف والبيع على الدورة الشغالة، ولما تقفلها بيطلعلك الربح وتكلفة الكيلو.
              </p>
            </>
          )}
        </div>
      </button>

      <div className="mt-2.5 px-5">
        <WaterTurnCard turns={d.waterTurns} onAnswer={answerWater} onOpen={() => onTab && onTab('water')} />
      </div>

      <SectionHead
        title="الدورات"
        note={<><Counted n={farm.ponds || 0} forms={NOUN.pond} /> · <Counted n={farm.feddan || 0} forms={NOUN.feddan} /></>}
        action={hasCycle ? 'الكل' : undefined}
      />

      <div className="grid gap-2.5 px-5">
        {closed ? (
          <Card className="p-3">
            <div className="flex items-center gap-2">
              <b className="text-[1rem] font-extrabold">{closed.pond ? closed.pond.name : closed.cycle.name}</b>
              <Pill>مقفولة</Pill>
              <div className="ms-auto text-end">
                <div className="text-[0.7778rem] font-semibold text-ink-3">الربح</div>
                <div className="text-[1.5556rem] font-extrabold leading-7 text-green">{money(closed.profit)}</div>
              </div>
            </div>
            <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
              {cycleLine(closed.cycle, closed.pond, closed.cycle.end_date ? `لـ ${arDate(closed.cycle.end_date)}` : null)}
              {closed.kgSold ? <> · خرج <Num>{money(closed.kgSold)}</Num> كجم</> : null}
            </p>
            <div className="mt-2"><Bar parts={parts} /></div>
            <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[0.7778rem] font-semibold text-ink-3">
              {top.map((c) => (
                <span key={c.key} className="inline-flex items-center gap-1">
                  <i className="h-1.5 w-1.5 rounded-sm" style={{ background: c.color }} />
                  {c.label} <Num>{pct(c.amount, closed.cost)}</Num>
                </span>
              ))}
              <span className="inline-flex items-center gap-1">
                <i className="h-1.5 w-1.5 rounded-sm bg-line" /> باقي <Num>{pct(rest, closed.cost)}</Num>
              </span>
            </div>
          </Card>
        ) : null}

        {running ? (
          <Card className="p-3">
            <div className="flex items-center gap-2">
              <b className="text-[1rem] font-extrabold">{running.pond ? running.pond.name : running.cycle.name}</b>
              <Pill tone="green">شغالة</Pill>
              <div className="ms-auto text-end">
                <div className="text-[0.7778rem] font-semibold text-ink-3">صرفت</div>
                <div className="text-[1.5556rem] font-extrabold leading-7">{money(running.cost)}</div>
              </div>
            </div>
            <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
              {cycleLine(running.cycle, running.pond, running.day ? `يوم ${running.day}` : null)}
            </p>
            <div className="mt-2.5 grid grid-cols-3 ff-grid3 gap-2 border-t border-line-2 pt-2.5">
              {[['في الحوض', running.inPondKg === null || running.inPondKg === undefined ? 'مش معروف' : money(running.inPondKg), running.inPondKg === null || running.inPondKg === undefined ? '' : 'كجم'], [running.costPerKgBasis === 'pond' ? 'تكلفة كيلو الحوض' : 'تكلفة الكيلو', one(running.costPerKg), ''], ['متوسط الوزن', running.avgWeightG ? money(running.avgWeightG) : '—', running.avgWeightG ? 'جم' : '']].map(([l, v, u], i) => (
                <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                  <div className="mt-0.5 text-[1rem] font-extrabold"><Num>{v}</Num>{u ? <span className="text-[0.66em] font-semibold opacity-70"> {u}</span> : null}</div>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        {running ? (function () {
          const cRows = (d.entries || []).filter((e) => e.cycleId === running.cycle.id && Number(e.commission) > 0)
          const cOther = Number(running.commissionOther || 0)
          const cMine = Number(running.commissionSelf || 0)
          return (
            <Card className="mt-2 p-3">
              <div className="flex items-center gap-2">
                <b className="text-[1rem] font-extrabold">العمولات</b>
                <span className="text-[0.7778rem] font-semibold text-ink-3">على {running.cycle.name}</span>
                <span className="ms-auto text-[0.7778rem] font-bold text-ink-3">{cRows.length ? <><Num>{cRows.length}</Num> عمولة</> : 'مفيش'}</span>
              </div>
              <p className="mt-1 text-[0.7778rem] font-semibold leading-4 text-ink-3">{cMine ? 'عمولتك دخل تاني: بتدخل الربح وإيدك، ومش جزء من إيراد البيعة.' : 'فوق سعر البيع — مش مصروف على الدورة ومش بتقلل الربح.'}</p>
              <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-line-2 pt-2">
                <span className="text-[0.7778rem] font-bold">واخدها غيرك</span>
                <span className="text-[0.8333rem] font-extrabold">{cOther ? <Money value={cOther} /> : <span className="font-bold text-ink-3">مفيش</span>}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <span className="text-[0.7778rem] font-bold">ليك إنت</span>
                <span className="text-[0.8333rem] font-extrabold text-green">{cMine ? <Money value={cMine} /> : <span className="font-bold text-ink-3">مفيش</span>}</span>
              </div>
              {cRows.length ? (
                <div className="mt-1.5 border-t border-line-2 pt-1">
                  {cRows.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-2 py-1">
                      <span className="truncate text-[0.7778rem] font-bold">{e.party || e.title}</span>
                      <span className="shrink-0 text-[0.7778rem] font-extrabold"><Money value={e.commission} /></span>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          )
        })() : null}

        {running ? <FeedDays entries={d.entries} running={running} /> : null}

        {!hasCycle ? (
          <EmptyState
            icon="pond"
            title="مفيش دورة على الحوض"
            line="ابدأ دورة من شاشة الأحواض، وبعدها تسجّل العلف والمصاريف والبيع هنا."
          />
        ) : null}
      </div>

      <SectionHead title="تسجيل سريع" note="بضغطة" />
      <div className="grid grid-cols-3 ff-grid3 gap-2 px-5">
        {QUICK.map((q) => (
          <button key={q.key} type="button" onClick={() => quick(q)}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl border text-[0.8333rem] font-bold ${
              q.primary ? 'border-deep bg-deep text-white' : 'border-line bg-surface text-ink'}`}>
            <Icon name={q.icon} size={19} className={q.primary ? 'text-gold' : 'text-green'} />
            {q.label}
          </button>
        ))}
      </div>

      <SectionHead title="مستحق قريب" note={<Counted n={dues.length} forms={NOUN.due} />} />
      <div className="grid gap-2 px-5">
        {dues.length === 0 ? (
          <EmptyState icon="cal" title="مفيش استحقاقات مسجّلة" line="الإيجار والرخصة والأقساط بتتسجّل من شاشة اللي عليك." />
        ) : dues.slice(0, 2).map((o) => {
          const days = daysUntil(o.due)
          return (
            <Card key={o.id} className="flex items-center gap-3 p-3.5 overflow-hidden">
              <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-clay-soft text-clay"><Icon name="cal" size={17} /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[1rem] font-extrabold">{o.title}</p>
                <p className="text-[0.7778rem] font-semibold text-ink-3">مستحق <DateText>{arDate(o.due)}</DateText></p>
              </div>
              <div className="ms-auto text-end">
                <div className="text-[1rem] font-extrabold"><Money value={o.amount} /></div>
                <div className={`text-[0.7778rem] font-bold ${days !== null && days < 0 ? 'text-clay' : 'text-ink-3'}`}>{dueText(days)}</div>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

// العلف يوم بيوم: كل يوم في الدورة ليه خانة، واليوم اللي مفيهوش علف بيبان بخانة فاضية
const daysWord = (n) => (n === 1 ? 'يوم' : n === 2 ? 'يومين' : n >= 3 && n <= 10 ? 'أيام' : 'يوم')

function FeedDays({ entries, running }) {
  const start = running?.cycle?.start_date
  if (!start) return null
  const cycleId = running.cycle.id
  const byDay = new Map()
  for (const e of entries || []) {
    if (e.cycleId !== cycleId || e.kind !== 'feed') continue
    byDay.set(e.date, (byDay.get(e.date) || 0) + (Number(e.kg) || 0))
  }
  const days = []
  const from = new Date(`${start}T00:00:00`)
  const today = new Date()
  for (let dt = new Date(from); dt <= today && days.length < 200; dt.setDate(dt.getDate() + 1)) {
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    days.push({ key, day: dt.getDate(), kg: byDay.get(key) || 0 })
  }
  const fedDays = days.filter((x) => x.kg > 0).length
  const totalKg = days.reduce((s, x) => s + x.kg, 0)
  const last = days.slice(-14)
  return (
    <Card className="mt-2 p-3">
      <div className="flex items-baseline gap-2">
        <b className="text-[1rem] font-extrabold">العلف يوم بيوم</b>
        <span className="ms-auto text-[0.7778rem] font-semibold text-ink-3">
          علف في <Num>{fedDays}</Num> {daysWord(fedDays)} من <Num>{days.length}</Num> يوم
        </span>
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {last.map((x) => (
          <div key={x.key} className={`rounded-lg px-1 py-1.5 text-center ${x.kg > 0 ? 'bg-green-soft' : 'bg-paper-2'}`}>
            <div className="text-[0.7778rem] font-semibold text-ink-3"><Num>{x.day}</Num></div>
            <div className={`text-[0.7778rem] font-extrabold ${x.kg > 0 ? 'text-green' : 'text-ink-3'}`}>
              {x.kg > 0 ? <Num>{money(x.kg)}</Num> : '—'}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[0.7778rem] font-semibold leading-5 text-ink-3">
        آخر <Num>{last.length}</Num> يوم. إجمالي الدورة <Num>{money(totalKg)}</Num> كجم في <Num>{fedDays}</Num> {daysWord(fedDays)} علف.
      </p>
    </Card>
  )
}
