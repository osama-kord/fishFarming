// الناس: كل اسم ظهر في أي حتة في المزرعة، ورصيده من المصادر اللي شايلة رصيد بس.
// الرصيد = اللي عليه (باقي المستحق) + عهدة في إيده − اللي ليه (باقي الدين) − مرتب لسه ما اتدفعش.
// الدفعات والتسليمات والحركات بتتحسب في السجل بس، ومش بتتزود على الرصيد تاني:
// لو زوّدنا البيعة والدفعة اللي عليها، الحساب بيتعدّ مرتين.
// الباقي (amount) في المستحق والدين هو المتبقي بعد اللي اتدفع، مش الإجمالي.

import { money } from './format'

const nm = (v) => String(v ?? '').trim()

export function buildPeople(d, feedMoves = []) {
  const map = new Map()
  const get = (raw) => {
    const name = nm(raw)
    if (!name) return null
    let p = map.get(name)
    if (!p) {
      p = { name, owedToFarm: 0, custody: 0, owedByFarm: 0, salary: 0, role: '', moves: [] }
      map.set(name, p)
    }
    return p
  }
  const put = (raw, move) => {
    const p = get(raw)
    if (p) p.moves.push(move)
  }

  // اللي ليه عند الناس: باقي المستحق، وده الرصيد الوحيد اللي بيتحسب
  for (const r of d.receivables || []) {
    const p = get(r.who)
    if (!p) continue
    const amt = Number(r.amount) || 0
    p.owedToFarm += amt
    if (amt > 0) p.moves.push({ date: r.due || '', label: 'باقي مستحق عليه', amount: amt, dir: 'in', source: 'مستحق', note: r.note || '' })
  }
  // اللي عليه للناس
  for (const r of d.payables || []) {
    const p = get(r.who)
    if (!p) continue
    const amt = Number(r.amount) || 0
    p.owedByFarm += amt
    if (amt > 0) p.moves.push({ date: r.due || '', label: 'باقي دين ليه', amount: amt, dir: 'out', source: 'دين', note: r.note || '' })
  }
  // العهدة: فلوس في إيده، محسوبة عليه
  for (const h of d.cashHands || []) {
    const p = get(h.name)
    if (!p) continue
    const amt = Number(h.inHand) || 0
    p.custody += amt
    if (amt !== 0) p.moves.push({ date: '', label: 'عهدة في إيده', amount: amt, dir: amt >= 0 ? 'in' : 'out', source: 'عهدة' })
  }
  // المرتب اللي لسه ما اتدفعش
  for (const w of d.workers || []) {
    const p = get(w.name)
    if (!p) continue
    // الشغلانة جنب الاسم: العامل يبان عامل في نفس القايمة، مش في تاب لوحده
    if (w.role) p.role = String(w.role)
    const due = Number(w.due) || 0
    if (due > 0) {
      p.salary += due
      p.moves.push({ date: '', label: `مرتب لسه ما اتدفعش · ${w.role || 'عامل'}`, amount: due, dir: 'out', source: 'مرتب' })
    }
  }
  // الحركات اللي باسمه: بتتعرض، ومش بتتزود على الرصيد
  for (const e of d.entries || []) {
    if (!nm(e.party)) continue
    const gross = Number(e.amount) || 0
    const total = e.debtTotal === null || e.debtTotal === undefined ? gross : Number(e.debtTotal)
    const left = e.debtLeft === null || e.debtLeft === undefined ? null : Number(e.debtLeft)
    const got = left === null ? null : Math.max(0, Math.round((total - left) * 100) / 100)
    // البيعة الآجل بتتقري بالاتنين: الإجمالي واللي اتقبض منه، عشان الفرق للباقي يبان من غير حساب
    const label = e.kind === 'sale'
      ? (e.credit && got !== null
        ? `بيعة ${money(total)} · ${got > 0 ? `اتقبض ${money(got)}` : 'ما اتقبضش منه حاجة'}`
        : `بيعة كاش ${money(gross)}`)
      : (e.title || 'حركة')
    put(e.party, {
      date: e.date || '', label, amount: gross,
      dir: e.kind === 'sale' ? 'in' : 'out', source: 'حركة', note: e.credit ? 'آجل' : '',
    })
  }
  // الدفعات: اللي دفع واللي استلم
  for (const p0 of d.payments || []) {
    const amt = Number(p0.amount) || 0
    if (p0.direction === 'out') {
      put(p0.payer, { date: p0.date || '', label: 'دفع لمورد', amount: amt, dir: 'out', source: 'دفعة', note: p0.note || '' })
    } else {
      put(p0.payer, { date: p0.date || '', label: 'دفعة دفعها', amount: amt, dir: 'in', source: 'دفعة', note: p0.note || '' })
    }
    if (nm(p0.receivedBy)) put(p0.receivedBy, { date: p0.date || '', label: `استلم دفعة من ${p0.payer}`, amount: amt, dir: 'in', source: 'دفعة' })
  }
  // التسليمات بين الناس
  for (const h of d.handovers || []) {
    const amt = Number(h.amount) || 0
    put(h.from, { date: h.date || '', label: `سلّم فلوس لـ ${h.to}`, amount: amt, dir: 'out', source: 'تسليم' })
    put(h.to, { date: h.date || '', label: `استلم فلوس من ${h.from}`, amount: amt, dir: 'in', source: 'تسليم' })
  }
  // الزريعة: المورد اللي جابها
  for (const l of d.stockingLots || []) {
    if (!nm(l.supplier)) continue
    put(l.supplier, { date: l.date || '', label: `زريعة ${l.species || ''}`.trim(), amount: Number(l.cost) || 0, dir: 'out', source: 'زريعة' })
  }
  // عربيات الطلعة: اللي اتدفع لصاحبها بس، عشان ما نخترعش رقم مش مسجل
  for (const h of d.harvests || []) {
    for (const t of h.trucks || []) {
      if (!nm(t.owner)) continue
      const paid = Number(t.paidAmount) || 0
      if (paid > 0) put(t.owner, { date: h.date || '', label: 'عربية — اتخلص', amount: paid, dir: 'out', source: 'عربية' })
    }
  }
  // العلف: اللي جاب العلف
  for (const f of feedMoves) {
    if (!nm(f.who)) continue
    put(f.who, {
      date: f.date || '', label: `علف${f.feed ? ` · ${f.feed}` : ''}`, amount: Number(f.price) || 0,
      dir: f.kind === 'in' ? 'out' : 'in', source: 'علف', note: f.credit ? 'على الحساب' : 'كاش',
    })
  }

  const out = []
  for (const p of map.values()) {
    const net = Math.round((p.owedToFarm + p.custody - p.owedByFarm - p.salary) * 100) / 100
    if (p.moves.length === 0 && net === 0) continue
    p.moves.sort((a, b) => String(b.date).localeCompare(String(a.date)))
    out.push({ ...p, net })
  }
  out.sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name, 'ar'))
  return out
}

// «ليه عنده» = الفلوس اللي المفروض تروح له، «عليه» = اللي المفروض يجي منه
export function netLabel(net) {
  if (!net) return { text: 'الحساب مقفول', tone: 'muted' }
  return net > 0 ? { text: 'عليه', tone: 'in' } : { text: 'ليه', tone: 'out' }
}
