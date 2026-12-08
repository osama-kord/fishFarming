import { useState, useRef } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, LoadState, askConfirm, showToast, Lightbox, usePaged, MoreButton, CostSources } from '../components/ui'
import { Num, Money, money, arDate, Counted, NOUN, DateText } from '../lib/format'
import { useData } from '../lib/useData'
import { openEntryEdit } from '../lib/entries'
import { deleteEntry } from '../lib/api'

const KINDS = [
  { key: 'all', label: 'الكل' },
  { key: 'sale', label: 'بيع' },
  { key: 'feed', label: 'علف' },
  { key: 'expense', label: 'مصروف' },
  { key: 'loss', label: 'كارثة' },
]
const unitFor = (e) => (/سولار|ديزل|وقود|بنزين/.test(`${e.title} ${e.category || ''}`) ? 'لتر' : 'كجم')
const ICON = { sale: 'fish', feed: 'sack', expense: 'receipt', loss: 'alert', stock: 'download', sample: 'scale', delivery: 'download' }
const TONE = { sale: 'text-green bg-green-soft', feed: 'text-gold-ink bg-gold-soft', expense: 'text-ink-2 bg-paper-2', loss: 'text-clay bg-clay-soft', delivery: 'text-gold-ink bg-gold-soft' }
// المدة بالكلام، مش بسهم: السهم في العربي بيتقري بالعكس
const rangeWords = (c) => (c.end_date
  ? `من ${arDate(c.start_date)} لـ ${arDate(c.end_date)}`
  : `من ${arDate(c.start_date)} لحد النهارده`)

