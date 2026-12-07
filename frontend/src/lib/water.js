import { arDate, timeAr } from './format'

// أوقات المناوبة على نص ساعة: من 12 بالليل لـ 11:30 بالليل
export const TURN_TIMES = (() => {
  const out = []
  for (let h = 0; h < 24; h++) for (const m of ['00', '30']) out.push(`${String(h).padStart(2, '0')}:${m}`)
  return out
})()

export const TURN_SOURCES = ['الترعة', 'ماكينة', 'تاني']

export const turnStart = (t) => new Date(`${t.date}T${t.from || '00:00'}:00`)
export const turnEnd = (t) => new Date(`${t.date}T${t.to || '23:59'}:59`)

// due = شغالة دلوقتي، soon = لسه جاية، past = عدّت
export function turnState(t, now = new Date()) {
  const s = turnStart(t)
  const e = turnEnd(t)
  if (now >= s && now <= e) return 'due'
  if (now < s) return 'soon'
  return 'past'
}

export function sortTurns(list) {
  return [...(list || [])].sort((a, b) => `${a.date}${a.from}`.localeCompare(`${b.date}${b.from}`))
}

export const dueTurn = (turns, now = new Date()) => sortTurns(turns).find((t) => turnState(t, now) === 'due') || null

export const nextTurn = (turns, now = new Date()) => sortTurns(turns).find((t) => turnState(t, now) === 'soon') || null

// مناوبات عدّت ومحدش رد عليها: مش وصلت ومش ماوصلتش
export const unansweredPast = (turns, now = new Date()) =>
  sortTurns(turns).filter((t) => turnState(t, now) === 'past' && !t.answer)

export function turnWindow(t) {
  if (!t) return ''
  return `${timeAr(t.from)} — ${timeAr(t.to)}`
}

// "النهاردة" / "بكرة" / "بعد 3 أيام" على يوم المناوبة
export function turnDay(t, now = new Date()) {
  if (!t) return ''
  const d = turnStart(t)
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const days = Math.round((b - a) / 86400000)
  if (days === 0) return 'النهاردة'
  if (days === 1) return 'بكرة'
  if (days === -1) return 'امبارح'
  if (days > 1) return `بعد ${days} يوم`
  return arDate(t.date)
}

// وقت الرد نفسه بالساعة المحلية: "اتسجل 6:40 المغرب"
export function tapTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return timeAr(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
}

export function answerLabel(t) {
  if (!t) return ''
  if (t.answer === 'arrived') return 'وصلت المية'
  if (t.answer === 'missed') return 'ماوصلتش'
  return 'محدش قال وصلت ولا لأ'
}
