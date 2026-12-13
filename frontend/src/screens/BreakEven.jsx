import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, LoadState } from '../components/ui'
import { Num, Money, money, one, Counted, NOUN, countedText, arDate, DateText } from '../lib/format'
import { bootstrap } from '../lib/api'
import { useData } from '../lib/useData'

export default function BreakEven() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const b = d.breakEven
  if (!b || b.costPerKg === null) {
    return (
      <div>
        <SectionHead title="نقطة التعادل" note="على الدورة اللي قفلت" />
        <div className="px-5">
          <Card className="p-4">
            <p className="text-[0.8333rem] font-extrabold">
              {b && b.costPerKgWhy === 'no_cost' ? 'الدورة دي لسه مفيش عليها مصروف' : 'مفيش مبيعات في الدورة اللي قفلت'}
            </p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              {b && b.costPerKgWhy === 'no_cost'
                ? 'تكلفة الكيلو بتحتاج مصروف مسجّل. سجّل مصروف الدورة الأول، وبعدها الرقم بيظهر هنا.'
                : 'نقطة التعادل بتحتاج كيلو مبيع. سجّل أول بيع وبعدها الرقم بيظهر هنا.'}
            </p>
          </Card>
        </div>
      </div>
    )
  }
  const fixedPct = b.cost > 0 ? Math.round((b.fixed / b.cost) * 100) : 0
  // التكلفة الناقصة بتقفل التعادل والهامش: الرقم على تكلفة ناقصة بيكدب
  const guard = b.complete === false
  const gaps = b.missing || []

  return (
    <div>
      <SectionHead title="نقطة التعادل" note="على الدورة اللي قفلت" />
      {d.breakEvenRunning ? (
        <>
          <SectionHead title="على الدورة الشغالة" note="قبل ما تبيع" />
          <div className="px-5">
            <Card className="p-4">
              <div className="text-[0.7778rem] font-semibold text-ink-3">اللي اتصرف لحد دلوقتي على كيلو الحوض</div>
              <div className="mt-1 flex items-baseline gap-2">
                <b className="money text-[1.4444rem] font-black">{one(d.breakEvenRunning.costPerKg)}</b>
                <span className="text-[0.8333rem] font-semibold text-ink-3">جنيه للكيلو</span>
              </div>
              <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
                <Num>{money(d.breakEvenRunning.cost)}</Num> جنيه اتصرفوا، والكيلو اللي في الحوض <Num>{money(d.breakEvenRunning.inPondKg)}</Num> كجم.
                {' '}لو بعت الكيلو بأقل من كده، الدورة مش هتغطي اللي اتصرف عليها.
              </p>
              {d.breakEvenRunning.complete === false ? (
                <p className="mt-1 text-[0.7222rem] font-semibold leading-6 text-clay">
                  والتكلفة دي ناقصة: {((d.breakEvenRunning.missing || []).map((g) => g.label).join('، ') || 'بيانات ناقصة')} — الرقم هيقل لما تكمل.
                </p>
              ) : null}
            </Card>
          </div>
        </>
      ) : null}

      {guard ? (
        <div className="px-5">
          <Card className="p-4">
            <p className="text-[0.8333rem] font-extrabold">التعادل لسه مش رقم حقيقي</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              تكلفة الدورة دي ناقصة، والتعادل عليها بيطلع أقل من الحقيقة. اللي ناقص:
            </p>
            <ul className="mt-2 space-y-1.5">
              {gaps.map((g) => (
                <li key={g.key} className="flex items-start gap-2 text-[0.8333rem] font-bold">
                  <i className="mt-2 h-1.5 w-1.5 shrink-0 rounded-sm bg-clay" />
                  <span>{g.label}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              كمّل اللي ناقص في السجل، وبعدها التعادل وهامش الأمان يظهروا هنا.
            </p>
          </Card>
        </div>
      ) : (
      <div className="px-5">
        <Card className="p-4">
          <div className="text-[0.7778rem] font-semibold text-ink-3">أقل سعر تبيع بيه وتطلع بلا خسارة</div>
          <div className="mt-1 flex items-baseline gap-2">
            <b className="money text-[1.8889rem] font-black">{one(b.costPerKg)}</b>
            <span className="text-[0.8333rem] font-semibold text-ink-3">جنيه للكيلو</span>
          </div>
          <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
            أي كيلو بتبيعه تحت الرقم ده بيخصم من ربحك، وفوقه بيضيف.
          </p>
          <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
            والكيلو اللي يغطي المصروف = التكلفة كلها <Num>{money(b.cost)}</Num> ÷ سعر الكيلو، مش نسبة من كل كيلو.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line-2 pt-3">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">الكيلو اللي يغطي اللي صرفته</div>
              <div className="text-[1.1111rem] font-extrabold"><Money value={b.breakEvenKg} currency="كجم" /></div>
              {b.remainingKg ? <div className="text-[0.7778rem] font-semibold text-ink-3">فاضل <Num>{money(b.remainingKg)}</Num> كجم</div> : null}
            </div>
            <div className="border-s border-line-2 ps-3">
              <div className="text-[0.7778rem] font-semibold text-ink-3">بسعر النهاردة</div>
              <div className="text-[1.1111rem] font-extrabold"><Num>{one(b.price)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">جنيه</span></div>
            </div>
          </div>
        </Card>
      </div>
      )}

      {!guard && b.lastSalePrice !== null && b.lastSalePrice !== undefined ? (
        <>
          <SectionHead title="هامش الأمان" note={b.lastSaleDate ? arDate(b.lastSaleDate) : undefined} />
          <div className="px-5">
            <Card className="p-4">
              <div className="flex items-baseline gap-2">
                <b className={`money text-[1.5556rem] font-black ${b.safetyPerKg < 0 ? 'text-clay' : ''}`}>{one(b.safetyPerKg)}</b>
                <span className="text-[0.8333rem] font-semibold text-ink-3">جنيه في الكيلو فوق التعادل</span>
              </div>
              <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
                آخر بيعة سجّلتها كانت بـ <Num>{one(b.lastSalePrice)}</Num> جنيه للكيلو
                {b.lastSaleDate ? <> بتاريخ <DateText>{arDate(b.lastSaleDate)}</DateText></> : null}
                ، والتعادل <Num>{one(b.costPerKg)}</Num> جنيه للكيلو.
                {' '}كل كيلو سايبه لك <Num>{one(b.safetyPerKg)}</Num> جنيه
                {b.safetyPct !== null && b.safetyPct !== undefined ? <> (حوالي <Num>{b.safetyPct}</Num>%)</> : null}
                {b.safetyPerKg < 0 ? ' — يعني آخر بيعة كانت تحت التعادل.' : '.'}
              </p>
            </Card>
          </div>
        </>
      ) : null}

      <SectionHead title="التكلفة اللي اتسجلت" note={`من ${money(b.cost)}`} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {[
            { k: 'fry', label: 'الزريعة', v: b.fryCost },
            { k: 'feed', label: 'العلف', v: b.feedCost },
            { k: 'other', label: 'باقي المصروف', v: b.otherCost },
          ].map((r) => {
            const empty = r.v === null || r.v === undefined || Number(r.v) === 0
            return (
              <div key={r.k} className="flex items-center justify-between py-2.5">
                <span className="text-[0.8333rem] font-bold">{r.label}</span>
                <span className="text-end">
                  {empty ? (
                    <span className="text-[0.8333rem] font-extrabold text-clay">
                      {r.k === 'other' ? 'مفيش' : 'مش مسجّلة'}
                    </span>
                  ) : (
                    <>
                      <span className="text-[0.8333rem] font-extrabold"><Num>{money(r.v)}</Num> جنيه</span>
                      {b.cost > 0 ? (
                        <span className="ms-1.5 text-[0.7222rem] font-semibold text-ink-3">
                          <Num>{Math.round((Number(r.v) / b.cost) * 100)}</Num>%
                        </span>
                      ) : null}
                    </>
                  )}
                </span>
              </div>
            )
          })}
        </Card>
      </div>

      <SectionHead title="لو سعر الطن اتحرك" note={b.feedPerTon ? `الطن ${money(b.feedPerTon)}` : undefined} />
      <div className="px-5">
        <Card className="px-4">
          {!b.feedPerTon || !b.feedTotalKg ? (
            <p className="py-3 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              محتاج علف مسجّل بفلوس عشان أعرف سعر الطن اللي دفعته.
            </p>
          ) : (
            <>
              <p className="py-2.5 text-[0.7778rem] font-semibold leading-6 text-ink-3">
                الدورة أكلت <Num>{money(b.feedTotalKg)}</Num> كجم علف، والطن اللي دفعته <Num>{money(b.feedPerTon)}</Num> جنيه.
              </p>
              <div className="divide-y divide-line-2 border-t border-line-2">
                {(b.feedScenarios || []).map((sc) => (
                  <div key={sc.pct} className="flex items-start justify-between gap-2 py-2.5">
                    <span className="text-[0.8333rem] font-bold">
                      لو الطن بقى <Num>{money(sc.perTon)}</Num>
                      <span className="ms-1 text-[0.7222rem] font-semibold text-ink-3">
                        ({sc.pct > 0 ? '+' : ''}<Num>{sc.pct}</Num>%)
                      </span>
                    </span>
                    <span className="text-end">
                      <span className="block text-[0.8333rem] font-extrabold">
                        {guard
                          ? <>التعادل {sc.deltaPerKg < 0 ? 'يقل' : 'يزيد'} <Num>{one(Math.abs(sc.deltaPerKg))}</Num> جنيه</>
                          : <>التعادل يبقى <Num>{one(sc.breakEvenPerKg)}</Num> جنيه</>}
                      </span>
                      <span className="block text-[0.7222rem] font-semibold text-ink-3">
                        {sc.deltaCost >= 0 ? 'التكلفة تزيد ' : 'التكلفة تقل '}
                        <Num>{money(Math.abs(sc.deltaCost))}</Num> جنيه
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              {guard ? (
                <p className="py-2.5 text-[0.7222rem] font-semibold leading-6 text-clay">
                  الأرقام دي بتوريك الفرق اللي سعر الطن بيعمله في التعادل. التعادل نفسه ما ينفعش يتحسب قبل ما تكلفة الدورة تكمل.
                </p>
              ) : null}
            </>
          )}
        </Card>
      </div>

      <SectionHead title="التكلفة ثابتة ومتغيرة" note={`من ${money(b.cost)}`} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-line-2">
            <i className="h-full bg-deep" style={{ width: `${fixedPct}%` }} />
            <i className="h-full bg-green" style={{ width: `${100 - fixedPct}%` }} />
          </div>
          <div className="mt-2.5 flex justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-[0.7778rem] font-semibold text-ink-3">
                <i className="h-1.5 w-1.5 rounded-sm bg-deep" /> ثابتة (إيجار، رخص، أقساط)
              </div>
              <div className="text-[1rem] font-extrabold"><Money value={b.fixed} /></div>
            </div>
            <div className="text-end">
              <div className="flex items-center justify-end gap-1.5 text-[0.7778rem] font-semibold text-ink-3">
                <i className="h-1.5 w-1.5 rounded-sm bg-green" /> متغيرة (علف، سولار، عمالة)
              </div>
              <div className="text-[1rem] font-extrabold"><Money value={b.variable} /></div>
            </div>
          </div>
        </Card>
      </div>

      <SectionHead title="تكلفة الكيلو في الدورات" note={countedText((d.cycles || []).length, NOUN.cycle)} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {(d.cycles || []).map((c) => {
            const pondBasis = c.costPerKgBasis === 'pond'
            const hasSales = Number(c.kgSold) > 0
            return (
              <div key={c.id} className="py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[0.8333rem] font-extrabold">{c.name}</p>
                    <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                      {c.pondName || 'حوض'} · <Counted n={c.entryCount} forms={NOUN.entry} /> · {c.status === 'closed' ? 'مقفولة' : 'شغالة'}
                    </p>
                    {c.complete === false ? (
                      <p className="mt-0.5 text-[0.7222rem] font-semibold text-clay">تكلفة ناقصة، الرقم مش حقيقي</p>
                    ) : null}
                    {c.complete !== false && c.lastSalePrice !== null && c.lastSalePrice !== undefined ? (
                      <p className="mt-0.5 text-[0.7222rem] font-semibold text-ink-3">
                        آخر بيعة <Num>{one(c.lastSalePrice)}</Num> جنيه{c.lastSaleDate ? <> · <DateText>{arDate(c.lastSaleDate)}</DateText></> : null}
                        {c.safetyPerKg !== null && c.safetyPerKg !== undefined ? <> · هامش <Num>{one(c.safetyPerKg)}</Num></> : null}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-end">
                    <div className="money text-[1.1111rem] font-extrabold">
                      {c.complete === false || c.costPerKg === null || c.costPerKg === undefined ? '—' : one(c.costPerKg)}
                    </div>
                    <div className="text-[0.7778rem] font-semibold text-ink-3">{pondBasis ? 'تكلفة كيلو الحوض' : 'تكلفة الكيلو'}</div>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line-2 pt-2">
                  <div>
                    <div className="text-[0.7778rem] font-semibold text-ink-3">اتبيع بـ</div>
                    <div className="text-[0.8333rem] font-extrabold">
                      {hasSales && c.avgPrice !== null && c.avgPrice !== undefined ? <><Num>{one(c.avgPrice)}</Num> جنيه</> : '—'}
                    </div>
                  </div>
                  <div className="border-s border-line-2 ps-2">
                    <div className="text-[0.7778rem] font-semibold text-ink-3">ربح الكيلو</div>
                    <div className={`text-[0.8333rem] font-extrabold ${c.profitPerKg === null || !hasSales ? '' : c.profitPerKg < 0 ? 'text-clay' : 'text-ink'}`}>
                      {c.complete !== false && hasSales && c.profitPerKg !== null && c.profitPerKg !== undefined ? <Num>{one(c.profitPerKg)}</Num> : '—'}
                    </div>
                  </div>
                  <div className="border-s border-line-2 ps-2">
                    <div className="text-[0.7778rem] font-semibold text-ink-3">خرج منها</div>
                    <div className="text-[0.8333rem] font-extrabold">
                      {hasSales ? <><Num>{money(c.kgSold)}</Num> كجم</> : 'لسه مبيعات'}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </Card>
      </div>

      {!guard ? (<>
      <SectionHead title="لو السعر اتحرك" note={`نفس ${money(b.kgSold)} كجم`} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {b.scenarios.map((s) => {
            const up = s.profit >= 0
            return (
              <div key={s.price} className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[0.8333rem] font-bold">لو بعت بـ <Num>{s.price}</Num></span>
                  {b.price !== null && s.price === Math.round(b.price) ? <Pill tone="sky">النهاردة</Pill> : null}
                </div>
                <span className={`text-[1rem] font-extrabold ${up ? 'text-green' : 'text-clay'}`}>
                  <Money value={Math.abs(s.profit)} currency="" /> {up ? 'ربح' : 'خسارة'}
                </span>
              </div>
            )
          })}
        </Card>
      </div>

      {b.forTarget ? (
        <div className="mt-3 px-5 pb-2">
          <Card className="flex items-start gap-2.5 bg-green-soft/50 p-3.5">
            <Icon name="chart" size={17} className="mt-0.5 text-green" />
            <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">
              لو عايز تكسب <Num>{money(b.forTarget.target)}</Num> جنيه على الدورة دي، لازم تبيع الكيلو بـ <Num>{money(b.forTarget.price)}</Num> جنيه على الأقل.
            </p>
          </Card>
        </div>
      ) : null}
      </>) : null}
    </div>
  )
}
