import { Card, SectionHead, Pill, EmptyState, LoadState } from '../components/ui'
import Icon from '../components/Icon'
import { Num, Money, money, one, Counted, NOUN, arDate, DateText } from '../lib/format'
import { useData } from '../lib/useData'

// سعره هو، من سطور الطلعة اللي سجلها. مفيش سعر سوق هنا: السوق المنشور لسه ما لقالوش مصدر يتعتمد عليه.
function changeLine(p) {
  if (p.avg30 === null) return null
  if (p.avgPrev === null) return { tone: 'ink', text: 'مفيش شهر قبله يتقارن بيه لسه' }
  if (p.change === null) return null
  if (p.change > 0) return { tone: 'green', text: `أغلى من الشهر اللي فات بـ ${one(Math.abs(p.change))} جنيه للكيلو${p.changePct !== null ? ` (${one(Math.abs(p.changePct))}%)` : ''}` }
  if (p.change < 0) return { tone: 'clay', text: `أرخص من الشهر اللي فات بـ ${one(Math.abs(p.change))} جنيه للكيلو${p.changePct !== null ? ` (${one(Math.abs(p.changePct))}%)` : ''}` }
  return { tone: 'ink', text: 'زي الشهر اللي فات بالظبط' }
}

export default function Prices() {
  const { d, error, reload } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const prices = d.gradePrices || []
  const brokers = d.brokers || []
  const buyers = d.buyers || []
  const pricedCount = prices.filter((p) => p.lastPerKg !== null).length

  return (
    <div className="fade-up">
      <SectionHead title="سعر الدرجات"
        note={pricedCount ? <><Counted n={pricedCount} forms={NOUN.grade} /> عليها سعر</> : 'مفيش أسعار مسجلة'} />
      <div className="grid grid-cols-1 gap-2 px-5">
        {prices.length === 0 ? (
          <EmptyState title="مفيش درجات" line="الدرجات بتتظبط من أوراق البيع، وبعدها كل سطر في العربية بيسجل درجته وسعره." />
        ) : prices.map((p) => {
          const ch = changeLine(p)
          return (
            <Card key={p.grade} className="p-3">
              <div className="flex items-center gap-2">
                <b className="text-[1rem] font-extrabold">{p.grade}</b>
                {p.band ? <Pill>{p.band}</Pill> : null}
                {p.lastPerKg === null ? null : (
                  <div className="ms-auto text-end">
                    <div className="text-[0.7778rem] font-semibold text-ink-3">آخر سعر للكيلو</div>
                    <div className="text-[1.2222rem] font-extrabold leading-6"><Num>{one(p.lastPerKg)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">جنيه</span></div>
                  </div>
                )}
              </div>

              {p.lastPerKg === null ? (
                <p className="mt-1.5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
                  لسه مفيش سعر مسجل للدرجة دي. السعر بيتكتب في سطر العربية جوه الطلعة.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
                    آخر مرة <DateText>{arDate(p.lastDate)}</DateText>
                    {p.lastBuyer ? <> · {p.lastBuyer}</> : null}
                    {p.lastBasis === 'box' && p.lastPrice !== null ? <> · بالسعر اللي اتقال: <Num>{one(p.lastPrice)}</Num> جنيه للبوكسة</> : null}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line-2 pt-2">
                    <div>
                      <div className="text-[0.7778rem] font-semibold text-ink-3">متوسط آخر 30 يوم</div>
                      <div className="mt-0.5 text-[1rem] font-extrabold">
                        {p.avg30 === null ? '—' : <><Num>{one(p.avg30)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">جنيه/كيلو</span></>}
                      </div>
                    </div>
                    <div className="border-s border-line-2 ps-2">
                      <div className="text-[0.7778rem] font-semibold text-ink-3">الشهر اللي فات</div>
                      <div className="mt-0.5 text-[1rem] font-extrabold">
                        {p.avgPrev === null ? '—' : <><Num>{one(p.avgPrev)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">جنيه/كيلو</span></>}
                      </div>
                    </div>
                  </div>
                  {ch ? (
                    <p className={`mt-1.5 text-[0.7778rem] font-extrabold ${ch.tone === 'green' ? 'text-green' : ch.tone === 'clay' ? 'text-clay' : 'text-ink-3'}`}>{ch.text}</p>
                  ) : null}
                  {p.events.length > 1 ? (
                    <div className="mt-2 grid gap-1 border-t border-line-2 pt-2">
                      {[...p.events].reverse().slice(0, 4).map((e, i) => (
                        <div key={`${e.date}-${i}`} className="flex items-center justify-between gap-2 text-[0.7778rem] font-semibold">
                          <span className="min-w-0 truncate text-ink-3"><DateText>{arDate(e.date)}</DateText> · {e.buyer}</span>
                          <span className="shrink-0 font-extrabold"><Num>{one(e.perKg)}</Num> جنيه/كيلو · <Num>{money(e.kg)}</Num> كجم</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </Card>
          )
        })}
      </div>

      <SectionHead title="الحلقة" note={brokers.length ? <Counted n={brokers.length} forms={NOUN.broker} /> : 'مفيش سماسرة مسجلين'} />
      <div className="grid grid-cols-1 gap-2 px-5">
        {brokers.length === 0 ? (
          <EmptyState title="مفيش عمولة مسجلة"
            line="في عربية الطلعة، اكتب اسم السمسار وعمولته (نسبة أو مبلغ)، والصافي بعد العمولة بيظهر لوحده." />
        ) : brokers.map((b) => (
          <Card key={b.name} className="p-3">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-paper-2 text-deep-ink"><Icon name="handshake" size={16} /></span>
              <div className="min-w-0">
                <b className="block truncate text-[1rem] font-extrabold">{b.name}</b>
                <span className="block text-[0.7778rem] font-semibold text-ink-3"><Counted n={b.trucks} forms={NOUN.truck} /></span>
              </div>
              <div className="ms-auto text-end">
                <div className="text-[0.7778rem] font-semibold text-ink-3">عمولته</div>
                <div className="text-[1rem] font-extrabold text-clay"><Money value={b.commission} /></div>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-line-2 pt-2">
              <div>
                <div className="text-[0.7778rem] font-semibold text-ink-3">إجمالي اللي اتباع</div>
                <div className="mt-0.5 text-[0.8333rem] font-extrabold"><Money value={b.amount} /></div>
              </div>
              <div className="border-s border-line-2 ps-2">
                <div className="text-[0.7778rem] font-semibold text-ink-3">الصافي بعد العمولة</div>
                <div className="mt-0.5 text-[0.8333rem] font-extrabold"><Money value={b.net} /></div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <SectionHead title="المشترين" note={buyers.length ? <Counted n={buyers.length} forms={NOUN.buyer} /> : 'مفيش مشترين'} />
      <div className="grid grid-cols-1 gap-2 px-5 pb-4">
        {buyers.length === 0 ? (
          <EmptyState title="مفيش مشترين مسجلين" line="أول عربية تتحمل في طلعة، صاحبها بيبقى مشتري هنا، وكل زيارة بتتسجل عليه." />
        ) : buyers.map((b) => (
          <Card key={`${b.name}-${b.phone}`} className="p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0">
                <b className="block truncate text-[1rem] font-extrabold">{b.name}</b>
                <span className="block text-[0.7778rem] font-semibold text-ink-3">
                  <Counted n={b.visits} forms={NOUN.truck} /> · آخر مرة <DateText>{arDate(b.lastDate)}</DateText>
                </span>
              </div>
              <div className="ms-auto flex flex-none items-center gap-1.5">
                {b.owed > 0 ? <Pill tone="clay">عليه <Num>{money(b.owed)}</Num></Pill> : <Pill tone="green">مسدد</Pill>}
                {b.phone ? (
                  <a href={`tel:${b.phone}`} className="rounded-lg border border-line px-2 py-1 text-[0.7778rem] font-bold text-ink-2">اتصل</a>
                ) : null}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line-2 pt-2">
              {[['خد بـ', money(b.amount)], ['دفع', money(b.paid)], ['فضل عليه', money(b.owed)]].map(([l, v], i) => (
                <div key={l} className={i ? 'border-s border-line-2 ps-2' : ''}>
                  <div className="text-[0.7778rem] font-semibold text-ink-3">{l}</div>
                  <div className={`mt-0.5 text-[0.8333rem] font-extrabold ${i === 2 && b.owed > 0 ? 'text-clay' : ''}`}><Num>{v}</Num> جنيه</div>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
              <Num>{money(b.kg)}</Num> كجم في <Counted n={b.visits} forms={NOUN.truck} /> من <DateText>{arDate(b.firstDate)}</DateText>
            </p>
          </Card>
        ))}
      </div>
    </div>
  )
}
