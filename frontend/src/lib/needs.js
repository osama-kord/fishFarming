import { useEffect, useState } from 'react'
import { getFeed } from './api'
import { daysUntil } from './format'

// الدرجة اللي في الحوض: بتتسجل على الحوض أو الدورة. مش موجودة يعني المطابقة مش معروفة،
// وساعتها ما ينفعش نقول رابح ولا خسران.
export function pondGrade(pond, cycle) {
  const g = (cycle && cycle.grade) || (pond && pond.grade) || ''
  return String(g || '').trim() || null
}

// آخر بيعة مسجّلة للنوع ده: درجتها وتاريخها. دي بيعة بتاعته هو، مش سعر سوق.
export function lastPriceFor(d, species) {
  const sp = String(species || '').trim()
  if (!sp) return null
  const hs = (d.harvests || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  for (const h of hs) {
    for (const t of h.trucks || []) {
      for (const ln of t.lines || []) {
        if (String(ln.species || '').trim() !== sp) continue
        const kg = Number(ln.kg) || 0
        const boxKg = Number(ln.boxKg) || 0
        const price = Number(ln.price) || 0
        const perKg = ln.priceBasis === 'box' ? (boxKg > 0 ? price / boxKg : null) : price
        if (!perKg) continue
        return { perKg: Math.round(perKg * 10) / 10, grade: ln.grade || '', date: h.date || null }
      }
    }
  }
  return null
}

// آخر بيعة لنفس الحوض ونفس الدرجة. الحكم على «رابح ولا خسران» بيقف على المطابقة دي.
// المزرعة المفتوحة: مفيش حوض، فآخر بيعة بتتاخد من حركات البيع نفسها (كل المزرعة)
export function lastFarmSale(d) {
  const sales = (d.entries || [])
    .filter((e) => e.kind === 'sale' && Number(e.unit_price) > 0)
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  const e = sales[0]
  if (!e) return null
  return { perKg: Math.round(Number(e.unit_price) * 10) / 10, grade: e.species || '', date: e.date || null }
}

export function lastSaleForPondGrade(d, pondId, grade) {
  const g = String(grade || '').trim()
  if (!g || g === 'مخلوط') return null
  const hs = (d.harvests || [])
    .filter((h) => Number(h.pondId) === Number(pondId))
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
  for (const h of hs) {
    for (const t of h.trucks || []) {
      for (const ln of t.lines || []) {
        if (String(ln.grade || '').trim() !== g) continue
        const price = Number(ln.price) || 0
        if (!price) continue
        const boxKg = Number(ln.boxKg) || 0
        const perKg = ln.priceBasis === 'box' ? (boxKg > 0 ? price / boxKg : null) : price
        if (!perKg) continue
        return { perKg: Math.round(perKg * 10) / 10, grade: g, date: h.date || null }
      }
    }
  }
  return null
}

// مخزن العلف بيحسب كفاية العلف من متوسط آخر كام يوم. بنقراه من نفس المصدر اللي شاشة العلف بتقراه.
let feedCache = { at: 0, ro: null }
export function useFeedRunout() {
  const [ro, setRo] = useState(feedCache.ro)
  useEffect(() => {
    if (feedCache.ro && Date.now() - feedCache.at < 60000) { setRo(feedCache.ro); return }
    let live = true
    getFeed()
      .then((f) => {
        const r = (f && f.reorder) || null
        feedCache = { at: Date.now(), ro: r }
        if (live) setRo(r)
      })
      .catch(() => { /* مخزن العلف مش أساسي: لو ما رجعش بنسيب باقي القايمة */ })
    return () => { live = false }
  }, [])
  return ro
}

const GROUPS = [
  { key: 'late', label: 'متأخر' },
  { key: 'today', label: 'النهاردة' },
  { key: 'week', label: 'الأسبوع ده' },
]

function todayKey() {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

// قايمة «محتاج منك النهاردة»: كل سطر له مكان يروحه، ومفيش حاجة بتتكرر مرتين.
export function buildNeeds(d, ro) {
  const rows = []
  const add = (r) => { if (r && !rows.some((x) => x.key === r.key)) rows.push(r) }
  if (!d) return { rows, groups: GROUPS.map((g) => ({ ...g, rows: [] })), count: 0, next: null }

  const dues = (d.obligations || []).filter((o) => !o.paid)
  const withDays = dues.map((o) => ({ o, days: daysUntil(o.due) })).filter((x) => x.days !== null)

  // 1) اللي فات ميعاده
  withDays.filter((x) => x.days < 0).sort((a, b) => a.days - b.days).forEach(({ o, days }) => {
    add({
      key: `due-${o.id}`, group: 'late', icon: 'cal', tone: 'late',
      title: o.title, detail: `اتأخر ${Math.abs(days) === 1 ? 'يوم' : `${Math.abs(days)} يوم`}`,
      amount: o.leftAmount || o.amount, action: { tab: 'dues', label: 'اللي عليك' },
    })
  })

  // 2) اللي جاي في 14 يوم
  withDays.filter((x) => x.days >= 0 && x.days <= 14).sort((a, b) => a.days - b.days).forEach(({ o, days }) => {
    add({
      key: `due-${o.id}`, group: days === 0 ? 'today' : 'week', icon: 'cal', tone: days === 0 ? 'today' : 'soon',
      title: o.title, detail: days === 0 ? 'النهاردة' : `فاضل ${days} يوم`,
      amount: o.leftAmount || o.amount, action: { tab: 'dues', label: 'اللي عليك' },
    })
  })

  // 3) العلف قرّب يخلص
  if (ro && ro.known && Number(ro.daysLeft) <= 7) {
    const n = Math.max(0, Math.round(Number(ro.daysLeft)))
    add({
      key: 'feed', group: n <= 2 ? 'today' : 'week', icon: 'sack', tone: n <= 2 ? 'late' : 'soon',
      title: 'العلف قرّب يخلص', detail: n === 0 ? 'خلص خلاص' : n === 1 ? 'يكفي يوم واحد' : n === 2 ? 'يكفي يومين' : `يكفي ${n} أيام`,
      amount: null, action: { tab: 'feed', label: 'مخزن العلف' },
    })
  }

  // 4) فلوس ليه عند الناس من غير ميعاد
  // الشخص الواحد سطر واحد بمجموع اللي عليه، مش سطر لكل بيعة
  const recByWho = new Map()
  ;(d.receivables || []).filter((r) => Number(r.amount) > 0 && !r.due).forEach((r) => {
    const who = String(r.who || '').trim()
    if (!who) return
    recByWho.set(who, (recByWho.get(who) || 0) + Number(r.amount))
  })
  recByWho.forEach((amount, who) => {
    add({
      key: `rec-${who}`, group: 'week', icon: 'wallet', tone: 'soon',
      title: who, detail: 'من غير ميعاد', amount,
      action: { tab: 'money', label: 'الفلوس ليه وعليه' },
    })
  })

  // 5) مناوبة المية النهاردة ما اتسجلتش
  const tk = todayKey()
  const todayTurn = (d.waterTurns || []).find((t) => t.date === tk)
  if (todayTurn && !todayTurn.answer) {
    add({
      key: 'water', group: 'today', icon: 'drop', tone: 'today',
      title: 'مناوبة المية النهاردة لسه ما اتسجلتش', detail: 'محتاجة رد', amount: null,
      action: { tab: 'water', label: 'مناوبة المية' },
    })
  }

  // 6) مراجعة سعر: السعر أعلى من تكلفته. دي مراجعة مش نداء طلعة،
  // لأن مفيش وزن بيع مسجّل نقدر نقول عليه إن السمك وصل حجم البيع.
  ;(d.cycles || []).filter((c) => c.status === 'running').forEach((c) => {
    const pond = (d.ponds || []).find((p) => Number(p.id) === Number(c.pond_id)) || null
    const lp = lastSaleForPondGrade(d, c.pond_id, pondGrade(pond, c))
    const cost = c.costPerKg === null || c.costPerKg === undefined ? null : Number(c.costPerKg)
    if (!lp || cost === null || !(cost < lp.perKg)) return
    add({
      key: `price-${c.id}`, group: 'week', icon: 'scale', tone: 'soon',
      title: `سعر ${lp.grade || 'النمرة'} أعلى من تكلفتك`,
      detail: `راجع لو ده وقت طلعة · تكلفة الكيلو ${Math.round(cost)} · آخر بيعة ${Math.round(lp.perKg)}`,
      amount: null, action: { tab: `pond:${c.pond_id}`, label: 'الحوض' },
    })
  })

  // أقرب حاجة جاية، عشان تظهر لو مفيش حاجة مستعجلة
  const upcoming = withDays.filter((x) => x.days > 0).sort((a, b) => a.days - b.days)[0] || null
  const next = upcoming ? { title: upcoming.o.title, days: upcoming.days } : null

  const groups = GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => r.group === g.key) }))
  return { rows, groups, count: rows.length, next }
}
