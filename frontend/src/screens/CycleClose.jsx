import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, LoadState, CostSources } from '../components/ui'
import { Num, Money, money, one, costPerKgText, arDate, NOUN, countedText } from '../lib/format'
import { bootstrap, fetchClosedCycle } from '../lib/api'
import { useData } from '../lib/useData'
import { shareSheet } from '../lib/share'

export default function CycleClose({ onTab } = {}) {
  const { d, error, reload, setD } = useData()
  const reportRef = useRef(null)
  const [busyShare, setBusyShare] = useState(false)
  // أي دورة مقفولة، مش آخر واحدة بس: هو اللي بيختار يقرا تقرير أنهي واحدة
  const [pickedId, setPickedId] = useState(null)
  const [picked, setPicked] = useState(null)
  const [pickBusy, setPickBusy] = useState(false)
  useEffect(() => {
    if (!pickedId) { setPicked(null); return }
    let alive = true
    setPickBusy(true)
    fetchClosedCycle(pickedId)
      .then((r) => { if (alive) setPicked(r) })
      .catch(() => { if (alive) setPicked(null) })
      .finally(() => { if (alive) setPickBusy(false) })
    return () => { alive = false }
  }, [pickedId])
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const { closed: lastClosed, costBreakdown } = d
  const closed = picked || lastClosed
  if (!closed) {
    return (
      <div>
        <SectionHead title="التقفيل" note="أرقام الدورة بعد ما تقفل" />
        <div className="px-5">
          <EmptyState
            icon="chart"
            title="مفيش دورة مقفولة"
            line="لما تقفل دورة من شاشة الحوض، التكلفة والربح وتكلفة الكيلو بتتثبت هنا."
          />
        </div>
      </div>
    )
  }
  const commissions = (d.entries || []).filter((e) => e.cycleId === closed.cycle.id && Number(e.commission) > 0)
  const costShare = closed.avgPrice > 0 ? Math.round((closed.costPerKg / closed.avgPrice) * 100) : null
  const partnerShare = Number(d.partner?.share ?? 0)
  const hisCut = Math.round((closed.profit * partnerShare) / 100)
  const myCut = closed.profit - hisCut
  const entryCount = Number(closed.entryCount || 0)
  const countWord = entryCount >= 11 ? 'حركة' : entryCount >= 3 ? 'حركات' : 'حركة'
  const shareReport = async (format = 'png') => {
    setBusyShare(true)
    try {
      await shareSheet(reportRef.current, { name: `تقفيل-${closed.cycle.name}`, format })
    } catch (e) {
      if (e && e.name !== 'AbortError') showToast('مش قادر أشارك دلوقتي، جرّب تاني', 'error')
    }
    setBusyShare(false)
  }

  const closedCycles = (d.cycles || []).filter((c) => c.status === 'closed')
  return (
    <div className="pb-40">
      {closedCycles.length > 1 ? (
        <div className="no-print px-5 pt-2">
          <label className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">تقرير أنهي دورة؟</label>
          <select
            value={pickedId || closed.cycle.id}
            onChange={(e) => setPickedId(e.target.value ? Number(e.target.value) : null)}
            className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[0.9444rem] font-bold text-ink">
            {closedCycles.map((c) => (
              <option key={c.id} value={c.id}>{c.unitLabel || c.name} · {arDate(c.end_date || c.start_date)}</option>
            ))}
          </select>
          {pickBusy ? <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">بيتحمّل…</p> : null}
        </div>
      ) : null}
      <div className="no-print sticky top-[65px] z-20 flex items-center gap-2 border-b border-line/70 bg-paper/92 px-5 py-2.5 backdrop-blur">
        <button type="button" aria-label="رجوع" onClick={() => onTab && onTab('home')} className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface">
          <Icon name="back" size={17} className="-scale-x-100" />
        </button>
        <div className="min-w-0">
          <p className="text-[1rem] font-extrabold leading-5">التقفيل{closed.pond ? ` · ${closed.pond.name}` : ''}</p>
          <p className="text-[0.7778rem] font-semibold text-ink-3">{closed.cycle.name}{closed.cycle.end_date ? ` · قفلت ${arDate(closed.cycle.end_date)}` : ''}</p>
        </div>
        <button type="button" aria-label="مشاركة" onClick={shareReport}
          className="ms-auto grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="share" size={16} />
        </button>
      </div>

      {/* الورقة: رأس باسم المزرعة وصاحبها وتليفونه، وبعده التقرير نفسه */}
      <div ref={reportRef} className="print-sheet light-island bg-white pb-3">
      <div className="px-5 pt-3">
        <div className="border-b border-line-2 pb-2">
          <div className="flex items-baseline justify-between gap-2">
            <p className="whitespace-nowrap text-[1rem] font-extrabold">{d.farm?.name || 'المزرعة'}</p>
            <p className="whitespace-nowrap text-[0.8333rem] font-extrabold">تقرير تقفيل دورة</p>
          </div>
          <p className="mt-0.5 whitespace-nowrap text-[0.7778rem] font-semibold text-ink-3">{[d.farm?.owner, d.farm?.phone].filter(Boolean).join(' · ')}</p>
          <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
            {closed.cycle.name}{closed.cycle.end_date ? ` · قفلت ${arDate(closed.cycle.end_date)}` : ''}
            {closed.pond ? ` · ${closed.pond.name}` : ''}
          </p>
        </div>
      </div>

      {/* verdict */}
      <div className="mt-3 px-5">
        <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-bl from-deep to-deep-2 p-[18px] text-white">
          <div className="pointer-events-none absolute -start-12 -top-20 h-56 w-56 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(201,166,90,.2), rgba(201,166,90,0) 70%)' }} />
          <div className="flex items-center justify-between">
            <span className="text-[0.7778rem] font-bold text-gold">
              {(() => {
                // دورة كل سمكها اتنقل لحوض تاني: مفيش بيع ومفيش خسارة، دي نقلة مش خسارة
                const movedOnly = !(Number(closed.kgSold) > 0) && Number(closed.transferredOutKg) > 0
                if (movedOnly) return 'الدورة قفلت والسمك اتنقل'
                return Number(closed.profit) >= 0 ? 'الدورة كسبت' : 'الدورة خسرت'
              })()}
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[0.7778rem] font-bold text-white/80">
              <Num>{money(closed.kgSold)}</Num> كجم خرجت
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <b className="money text-[1.8889rem] font-black leading-[48px]">{money(Math.abs(Number(closed.profit) || 0))}</b>
            <span className="text-[1rem] font-semibold text-white/70">
              جنيه{(!(Number(closed.kgSold) > 0) && Number(closed.transferredOutKg) > 0) ? '' : (Number(closed.profit) < 0 ? ' خسارة' : '')}
            </span>
          </div>
          <p className="text-[0.8333rem] font-semibold text-white/75">
            تكلفة الكيلو الفعلية{' '}
            {closed.costPerKg === null || closed.costPerKg === undefined
              ? <b className="text-white">{costPerKgText(null, closed.costPerKgWhy)}</b>
              : <><Num>{one(closed.costPerKg)}</Num> جنيه</>}
            {' '}· اتباع بـ <Num>{closed.avgPrice === null || closed.avgPrice === undefined ? '—' : one(closed.avgPrice)}</Num> جنيه
            {closed.costPerKg === null || closed.costPerKg === undefined
              ? <span className="block text-white/60">مفيش كيلو إنتاج يتقسم عليه، فالتكلفة الفعلية للكيلو مش معروفة.</span>
              : null}
          </p>
        </div>
      </div>

      {closed.complete === false ? (
        <div className="mt-2.5 px-5">
          <Card className="p-4">
            <p className="text-[0.8333rem] font-extrabold text-clay">الدورة دي قفلت بتكلفة ناقصة</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              الأرقام فوق محسوبة على اللي اتسجل بس، والربح فيها أعلى من الحقيقة. اللي ناقص:
            </p>
            <ul className="mt-2 space-y-1.5">
              {(closed.missing || []).map((g) => (
                <li key={g.key} className="flex items-start gap-2 text-[0.8333rem] font-bold">
                  <i className="mt-2 h-1.5 w-1.5 shrink-0 rounded-sm bg-clay" />
                  <span>{g.label}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}

      {/* cost vs price */}
      <div className="mt-2.5 px-5">
        <Card className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">تكلفة الكيلو</div>
              <div className="text-[1.2222rem] font-extrabold leading-7"><Num>{one(closed.costPerKg)}</Num> <span className="text-[0.8333rem] font-semibold text-ink-3">جنيه</span></div>
            </div>
            <div className="text-end">
              <div className="text-[0.7778rem] font-semibold text-ink-3">اتبيع بـ</div>
              <div className="text-[1.2222rem] font-extrabold leading-7"><Num>{one(closed.avgPrice)}</Num> <span className="text-[0.8333rem] font-semibold text-ink-3">جنيه</span></div>
            </div>
          </div>
          {costShare !== null ? (
            <>
              <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-gold-soft">
                <i className="h-full rounded-s-full bg-green" style={{ width: `${costShare}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[0.7778rem] font-bold text-ink-3">
                <span>التكلفة <Num>{costShare}%</Num> من سعر البيع</span>
                <span className={`rounded-full px-2 py-0.5 text-[0.7778rem] font-bold ${
                  closed.avgPrice - closed.costPerKg < 0 ? 'bg-clay/10 text-clay' : 'bg-green-soft text-green'
                }`}>
                  {closed.avgPrice - closed.costPerKg < 0 ? 'خسارة' : 'ربح'} <Num>{one(Math.abs(closed.avgPrice - closed.costPerKg))}</Num> جنيه في الكيلو
                </span>
              </div>
            </>
          ) : null}
        </Card>
      </div>

      {/* four tiles */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 px-5">
        {[
          ['التكلفة كلها', closed.cost, 'جنيه'],
          ['المبيعات', closed.revenue, 'جنيه'],
          ['كيلو خرج للبيع', closed.kgSold, 'كجم'],
          // اللي اتنقل لحوض تاني: خرج من الدورة دي ولسه عايش، مش بيعة ومش نافق
          ...(Number(closed.transferredOutKg) > 0 ? [['اتنقل لحوض تاني', closed.transferredOutKg, 'كجم']] : []),
          // التكلفة بتمشي مع السمك: بتبان كسطر في التقرير عشان الأرقام تتفسر
          ...(Number(closed.transferCostOut) > 0 ? [['تكلفة خرجت مع السمك', closed.transferCostOut, 'جنيه']] : []),
          ...(Number(closed.transferCostIn) > 0 ? [['تكلفة جاية مع السمك', closed.transferCostIn, 'جنيه']] : []),
          ['علف لكل كيلو نمو', closed.fcr, 'كجم'],
        ].map(([l, v, u]) => {
          // صفر مبيعات معناها إن مفيش بيعة مسجّلة، مش إن البيعة ببلاش
          const noSales = (l === 'المبيعات' || l === 'كيلو خرج للبيع') && !(Number(closed.kgSold) > 0)
          return (
            <Card key={l} className="p-3.5">
              <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
              <div className="mt-0.5 text-[1.2222rem] font-extrabold">
                {noSales ? <span className="text-[0.9444rem]">مفيش بيعة مسجّلة</span> : <Money value={v} currency={u} />}
              </div>
            </Card>
          )
        })}
      </div>
      {/* قيمة النافق على الدورة المقفولة: خسارة لوحدها بره التكلفة، ومش معروفة لو مفيش كيلو إنتاج */}
      {Number(closed.deathKg) > 0 || Number(closed.diedCount) > 0 ? (
        <div className="mt-2 px-5">
          <p className="text-[0.7778rem] font-semibold leading-5 text-ink-3">
            قيمة النافق{' '}
            {closed.deathValue === null || closed.deathValue === undefined
              ? <b className="text-ink">مش معروف</b>
              : <b className="text-ink"><Num>{money(closed.deathValue)}</Num> جنيه</b>}
            {Number(closed.deathKg) > 0 ? <> · <Num>{one(closed.deathKg)}</Num> كجم</> : null}
            {' '}— خسارة، ومش محسوبة في التكلفة
            {closed.deathValue === null || closed.deathValue === undefined
              ? <> · القيمة مش معروفة لأن مفيش كيلو إنتاج يتقسم عليه</>
              : null}
          </p>
        </div>
      ) : null}

      <div className="mt-2 px-5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
        علف لكل كيلو نمو = العلف مقسوم على النمو: <Num>{money(closed.kgSold)}</Num> كجم اتباعوا + اللي في الحوض ناقص وزن الإصبعية وقت التسكين
        {closed.gainKg ? <> = <Num>{money(closed.gainKg)}</Num> كجم نمو</> : null}.
      </div>

      {/* where the money went */}
      <SectionHead title="التكلفة راحت فين" note={[countedText(costBreakdown.length, NOUN.item), 'النسبة من التكلفة'].filter(Boolean).join(' · ')} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {costBreakdown.map((c) => {
            const pct = Math.round((c.amount / closed.cost) * 100)
            return (
              <div key={c.key} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[0.8333rem] font-bold">{c.label}{c.note ? <span className="font-semibold text-ink-3"> · {c.note}</span> : null}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="text-[0.8333rem] font-extrabold"><Money value={c.amount} /></span>
                    <span className="w-8 text-end text-[0.7778rem] font-bold text-ink-3"><Num>{pct}%</Num></span>
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line-2">
                  <i className="block h-full rounded-full" style={{ width: `${pct}%`, background: c.color }} />
                </div>
              </div>
            )
          })}
        </Card>
        <CostSources extras={closed.extras} className="mt-2" />
      </div>

      {/* العمولات: مكان واحد بيجمعها كلها، ومين واخدها */}
      <SectionHead title="العمولات" note={commissions.length ? countedText(commissions.length, { one: 'عمولة', two: 'عمولتين', few: 'عمولات', many: 'عمولة' }) : ''} />
      <div className="px-5">
        <Card className="p-4">
          {(closed.commissionOther || 0) > 0 ? (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[0.8333rem] font-bold">عمولات واخدها غيرك</span>
                <span className="text-[1rem] font-extrabold"><Money value={closed.commissionOther || 0} /></span>
              </div>
              <p className="mt-0.5 text-[0.7778rem] font-semibold leading-4 text-ink-3">
                فوق سعر البيع، والمشتري بيدفعها. مش مصروف على الدورة ومش بتقلل الربح ولا بترفع تكلفة الكيلو.
              </p>
            </>
          ) : null}
          {(closed.commissionSelf || 0) > 0 ? (
            <>
              <div className={`flex items-baseline justify-between gap-3 ${(closed.commissionOther || 0) > 0 ? 'mt-2 border-t border-line-2 pt-2' : ''}`}>
                <span className="text-[0.8333rem] font-bold">عمولات ليك إنت</span>
                <span className="text-[1rem] font-extrabold text-ink"><Money value={closed.commissionSelf || 0} /></span>
              </div>
              <p className="mt-0.5 text-[0.7778rem] font-semibold leading-4 text-ink-3">
                دخل تاني في الدورة: بيدخل الربح وإيدك، ومش جزء من إيراد البيعة عشان ما يتعدش مرتين.
              </p>
            </>
          ) : null}
          {(closed.commissionOther || 0) <= 0 && (closed.commissionSelf || 0) <= 0 ? (
            <p className="text-[0.8333rem] font-bold text-ink-3">مفيش عمولات على الدورة دي، لا اللي واخدها غيرك ولا اللي ليك.</p>
          ) : null}
          {commissions.length ? (
            <div className="mt-3 border-t border-line-2 pt-1">
              {commissions.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-[0.7778rem] font-bold">{e.party || e.title}</p>
                    <p className="text-[0.7778rem] font-semibold text-ink-3">
                      {arDate(e.date)} · {e.commissionTo ? `خدها ${e.commissionTo}` : 'خدتها إنت'}
                    </p>
                  </div>
                  <span className="shrink-0 text-[0.7778rem] font-extrabold"><Money value={e.commission} /></span>
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      </div>

      {/* partner settlement preview */}
      <SectionHead title="حساب الشريك" note="بالنص" />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-soft text-sky"><Icon name="user" size={17} /></div>
            <div className="min-w-0">
              <p className="text-[1rem] font-extrabold">{partnerShare > 0 ? 'حساب الشريك' : 'الربح كله ليك'}</p>
              <p className="text-[0.7778rem] font-semibold text-ink-3">{partnerShare > 0 ? 'بعد خصم كل المصاريف' : 'مفيش شريك على المزرعة'}</p>
            </div>
            {partnerShare > 0 ? <Pill tone="sky"><Num>{100 - partnerShare}%</Num> / <Num>{partnerShare}%</Num></Pill> : null}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line-2 pt-3">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">نصيبك</div>
              <div className="text-[1.1111rem] font-extrabold text-green"><Money value={myCut} /></div>
            </div>
            {partnerShare > 0 ? (
              <div className="border-s border-line-2 ps-3">
                <div className="text-[0.7778rem] font-semibold text-ink-3">نصيب الشريك</div>
                <div className="text-[1.1111rem] font-extrabold"><Money value={hisCut} /></div>
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      <div className="mt-4 px-5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
        الأرقام محسوبة من <Num>{money(entryCount)}</Num> {countWord} مسجّلة على الدورة.
      </div>

      </div>

      {/* sticky actions */}
      <div className="no-print fixed inset-x-0 bottom-[62px] z-30 mx-auto flex w-full max-w-[430px] gap-2 border-t border-line bg-paper/96 px-5 py-3 backdrop-blur"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
        <button type="button" onClick={() => shareReport('pdf')} disabled={busyShare}
          className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white disabled:opacity-60">
          <Icon name="share" size={16} className="text-gold" /> {busyShare ? 'بيتجهّز…' : 'شارك التقرير PDF'}
        </button>
        <button type="button" onClick={() => shareReport('png')} disabled={busyShare}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-[0.8333rem] font-bold text-ink-2 disabled:opacity-60">
          <Icon name="download" size={16} /> صورة
        </button>
      </div>
    </div>
  )
}
