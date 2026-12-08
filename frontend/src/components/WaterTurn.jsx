import { useState } from 'react'
import Icon from './Icon'
import { Card, Pill } from './ui'
import { DateText } from '../lib/format'
import { dueTurn, nextTurn, unansweredPast, turnState, turnEnd, turnWindow, turnDay, tapTime, answerLabel } from '../lib/water'

// مناوبة المية: البطاقة اللي بتظهر قبل الميعاد وفي وقته.
// الرد بضغطة واحدة على المناوبة نفسها، والوقت اللي بيتسجل هو وقت الضغط.
export default function WaterTurnCard({ turns, onAnswer, onOpen, className = '' }) {
  const [busy, setBusy] = useState(null)
  const now = new Date()
  const due = dueTurn(turns, now)
  const missedPast = unansweredPast(turns, now).slice(-1)[0]
  const next = nextTurn(turns, now)
  // الترتيب: مناوبة وقتها ومحدش رد → مناوبة قريبة عدّت من غير رد → اللي جاية → اللي رد عليها
  // (عشان البطاقة ما تفضلش واقفة على مناوبة خلصت وهو محتاج يشوف اللي جاية)
  const recentPast = missedPast && (now - turnEnd(missedPast)) < 3 * 86400000 ? missedPast : null
  const t = (due && !due.answer ? due : null) || recentPast || next || due || null
  if (!t) return null

  const state = turnState(t, now)
  const answer = t.answer
  const canAnswer = !answer && (state === 'due' || state === 'past')
  const tone = state === 'due' ? 'clay' : state === 'past' ? 'clay' : 'neutral'
  const head = state === 'due' ? 'المناوبة شغالة دلوقتي' : state === 'past' ? 'مناوبة عدّت' : 'المناوبة الجاية'

  const answerNow = async (a) => {
    if (busy) return
    setBusy(a)
    try { await onAnswer(t, a) } finally { setBusy(null) }
  }

  return (
    <Card className={`p-3.5 ${className}`}>
      <div className="flex items-center gap-2">
        <span className="grid h-8 w-8 flex-none place-items-center rounded-xl bg-paper-2 text-deep-ink"><Icon name="pond" size={16} /></span>
        <div className="min-w-0">
          <b className="block text-[1rem] font-extrabold leading-5">مناوبة المية</b>
          <span className="block text-[0.7778rem] font-semibold text-ink-3">{head}</span>
        </div>
        <div className="ms-auto flex items-center gap-1.5">
          {answer === 'arrived' ? <Pill tone="green">وصلت</Pill> : answer === 'missed' ? <Pill tone="clay">ماوصلتش</Pill> : null}
          {onOpen ? (
            <button type="button" onClick={onOpen} aria-label="مناوبة المية"
              className="grid h-7 w-7 place-items-center rounded-full border border-line text-ink-3">
              <Icon name="back" size={13} className="rotate-180" />
            </button>
          ) : null}
        </div>
      </div>

      <p className="mt-2 text-[0.8333rem] font-extrabold">
        <DateText>{turnDay(t, now)}</DateText> · <DateText>{turnWindow(t)}</DateText>
        {t.source ? <span className="font-semibold text-ink-3"> · {t.source}</span> : null}
      </p>

      {answer ? (
        <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
          {answerLabel(t)}{t.answeredAt ? <> · اتسجل <DateText>{tapTime(t.answeredAt)}</DateText></> : null}
          {t.answeredBy ? ` · ${t.answeredBy}` : null}
        </p>
      ) : state === 'soon' ? (
        <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">لسه ماجتش. هتلاقي هنا زرار الرد لما تيجي.</p>
      ) : (
        <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">محدش قال وصلت ولا لأ.</p>
      )}

      {canAnswer ? (
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={() => answerNow('arrived')} disabled={!!busy}
            className="min-h-11 flex-1 rounded-xl bg-green text-[0.8333rem] font-extrabold text-white disabled:opacity-60">
            {busy === 'arrived' ? '...' : 'وصلت المية'}
          </button>
          <button type="button" onClick={() => answerNow('missed')} disabled={!!busy}
            className="min-h-11 flex-1 rounded-xl border border-clay/40 bg-clay-soft text-[0.8333rem] font-extrabold text-clay disabled:opacity-60">
            {busy === 'missed' ? '...' : 'ماوصلتش'}
          </button>
        </div>
      ) : null}

      {answer && state !== 'soon' ? (
        <button type="button" onClick={() => answerNow(null)} disabled={!!busy}
          className="mt-2 text-[0.7778rem] font-bold text-ink-3 underline underline-offset-2">
          غيّر الرد
        </button>
      ) : null}
    </Card>
  )
}
