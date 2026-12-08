import { useState } from 'react'
import { Card, SectionHead, LoadState } from '../components/ui'
import { Num, Money, money, Counted, NOUN, today } from '../lib/format'
import { useData } from '../lib/useData'

// ملخص المزرعة: صفحة واحدة تجيب على سؤال «المزرعة دي اخدت كام نقلة علف،
// وطلع منها كام عربية، وإيه السمك اللي طلع، والفلوس بقت فين».
// كل رقم هنا مقروء من نفس اللي السجل والتقفيل بيقروا منه (bootstrap واحد)،
// فما ينفعش الملخص يقول رقم والتقفيل يقول رقم تاني.
const sum = (arr, f) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0)
const r1 = (v) => Math.round(v * 10) / 10

function Row({ label, value, sub }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-[0.8889rem] font-bold text-ink">{label}</div>
        {sub ? <div className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{sub}</div> : null}
      </div>
      <div className="shrink-0 whitespace-nowrap text-end text-[1rem] font-extrabold text-ink">{value}</div>
    </div>
  )
}

export default function Summary() {
  const { d, error, reload } = useData()
  const [scope, setScope] = useState('all')
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const cycles = (d.cycles || []).slice().sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')))
  const cyc = scope === 'all' ? null : cycles.find((c) => String(c.id) === scope) || null
  const from = cyc ? String(cyc.start_date || '') : ''
  const to = cyc ? String(cyc.end_date || today()) : ''
  // الدورة بتحصر اللي حصل في مدتها؛ المزرعة كلها ما بتحصرش حاجة
  const inWin = (date) => {
    if (!cyc) return true
    const s = String(date || '')
    if (!s) return false
    return (!from || s >= from) && (!to || s <= to)
  }

  // ── العلف
  const feed = d.feed || {}
  const moves = feed.moves || []
  const ins = moves.filter((m) => m.kind === 'in' && inWin(m.date))
  const outs = moves.filter((m) => m.kind === 'out' && inWin(m.date))
  const kgIn = sum(ins, (m) => m.kg)
  const egpIn = sum(ins, (m) => m.price)
  const kgOut = sum(outs, (m) => m.kg)
  const eaten = (d.entries || []).filter((e) => e.kind === 'feed' && (!cyc || Number(e.cycleId) === Number(cyc.id)))
  const eatenKg = sum(eaten, (e) => e.kg)
  // نفس رقم «علف من المخزن» اللي في بنود التكلفة، مش حساب تاني
  const eatenEgp = cyc
    ? Number(cyc.totals && cyc.totals.feedStoreCost) || 0
    : cycles.reduce((s, c) => s + (Number(c.totals && c.totals.feedStoreCost) || 0), 0)
  const store = feed.totals || null
  const storeKinds = feed.kinds || []
  // تكلفة اللي اتاكل من كل نوع: من نفس أرقام الدورة اللي بنود التكلفة بتقراها
  const eatenByKindEgp = cyc
    ? ((cyc.totals && cyc.totals.feedStoreByKind) || null)
    : cycles.reduce((acc, c) => {
      const b = c.totals && c.totals.feedStoreByKind
      if (b) {
        acc.feed += Number(b.feed && b.feed.cost) || 0
        acc.sabla += Number(b.sabla && b.sabla.cost) || 0
      }
      return acc
    }, { feed: 0, sabla: 0 })

  // ── الطلعات
  const hs = (d.harvests || []).filter((h) => inWin(h.date) && (!cyc || Number(h.pondId) === Number(cyc.pond_id)))
  const harvestKg = sum(hs, (h) => h.kg)
  const harvestEgp = sum(hs, (h) => h.amount)
  const trucks = hs.reduce((s, h) => s + (h.trucks || []).filter((t) => !t.empty).length, 0)

  // ── الأنواع: من سطور العربيات نفسها، مش من حساب تاني
  const byKind = new Map()
  hs.forEach((h) => (h.trucks || []).forEach((t) => {
    if (t.empty) return
    ;(t.lines || []).forEach((l) => {
      const name = `${l.species || 'سمك'}${l.grade ? ` · ${l.grade}` : ''}`
      const cur = byKind.get(name) || { kg: 0, boxes: 0, egp: 0 }
      cur.kg += Number(l.kg) || 0
      cur.boxes += Number(l.boxes) || 0
      cur.egp += Number(l.amount) || 0
      byKind.set(name, cur)
    })
  }))
  const kinds = [...byKind.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.kg - a.kg)
  const detailedKg = sum(kinds, (k) => k.kg)
  const restKg = r1(Math.max(0, harvestKg - detailedKg))

  // ── البيع: رقم تاني خالص غير اللي خرج في العربية. واحد من الطلعات وواحد من البيع،
  // وكل واحد بيتقال بفعله عشان ما يتلخبطوش.
  const sales = (d.entries || []).filter((e) => e.kind === 'sale' && (!cyc || Number(e.cycleId) === Number(cyc.id)))
  const soldKg = sum(sales, (e) => e.kg)
  const soldEgp = sum(sales, (e) => e.amount)

  // ── الفلوس: على المزرعة كلها دايماً، لأن الحسابات على الناس مش على الدورة
  const owedToMe = sum(d.receivables || [], (r) => r.amount)
  const iOwe = sum(d.payables || [], (r) => r.amount)
  const cash = sum(d.cashHands || [], (h) => h.inHand)

  const pills = [{ id: 'all', label: 'كل المزرعة' }, ...cycles.map((c) => ({ id: String(c.id), label: c.name }))]

  return (
    <div className="fade-up">
      <SectionHead
        title="ملخص المزرعة"
        note={cyc ? `${cyc.name}${cyc.pondName ? ` · ${cyc.pondName}` : ''}` : 'من أول ما بدأت لحد النهاردة'}
      />
      <div className="flex flex-wrap gap-1.5 px-5">
        {pills.map((p) => (
          <button key={p.id} type="button" onClick={() => setScope(p.id)}
            className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[0.7778rem] font-bold ${
              scope === p.id ? 'border-deep bg-deep text-white' : 'border-line bg-surface text-ink-2'}`}>
            {p.label}
          </button>
        ))}
      </div>

      {/* العلف: نوعين، وكل نوع له نقلاته وسحباته ورصيده. السبلة هي الأساس والعلف المصنّع دعم. */}
      <SectionHead title="العلف" note={cyc ? 'اللي دخل المخزن في مدة الدورة' : 'المخزن كله'} />
      <div className="grid grid-cols-1 gap-2 px-5">
        {[{ id: 'sabla', label: 'السبلة', unit: 'load' }, { id: 'feed', label: 'العلف المصنّع', unit: 'sack' }].map((kd) => {
          const kindMoves = (m) => ((m.feedKind === 'sabla') ? 'sabla' : 'feed') === kd.id
          const kindEaten = (e) => (((e.feedKind === 'sabla') ? 'sabla' : 'feed') === kd.id)
          const kIns = ins.filter(kindMoves)
          const kOuts = outs.filter(kindMoves)
          const kEaten = eaten.filter(kindEaten)
          const kKgIn = sum(kIns, (m) => m.kg)
          const kEgpIn = sum(kIns, (m) => m.price)
          const kLoads = sum(kIns, (m) => m.loads)
          const kSacks = sum(kIns, (m) => m.sacks)
          const kKgOut = sum(kOuts, (m) => m.kg)
          const kEatenKg = sum(kEaten, (e) => e.kg)
          const st = storeKinds.find((x) => x.kind === kd.id) || null
          // تكلفة اللي اتاكل: من تفصيل الدورة لو موجود، وإلا بكيلو النوع × سعر الكيلو
          // اللي المخزن بيحسب بيه (نفس سعر بنود التكلفة، مش حساب تاني).
          const splitCost = eatenByKindEgp ? Number(eatenByKindEgp[kd.id] && eatenByKindEgp[kd.id].cost) || 0 : 0
          const kEatenEgp = splitCost > 0
            ? splitCost
            : (st && st.avgKgPrice ? Math.round(kEatenKg * Number(st.avgKgPrice) * 100) / 100 : 0)
          const leftKnown = st && st.leftKg !== null && st.leftKg !== undefined
          return (
            <Card key={kd.id} className="divide-y divide-line-2 px-4">
              <div className="flex items-baseline justify-between gap-2 py-2.5">
                <span className="text-[0.8889rem] font-extrabold">{kd.label}</span>
                <span className="text-[0.7778rem] font-semibold text-ink-3">
                  {kd.unit === 'load'
                    ? (kLoads > 0
                      ? <><Num>{money(kLoads)}</Num> نقلة</>
                      : (kSacks > 0 ? <><Num>{money(kSacks)}</Num> شوال</> : 'مفيش نقلات'))
                    : (kSacks > 0 ? <><Num>{money(kSacks)}</Num> شوال</> : 'مفيش شوالات')}
                </span>
              </div>
              <Row
                label="نقلات الشراء"
                value={kIns.length === 0 ? '—' : (kd.unit === 'load'
                  ? <><Num>{money(kIns.length)}</Num> {kIns.length === 1 ? 'نقلة' : 'نقلات'}</>
                  : <Counted n={kIns.length} forms={NOUN.feedMove} />)}
                sub={kIns.length
                  ? <>{kKgIn > 0 ? <><Num>{money(kKgIn)}</Num> كجم · </> : null}<Money value={kEgpIn} /></>
                  : 'مفيش نقلات في المدة دي'}
              />
              <Row
                label="سحبات الدورات"
                value={kEaten.length === 0 ? '—' : <Counted n={kEaten.length} forms={NOUN.entry} />}
                sub={kEaten.length
                  ? <><Num>{money(kEatenKg)}</Num> كجم · {kEatenEgp > 0 ? <Money value={kEatenEgp} /> : 'السعر مش معروف'}</>
                  : 'مفيش سحبات في المدة دي'}
              />
              <Row
                label="الفاضل في المخزن"
                value={leftKnown ? <><Num>{money(st.leftKg)}</Num> كجم</> : 'مش معروف'}
                sub={leftKnown
                  ? (Number(st.kgIn) === 0
                    ? 'مفيش سبلة مسجلة في المخزن'
                    : (kd.unit === 'load'
                      ? 'الرصيد للمخزن دلوقتي، مش لآخر الدورة'
                      : (st.leftSacks !== null && st.leftSacks !== undefined
                        ? <>حوالي <Num>{money(st.leftSacks)}</Num> شوال · الرصيد للمخزن دلوقتي</>
                        : 'الرصيد للمخزن دلوقتي')))
                  : 'النقلة متسجلة بعدد من غير وزن، فالكيلو مش معروف'}
              />
              {kKgOut > 0 ? (
                <Row label="خرج لبرّه" value={<><Num>{money(kKgOut)}</Num> كجم</>} sub="مش على الدورات" />
              ) : null}
            </Card>
          )
        })}
      </div>
      {/* الطلعات */}
      <SectionHead title="الطلعات" note={cyc ? 'طلعات الحوض في مدة الدورة' : 'كل الطلعات'} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          <Row label="عدد الطلعات" value={hs.length ? <Counted n={hs.length} forms={NOUN.harvest} /> : '—'} sub={hs.length ? null : 'مفيش طلعات في المدة دي'} />
          <Row label="كيلو خرج في العربية" value={<><Num>{money(harvestKg)}</Num> كجم</>} sub="من الطلعات: بلطي وبوري، بوكسات ونقل" />
          <Row label="الفلوس اللي جت" value={<Money value={harvestEgp} />} />
          <Row label="عدد العربيات" value={trucks ? <Counted n={trucks} forms={NOUN.truck} /> : '—'} sub={trucks ? null : 'مفيش عربيات في المدة دي'} />
        </Card>
      </div>

      {/* الأنواع */}
      <SectionHead title="الأنواع اللي طلعت" note={kinds.length ? `${kinds.length} نوع ودرجة` : ''} />
      <div className="px-5">
        {kinds.length === 0 ? (
          <Card className="p-4 text-center text-[0.8889rem] font-semibold text-ink-2">مفيش أنواع متسجلة في المدة دي</Card>
        ) : (
          <Card className="divide-y divide-line-2 px-4">
            {kinds.map((k) => (
              <div key={k.name} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0 text-[0.8889rem] font-bold text-ink">{k.name}</span>
                <span className="shrink-0 text-end text-[0.8889rem] font-extrabold text-ink">
                  <Num>{money(k.kg)}</Num> كجم
                  <span className="ms-2 text-[0.7778rem] font-semibold text-ink-3"><Num>{money(k.boxes)}</Num> بوكسة</span>
                </span>
              </div>
            ))}
            {restKg > 0 ? (
              <div className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0 text-[0.8889rem] font-bold text-ink-3">من غير تفصيل نوع</span>
                <span className="shrink-0 text-end text-[0.8889rem] font-extrabold text-ink-3"><Num>{money(restKg)}</Num> كجم</span>
              </div>
            ) : null}
          </Card>
        )}
      </div>

      {/* البيع: اللي اتباع فعلًا، مش اللي خرج. الرقمين مختلفين وكل واحد بيتقال بفعله. */}
      <SectionHead title="البيع" note={cyc ? 'بيعات الدورة' : 'كل البيع'} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          <Row label="عدد البيعات" value={sales.length ? <Counted n={sales.length} forms={NOUN.entry} /> : '—'} sub={sales.length ? null : 'مفيش بيع في المدة دي'} />
          <Row label="كيلو اتباع" value={<><Num>{money(soldKg)}</Num> كجم</>} sub="من البيع: الكيلو اللي اتباع فعلًا" />
          <Row label="الفلوس من البيع" value={<Money value={soldEgp} />} sub={soldKg > 0 ? <>يعني الكيلو اتباع بـ <Num>{money(Math.round((soldEgp / soldKg) * 10) / 10)}</Num> جنيه</> : null} />
        </Card>
      </div>

      {/* الفلوس */}
      <SectionHead title="الفلوس" note={cyc ? 'على المزرعة كلها، مش على الدورة' : 'دلوقتي'} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          <Row label="ليه عند الناس" value={<Money value={owedToMe} />} />
          <Row label="عليه للناس" value={<Money value={iOwe} />} />
          <Row label="الصافي" value={<Money value={owedToMe - iOwe} />} />
          <Row label="في الإيد" value={<Money value={cash} />} />
        </Card>
      </div>
    </div>
  )
}
