// الناس: كل اسم في المزرعة، ورصيده، والحركات اللي عملت الرصيد.
// قراية بس: مفيش أي كتابة هنا.
import { useEffect, useMemo, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, LoadState } from '../components/ui'
import { Money, Num, money, arDate, Counted, NOUN } from '../lib/format'
import { getFeed } from '../lib/api'
import { buildPeople, netLabel } from '../lib/people'
import { useData } from '../lib/useData'

// مخزن العلف مالوش لازمة في كل شاشة، فبنجيبه مرة واحدة ونستخدمه في القايمة والكشف
function useFeedMoves() {
  const [moves, setMoves] = useState([])
  useEffect(() => {
    let on = true
    getFeed().then((r) => { if (on) setMoves((r && r.feed) || []) }).catch(() => { /* العلف مش أساسي للرصيد */ })
    return () => { on = false }
  }, [])
  return moves
}

export default function People({ onTab }) {
  const { d, error, reload } = useData()
  const feed = useFeedMoves()
  const people = useMemo(() => (d ? buildPeople(d, feed) : []), [d, feed])
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const sum = (k) => people.reduce((s, p) => s + (Number(p[k]) || 0), 0)
  const totals = [
    ['مستحق عند الناس', sum('owedToFarm'), 'in'],
    ['عهدة في إيد الناس', sum('custody'), 'in'],
    ['دين علينا للناس', sum('owedByFarm'), 'out'],
    ['مرتبات لسه ما اتدفعتش', sum('salary'), 'out'],
  ]

  return (
    <div className="fade-up">
      <SectionHead title="الناس" note={<Counted n={people.length} forms={NOUN.person} />} />
      <div className="px-5">
        <p className="text-[0.7778rem] font-semibold text-ink-3">
          كل اسم ظهر في المزرعة، ورصيده من المستحق والعهدة والدين والمرتب. الدفعات والتسليمات بتتعرض تحت كل اسم، وما بتتحسبش مرتين.
        </p>
      </div>
      {people.length === 0 ? (
        <EmptyState icon="user" title="مفيش أسماء لسه" body="أول ما تسجّل مستحق أو دين أو عهدة، الاسم هيظهر هنا." />
      ) : (
        <>
          <div className="mx-5 mt-3 grid gap-1.5 rounded-xl border border-line bg-surface px-4 py-3">
            {totals.map(([l, v, dir]) => (
              <div key={l} className="flex items-baseline justify-between gap-2">
                <span className="text-[0.7778rem] font-semibold text-ink-3">{l}</span>
                <span className={`text-[0.8889rem] font-extrabold ${dir === 'in' ? 'text-green' : 'text-clay'}`}><Money value={v} /></span>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 px-5">
            {people.map((p) => {
              const lab = netLabel(p.net)
              return (
                <Card key={p.name} className="p-3.5">
                  <button type="button" onClick={() => onTab(`person:${encodeURIComponent(p.name)}`)} className="flex w-full min-w-0 items-center gap-2 text-start">
                    <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-green-soft text-green"><Icon name="user" size={17} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[1rem] font-extrabold">
                        {p.name}
                        {p.role ? <span className="ms-1.5 rounded-md bg-line-2 px-1.5 py-0.5 text-[0.6944rem] font-bold text-ink-2">{p.role}</span> : null}
                      </span>
                      <span className="block truncate text-[0.7778rem] font-semibold text-ink-3">
                        {p.owedToFarm ? <>عليه <Num>{money(p.owedToFarm)}</Num></> : null}
                        {p.owedToFarm && (p.owedByFarm || p.custody || p.salary) ? ' · ' : ''}
                        {p.owedByFarm ? <>ليه <Num>{money(p.owedByFarm)}</Num></> : null}
                        {p.owedByFarm && (p.custody || p.salary) ? ' · ' : ''}
                        {p.custody ? <>عهدة <Num>{money(p.custody)}</Num></> : null}
                        {p.custody && p.salary ? ' · ' : ''}
                        {p.salary ? <>مرتب <Num>{money(p.salary)}</Num></> : null}
                        {!p.owedToFarm && !p.owedByFarm && !p.custody && !p.salary ? 'مفيش رصيد، بس فيه حركات' : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className={`block text-[1rem] font-extrabold ${lab.tone === 'in' ? 'text-green' : lab.tone === 'out' ? 'text-clay' : 'text-ink-3'}`}>
                        <Num>{money(Math.abs(p.net))}</Num>
                      </span>
                      <span className="block text-[0.7222rem] font-bold text-ink-3">{lab.text}</span>
                    </span>
                  </button>
                </Card>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

// صفحة الشخص: رصيد واحد، وتحته الحاجات اللي عملته، وبعدين كل حركة بمصدرها
export function Person({ who, onTab }) {
  const { d, error, reload } = useData()
  const feed = useFeedMoves()
  const people = useMemo(() => (d ? buildPeople(d, feed) : []), [d, feed])
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const p = people.find((x) => x.name === who)
  if (!p) return <LoadState error="مفيش حد بالاسم ده" onRetry={() => onTab('people')} />

  const lab = netLabel(p.net)
  const parts = [
    ['باقي مستحق عليه', p.owedToFarm, 'in'],
    ['عهدة في إيده', p.custody, 'in'],
    ['باقي دين ليه', p.owedByFarm, 'out'],
    ['مرتب لسه ما اتدفعش', p.salary, 'out'],
  ].filter(([, v]) => Number(v) !== 0)

  return (
    <div className="fade-up">
      <div className="px-5">
        <button type="button" onClick={() => onTab('people')} className="mb-2 flex items-center gap-1 text-[0.8333rem] font-bold text-green">
          <Icon name="back" size={15} /> الناس
        </button>
      </div>
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="min-w-0 truncate text-[1.1111rem] font-extrabold">
              {p.name}
              {p.role ? <span className="ms-1.5 rounded-md bg-line-2 px-1.5 py-0.5 text-[0.7222rem] font-bold text-ink-2">{p.role}</span> : null}
            </p>
            <Pill tone={lab.tone === 'in' ? 'green' : lab.tone === 'out' ? 'clay' : undefined}>{lab.text}</Pill>
          </div>
          <p className={`mt-1 text-[1.4444rem] font-extrabold ${lab.tone === 'in' ? 'text-green' : lab.tone === 'out' ? 'text-clay' : ''}`}>
            <Money value={Math.abs(p.net)} />
          </p>
          <div className="mt-3 grid gap-1.5 border-t border-line-2 pt-3">
            {parts.length === 0 ? <p className="text-[0.8333rem] font-semibold text-ink-3">مفيش رصيد، فيه حركات بس.</p> : parts.map(([l, v, dir]) => (
              <div key={l} className="flex items-baseline justify-between gap-2">
                <span className="text-[0.8333rem] font-semibold text-ink-2">{l}</span>
                <span className={`text-[0.8889rem] font-extrabold ${dir === 'in' ? 'text-green' : 'text-clay'}`}><Money value={v} /></span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="الحركات" note={<Counted n={p.moves.length} forms={NOUN.entry} />} />
      <div className="grid grid-cols-1 gap-2 px-5">
        {p.moves.map((m, i) => (
          <Card key={`${m.source}-${i}`} className="p-3">
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[0.8889rem] font-extrabold">{m.label}</p>
                <p className="mt-0.5 truncate text-[0.75rem] font-semibold text-ink-3">
                  {m.date ? `${arDate(m.date)} · ` : ''}{m.source}{m.note ? ` · ${m.note}` : ''}
                </p>
              </div>
              <p className={`shrink-0 text-[0.9444rem] font-extrabold ${m.dir === 'in' ? 'text-green' : 'text-clay'}`}>
                <Money value={m.amount} />
              </p>
            </div>
          </Card>
        ))}
      </div>
      <p className="mt-3 px-5 text-[0.7222rem] font-semibold text-ink-3">
        الرصيد فوق جاي من المستحق والعهدة والدين والمرتب. الحركات اللي تحت بتوريك منين الرقم ده جه، ومش بتتحسب تاني.
      </p>
    </div>
  )
}
