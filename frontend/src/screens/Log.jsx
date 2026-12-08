import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, LoadState, askConfirm, showToast, Lightbox, usePaged, MoreButton } from '../components/ui'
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

export default function Log() {
  const { d, error, reload } = useData()
  const [k, setK] = useState('all')
  const [q, setQ] = useState('')
  const [shot, setShot] = useState(null)
  const needle = q.trim()
  const rows = (d?.entries || []).filter((e) => (k === 'all' || e.kind === k)
    && (!needle || `${e.title} ${e.category || ''} ${e.author || ''} ${e.date} ${arDate(e.date)}`.includes(needle)))
  const pg = usePaged(rows.length, 40)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  return (
    <div className="fade-up">
      <div className="tab-fade mt-3 flex gap-1.5 overflow-x-auto px-5 pb-1 no-scrollbar">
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

      <SectionHead title="حركات الدورة" note={<Counted n={rows.length} forms={NOUN.entry} />} />
      {rows.length === 0 ? (
        <EmptyState icon="log" title="مفيش حركات بالفلتر ده" line="جرّب نوع تاني، أو سجّل أول حركة على الدورة." action="سجّل حركة" />
      ) : (
        <div className="px-5">
          <Card className="divide-y divide-line-2 px-4">
            {rows.slice(0, pg.cap).map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-3"
                onClick={() => openEntryEdit(e, reload)}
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
                <div className={`text-[1rem] font-extrabold ${e.kind === 'sale' ? 'text-green' : ''}`}>
                  <Money value={e.amount} currency="" />
                </div>
                <button type="button" aria-label={`امسح ${e.title}`}
                  onClick={async (ev) => {
                    ev.stopPropagation()
                    const ok = await askConfirm(`هنشيل "${e.title}" من حساب الدورة خلاص. متأكد؟`,
                      { title: 'امسح الحركة', danger: true, confirmLabel: 'امسح' })
                    if (!ok) return
                    try {
                      await deleteEntry(e.id)
                      showToast('اتشالت الحركة')
                      reload()
                    } catch (err) { showToast(err?.message || 'مش قادر أحذف دلوقتي', 'error') }
                  }}
                  className="grid h-11 w-11 flex-none place-items-center rounded-xl text-ink-3 active:bg-paper-2">
                  <Icon name="x" size={15} />
                </button>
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