export default function Log() {
  const { d, error, reload } = useData()
  const [tab, setTab] = useState('running')
  const [pick, setPick] = useState('')
  const [pond, setPond] = useState('all')
  const [k, setK] = useState('all')
  const [q, setQ] = useState('')
  const [shot, setShot] = useState(null)
  const [openCycles, setOpenCycles] = useState(false)
  const timer = useRef(null)
  const longRef = useRef(false)
  const needle = q.trim()

  const ponds = d?.ponds || []
  // كل الدورات: الشغالة الأول، وبعدها المقفولة من الأحدث للأقدم
  const cycles = (d?.cycles || []).slice().sort((a, b) => {
    const ra = a.status === 'running' ? 1 : 0
    const rb = b.status === 'running' ? 1 : 0
    if (ra !== rb) return rb - ra
    return String(b.start_date || '').localeCompare(String(a.start_date || ''))
  })
  const runningCycle = cycles.find((c) => c.status === 'running') || null
  // مفيش دورة شغالة؟ السجل يفتح على آخر دورة (مقفولة) بحركاتها، مش على شاشة فاضية
  const shown = (pick ? cycles.find((c) => String(c.id) === pick) : null) || runningCycle || cycles[0] || null
  const pondName = pond === 'all' ? '' : ((ponds.find((p) => String(p.id) === pond) || {}).name || '')

  const inScope = (e) => {
    if (tab === 'running' && shown && Number(e.cycleId) !== Number(shown.id)) return false
    if (tab === 'running' && !shown) return false
    if (pond !== 'all' && e.pondName !== pondName) return false
    return true
  }

  const rows = (d?.entries || []).filter((e) => inScope(e) && (k === 'all' || e.kind === k)
    && (!needle || `${e.title} ${e.category || ''} ${e.author || ''} ${e.date} ${arDate(e.date)}`.includes(needle)))
  const pg = usePaged(rows.length, 40)

  const stopPress = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
  }
  const askRemove = async (e) => {
    const ok = await askConfirm(`هنشيل "${e.title}" من حساب الدورة خلاص. متأكد؟`,
      { title: 'امسح الحركة', danger: true, confirmLabel: 'امسح' })
    if (!ok) return
    try {
      await deleteEntry(e.id)
      showToast('اتشالت الحركة')
      reload()
    } catch (err) { showToast(err?.message || 'مش قادر أحذف دلوقتي', 'error') }
  }

  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const dateRange = shown ? rangeWords(shown) : ''

  return (
    <div className="fade-up">
      <div className="tab-fade mt-3 flex gap-1.5 px-5 pb-1">
        {[{ key: 'running', label: runningCycle ? 'الدورة الشغالة' : 'آخر دورة' }, { key: 'all', label: 'كل الحركات' }].map((x) => (
          <button key={x.key} type="button" onClick={() => setTab(x.key)}
            className={`min-h-10 flex-1 rounded-xl border text-[0.8889rem] font-extrabold ${
              tab === x.key ? 'border-deep bg-deep text-white' : 'border-line bg-surface text-ink-2'}`}>
            {x.label}
          </button>
        ))}
      </div>

      {tab === 'running' ? (
        <div className="mt-2 px-5">
          <Card className="px-4 py-3">
            {shown ? (
              <>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[1.1111rem] font-extrabold">{shown.name}</p>
                    <p className="mt-0.5 text-[0.8889rem] font-semibold text-ink-2">
                      {shown.pondName ? <span className="block">{shown.pondName}</span> : null}
                      <span className="block"><DateText>{dateRange}</DateText></span>
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[0.7778rem] font-bold ${
                    shown.status === 'running' ? 'bg-green-soft text-green' : 'bg-paper-2 text-ink-2'}`}>
                    {shown.status === 'running' ? 'شغالة' : 'مقفولة'}
                  </span>
                </div>
                <div className="mt-2.5">
                  <button type="button" onClick={() => setOpenCycles((v) => !v)} aria-expanded={openCycles}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-paper px-3 text-[0.8889rem] font-bold text-ink">
                    <span>غيّر الدورة</span>
                    <span aria-hidden="true" className="text-[0.7222rem] text-ink-3">{openCycles ? '▲' : '▼'}</span>
                  </button>
                  {openCycles ? (
                    <div className="mt-2 overflow-hidden rounded-xl border border-line">
                      {cycles.map((c) => (
                        <button key={c.id} type="button"
                          onClick={() => { setPick(String(c.id)); setOpenCycles(false) }}
                          className={`block w-full border-b border-line-2 px-3 py-2.5 text-right last:border-0 ${
                            Number(shown.id) === Number(c.id) ? 'bg-gold-soft' : 'bg-surface'}`}>
                          <span className="block text-[0.9444rem] font-extrabold text-ink">
                            {c.name}{c.status === 'running' ? ' · شغالة' : ''}
                          </span>
                          <span className="block text-[0.7778rem] font-semibold text-ink-3">
                            {c.pondName ? `${c.pondName} · ` : ''}
                            <DateText>{rangeWords(c)}</DateText>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <CostSources extras={shown.extras} className="mt-2" />
              </>
            ) : (
              <p className="text-[0.8889rem] font-semibold text-ink-2">
                مفيش دورات على المزرعة دي لسه. ابدأ دورة من شاشة الأحواض، وحركاتها هتبان هنا.
              </p>
            )}
          </Card>
        </div>
      ) : null}

      {ponds.length > 1 ? (
        <div className="mt-2 flex flex-wrap gap-1.5 px-5 pb-1">
          {[{ id: 'all', name: 'الكل' }, ...ponds].map((p) => (
            <button key={p.id} type="button" onClick={() => setPond(String(p.id))}
              className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[0.7778rem] font-bold ${
                pond === String(p.id) ? 'border-gold bg-gold-soft text-gold-ink' : 'border-line bg-surface text-ink-2'}`}>
              {p.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-1.5 px-5 pb-1">
        {KINDS.map((x) => (
          <button key={x.key} type="button" onClick={() => setK(x.key)}
            className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[0.7778rem] font-bold ${
              k === x.key ? 'border-deep bg-deep text-white' : 'border-line bg-surface text-ink-2'}`}>
            {x.label}
          </button>
        ))}
      </div>

      <div className="mt-2 px-5">
        <input value={q} onChange={(ev) => setQ(ev.target.value)} inputMode="search"
          placeholder="دوّر على حركة: اسمها أو يومها"
          aria-label="دوّر على حركة"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[1rem] font-semibold text-ink outline-none focus:border-gold" />
      </div>

      <SectionHead title={tab === 'running' && shown ? `حركات ${shown.name}` : 'كل الحركات'}
        note={<Counted n={rows.length} forms={NOUN.entry} />} />
      {rows.length === 0 ? (
        <EmptyState icon="log" title="مفيش حركات بالفلتر ده" line="جرّب نوع تاني، أو سجّل أول حركة على الدورة." action="سجّل حركة" />
      ) : (
        <div className="px-5">
          <p className="mb-1.5 text-[0.7778rem] font-semibold text-ink-3">اضغط مطوّل على الحركة عشان تمسحها.</p>
          <Card className="divide-y divide-line-2 px-4">
            {rows.slice(0, pg.cap).map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-3"
                onPointerDown={() => {
                  longRef.current = false
                  stopPress()
                  timer.current = setTimeout(() => { longRef.current = true; timer.current = null; askRemove(e) }, 550)
                }}
                onPointerUp={stopPress}
                onPointerLeave={stopPress}
                onPointerCancel={stopPress}
                onClick={() => { if (longRef.current) { longRef.current = false; return } openEntryEdit(e, reload) }}
                role="button" tabIndex={0}
                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') openEntryEdit(e, reload) }}>
                <div className={`grid h-9 w-9 flex-none place-items-center rounded-xl ${TONE[e.kind] || TONE.expense}`}>
                  <Icon name={ICON[e.kind] || 'receipt'} size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[1rem] font-extrabold">{e.title}</p>
                  <p className="text-[0.7778rem] font-semibold text-ink-3">
                    {e.pondName ? `${e.pondName} · ` : ''}
                    <DateText>{arDate(e.date)}</DateText>
                    {e.unit === 'شكارة' && e.qty && e.sackKg
                      ? <> · <Num>{money(e.qty)}</Num> شكارة × <Num>{money(e.sackKg)}</Num> = <Num>{money(e.kg)}</Num> كجم</>
                      : (e.kg ? <> · <Num>{money(e.kg)}</Num> {unitFor(e)}</> : null)}
                    {e.unit_price ? <> × <Num>{money(e.unit_price)}</Num></> : null}
                    {e.credit
                      ? (e.debtLeft === 0 ? ' · آجل اتخصل' : e.debtLeft ? ` · آجل فاضل ${money(e.debtLeft)}` : ' · آجل')
                      : ''}
                    {e.kind === 'feed' && e.feedCost ? ' · من المخزن' : ''}
                    {e.author ? <> · {e.author}</> : null}
                  </p>
                  {e.photos && e.photos.length ? (
                    <div className="mt-1.5 flex gap-1.5">
                      {e.photos.map((ph) => (
                        <button key={ph.id} type="button" aria-label="افتح الصورة"
                          onClick={(ev) => { ev.stopPropagation(); setShot(ph.url) }}
                          className="h-11 w-11 overflow-hidden rounded-lg border border-line">
                          <img src={ph.thumb || ph.url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" width="44" height="44" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className={`shrink-0 text-[1rem] font-extrabold ${e.kind === 'sale' ? 'text-green' : ''}`}>
                  {e.kind === 'feed' && !e.amount
                    ? (e.feedCost
                      ? <Money value={e.feedCost} currency="" />
                      : <span className="text-[0.7778rem] font-bold text-ink-3">مش معروف</span>)
                    : <Money value={e.amount} currency="" />}
                </div>
              </div>
            ))}
          </Card>
          <MoreButton more={pg.more} onClick={pg.grow} />
        </div>
      )}
      <Lightbox src={shot} onClose={() => setShot(null)} />
    </div>
  )
}
