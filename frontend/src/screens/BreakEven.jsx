import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, LoadState } from '../components/ui'
import { Num, Money, money, one, Counted, NOUN, countedText } from '../lib/format'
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
            <p className="text-[0.8333rem] font-extrabold">مفيش مبيعات في الدورة اللي قفلت</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              نقطة التعادل بتحتاج كيلو مبيع. سجّل أول بيع وبعدها الرقم بيظهر هنا.
            </p>
          </Card>
        </div>
      </div>
    )
  }
  const fixedPct = b.cost > 0 ? Math.round((b.fixed / b.cost) * 100) : 0

  return (
    <div>
      <SectionHead title="نقطة التعادل" note="على الدورة اللي قفلت" />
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
                  </div>
                  <div className="text-end">
                    <div className="money text-[1.1111rem] font-extrabold">
                      {c.costPerKg === null || c.costPerKg === undefined ? '—' : one(c.costPerKg)}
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
                    <div className={`text-[0.8333rem] font-extrabold ${c.profitPerKg === null || !hasSales ? '' : c.profitPerKg >= 0 ? 'text-green' : 'text-clay'}`}>
                      {hasSales && c.profitPerKg !== null && c.profitPerKg !== undefined ? <Num>{one(c.profitPerKg)}</Num> : '—'}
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

      <div className="mt-3 px-5 pb-2">
        <Card className="flex items-start gap-2.5 bg-green-soft/50 p-3.5">
          <Icon name="chart" size={17} className="mt-0.5 text-green" />
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">
            لو عايز تكسب <Num>20,000</Num> جنيه على الدورة دي، لازم تبيع الكيلو بـ <Num>{money(b.forTarget.price)}</Num> جنيه على الأقل.
          </p>
        </Card>
      </div>
    </div>
  )
}
