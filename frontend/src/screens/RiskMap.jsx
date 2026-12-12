import { useState } from 'react'
import { Card, SectionHead, Choice, LoadState } from '../components/ui'
import { Num, money, one, arDate, Counted, NOUN } from '../lib/format'
import { useData } from '../lib/useData'

// خريطة المخاطر: سعر الكيلو فوق، نسبة النافق على الجنب، وكل خانة صافي ربح الدورة
// على نفس مصروفها بالظبط. كل الأرقام جاية من حركات الدورة نفسها، مش أرقام ثابتة.
export default function RiskMap() {
  const { d, error, reload } = useData()
  const [pick, setPick] = useState(null)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const maps = (d.cycles || []).filter((c) => c.riskMap)
  const c = maps.find((x) => x.id === pick) || maps[maps.length - 1] || null

  if (!c) {
    const closed = (d.cycles || []).filter((x) => Number(x.kgSold) > 0)
    return (
      <div>
        <SectionHead title="خريطة المخاطر" note="على الدورة اللي قفلت" />
        <div className="px-5">
          <Card className="p-4">
            <p className="text-[0.8333rem] font-extrabold">الخريطة محتاجة دورة فيها مبيعات وتسكين</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              {closed.length
                ? 'الدورات اللي فيها مبيعات ناقصها تسكين أو نافق مسجّل، فمش معروف الكيلو بيتحرك إزاي.'
                : 'سجّل أول بيعة على الدورة، وبعدها الخريطة تظهر هنا.'}
            </p>
          </Card>
        </div>
      </div>
    )
  }

  const m = c.riskMap
  const money0 = (v) => money(v)
  return (
    <div>
      <SectionHead title="خريطة المخاطر" note={c.name} />
      <div className="px-5">
        <Card className="p-4">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
            فوق سعر الكيلو، وعلى الجنب نسبة النافق. كل خانة صافي الربح لو الدورة اتباعت بالسعر والنافق دول،
            بنفس مصروفها اللي اتصرف فعلاً.
          </p>
        </Card>
      </div>

      {c.complete === false ? (
        <div className="mt-2 px-5">
          <Card className="p-4">
            <p className="text-[0.8333rem] font-extrabold text-clay">الخريطة دي على تكلفة ناقصة</p>
            <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
              مصروف الدورة المسجّل ناقص، فالربح في كل خانة أعلى من الحقيقة. اللي ناقص:
            </p>
            <ul className="mt-2 space-y-1.5">
              {(c.missing || []).map((g) => (
                <li key={g.key} className="flex items-start gap-2 text-[0.8333rem] font-bold">
                  <i className="mt-2 h-1.5 w-1.5 shrink-0 rounded-sm bg-clay" />
                  <span>{g.label}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      ) : null}

      <div className="mt-2 px-5">
        <Card className="divide-y divide-line-2 px-4">
          {[
            { k: 'fry', label: 'الزريعة', v: c.fryCost },
            { k: 'feed', label: 'العلف', v: c.feedCost },
            { k: 'other', label: 'باقي المصروف', v: c.otherCost },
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
                      {Number(c.cost) > 0 ? (
                        <span className="ms-1.5 text-[0.7222rem] font-semibold text-ink-3">
                          <Num>{Math.round((Number(r.v) / Number(c.cost)) * 100)}</Num>%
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

      {maps.length > 1 ? (
        <div className="mt-2 flex gap-2 overflow-x-auto px-5 pb-1">
          {maps.map((x) => (
            <Choice key={x.id} selected={x.id === c.id} onClick={() => setPick(x.id)} size="sm" className="shrink-0">
              {x.name}
            </Choice>
          ))}
        </div>
      ) : null}

      <div className="mt-2 px-5">
        <Card className="p-3">
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                <th className="w-9 pb-1 text-[0.6667rem] font-semibold text-ink-3">نافق</th>
                {m.prices.map((p) => (
                  <th key={p} className="pb-1 text-center text-[0.6667rem] font-extrabold">
                    <Num>{p}</Num>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.rows.map((row) => (
                <tr key={row.mortality}>
                  <td className="py-0.5 text-[0.6667rem] font-semibold text-ink-3">
                    <Num>{one(row.mortality)}</Num>%
                  </td>
                  {row.cells.map((v, i) => {
                    const isReal = m.prices[i] === m.realPrice && row.mortality === m.realMortality
                    return (
                      <td key={i} className="p-0.5">
                        <div
                          className={`rounded-md px-0.5 py-1.5 text-center text-[0.625rem] font-extrabold leading-4 ${
                            isReal ? 'border-2 border-deep' : 'border border-line-2'
                          } ${v < 0 ? 'text-clay' : 'text-ink'}`}
                        >
                          {money0(v)}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[0.6667rem] font-semibold text-ink-3">الأرقام بالجنيه. اللي عليه إطار ده اللي حصل فعلاً.</p>
        </Card>
      </div>

      <SectionHead title="اللي حصل فعلاً" />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          <div className="flex items-center justify-between py-2.5">
            <span className="text-[0.7778rem] font-semibold text-ink-3">بعت</span>
            <span className="text-[0.8333rem] font-extrabold"><Num>{money(m.kgSold)}</Num> كجم</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-[0.7778rem] font-semibold text-ink-3">بسعر الكيلو</span>
            <span className="text-[0.8333rem] font-extrabold"><Num>{m.realPrice}</Num> جنيه</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-[0.7778rem] font-semibold text-ink-3">نسبة النافق</span>
            <span className="text-[0.8333rem] font-extrabold"><Num>{one(m.realMortality)}</Num>%</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="text-[0.7778rem] font-semibold text-ink-3">مصروف الدورة</span>
            <span className="text-[0.8333rem] font-extrabold"><Num>{money(m.cost)}</Num> جنيه</span>
          </div>
        </Card>
      </div>

      <div className="mt-3 px-5 pb-2">
        <p className="text-[0.7222rem] font-semibold leading-6 text-ink-3">
          الحساب: الكيلو في كل صف = الكيلو اللي اتباع × (١ − النافق) ÷ (١ − النافق الحقيقي)، والمصروف زي ما هو.
          يعني الخريطة بتوريك السعر والنافق اللي تحتهم الدورة تكسب أو تخسر، مش بتغيّر أي رقم مسجّل.
        </p>
      </div>
    </div>
  )
}
