import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, showToast, askConfirm } from '../components/ui'
import { Num, money, one, today, arDate, NOUN, countedText } from '../lib/format'
import { useData } from '../lib/useData'
import {
  addEntry, deleteEntry, addFeedMove, deleteFeedMove, addFuel, deleteFuel,
  payWorker, addLot, deleteLot, activeCycleId, listNames, bootstrap, addDue, deleteDue,
} from '../lib/api'
import { pickRunningCycle } from '../lib/entries'

const INPUT = 'w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[1rem] font-semibold text-ink outline-none focus:border-gold'
const SACK_KG = 25

// أنواع السطر: اللي بيتكتب في الدفتر في سطر واحد. كل نوع بيعرف هو فين بيتحفظ.
const KINDS = [
  { key: 'expense', label: 'مصروف', icon: 'receipt' },
  { key: 'store', label: 'علف للمخزن', icon: 'sack' },
  { key: 'daily', label: 'علف يومي', icon: 'sack' },
  { key: 'fuel', label: 'جاز', icon: 'motor' },
  { key: 'wage', label: 'أجور', icon: 'user' },
  { key: 'fry', label: 'زريعة', icon: 'fish' },
  { key: 'advance', label: 'سلفة', icon: 'wallet' },
  { key: 'death', label: 'نافق', icon: 'alert' },
  { key: 'kona', label: 'كونة', icon: 'sack' },
]

// الأرقام في الدفتر مكتوبة عربي، فبتتحول لرقم قبل أي حساب
const AR = '٠١٢٣٤٥٦٧٨٩'
const FA = '۰۱۲۳۴۵۶۷۸۹'
function num(v) {
  const s = String(v ?? '')
    .replace(/[٠-٩]/g, (x) => String(AR.indexOf(x)))
    .replace(/[۰-۹]/g, (x) => String(FA.indexOf(x)))
    .replace(/[,٬\s]/g, '')
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

// كل نوع: الخانات اللي بيطلبها، والوحدة اللي بيكتب بيها
const SPEC = {
  expense: { name: 'الجهة (اختياري)', item: 'البند', amount: true },
  store: { name: 'من عند مين', item: 'نوع العلف', qty: 'الكمية (لو معروفة)', units: ['شكارة', 'كجم', 'طن'], amount: true, credit: true },
  daily: { name: '', item: 'نوع العلف', qty: 'الكمية', units: ['كجم', 'شكارة'] },
  fuel: { name: 'الموتور (اختياري)', qty: 'اللترات (لو معروفة)', units: ['لتر'], amount: true },
  wage: { name: 'اسم العامل', item: 'ملاحظة (اختياري)', amount: true },
  fry: { name: 'المفرخ (اختياري)', item: 'نوع الزريعة', qty: 'العدد (لو معروف)', units: ['عدد'], amount: true },
  // السلفة مش مصروف: الفلوس لسه بتاعته، فبتروح في «اللي ليك» على اسم اللي خدها
  advance: { name: 'خدها مين؟', item: 'ملاحظة (اختياري)', amount: true },
  // النافق عدد بس، وقيمته بتتحسب من تكلفة الدورة نفسها
  death: { item: 'ملاحظة (اختياري)', qty: 'عدد السمك الميت', units: ['سمكة'] },
  // كونة: علف الزريعة في الحضانة. بيتغذى بنسبة من وزن السمك، وله بروتين وحجم حبيبة
  kona: { qty: 'الكمية (كجم)', units: ['كجم'], item: 'المرحلة (اختياري)' },
}

const label = (k) => (KINDS.find((x) => x.key === k) || {}).label || k

export default function Quick() {
  const { d, error, reload, setD } = useData()
  // النوع بيفضل زي ما هو: صفحة الدفتر بتتكتب على شكل مجموعات من نفس النوع
  const [kind, setKind] = useState(() => { try { return localStorage.getItem('ff_quick_kind') || 'expense' } catch { return 'expense' } })
  const [date, setDate] = useState(today())
  const [name, setName] = useState('')
  const [item, setItem] = useState('')
  const [qty, setQty] = useState('')
  const [unit, setUnit] = useState('')
  const [amount, setAmount] = useState('')
  const [credit, setCredit] = useState(false)
  const [pondId, setPondId] = useState('')
  // سطر الزريعة في الدفتر بيحمل نوعين ومبلغ واحد: بنقسم المبلغ على عدد كل نوع
  const [item2, setItem2] = useState('')
  // كونة: نسبة من وزن السمك، والبروتين، وحجم الحبيبة
  const [pct, setPct] = useState('')
  const [protein, setProtein] = useState('')
  const [pellet, setPellet] = useState('')
  const [qty2, setQty2] = useState('')
  const [busy, setBusy] = useState(false)
  const [lines, setLines] = useState([])
  const nameRef = useRef(null)
  const itemRef = useRef(null)
  const qtyRef = useRef(null)
  const amountRef = useRef(null)

  const spec = SPEC[kind]
  const units = spec.units || []
  useEffect(() => { setUnit((spec.units || [])[0] || '') }, [kind])
  useEffect(() => { try { localStorage.setItem('ff_quick_kind', kind) } catch { /* ignore */ } }, [kind])

  const running = (d?.cycles || []).filter((c) => c.status === 'running')
  const cycle = running.find((c) => String(c.pond_id) === String(pondId)) || running[0] || null

  const names = useMemo(() => {
    if (!d) return []
    if (kind === 'fuel') return (d.machines || []).map((m) => m.name)
    if (kind === 'wage') return (d.workers || []).filter((w) => w.active !== 0).map((w) => w.name)
    if (kind === 'advance') return [...(d.workers || []).map((w) => w.name), ...(d.suppliers || []).map((s) => s.name)]
    if (kind === 'store' || kind === 'fry') return (d.suppliers || []).map((s) => s.name)
    return []
  }, [d, kind])

  const items = useMemo(() => {
    if (kind === 'expense') return listNames('expense')
    if (kind === 'store' || kind === 'daily') return listNames('feed_type')
    if (kind === 'fry') return (d?.fishTypes || []).map((t) => (typeof t === 'string' ? t : t.name)).filter(Boolean)
    return []
  }, [d, kind])

  // اللي اتسجل النهاردة على نفس التاريخ: تأكيد إن السطور وصلت
  const savedToday = (d?.entries || []).filter((e) => e.date === date)

  const focusFirst = () => {
    const el = spec.name ? nameRef.current : (spec.item ? itemRef.current : (spec.qty ? qtyRef.current : amountRef.current))
    if (el) el.focus()
  }

  const clear = () => { setName(''); setItem(''); setQty(''); setAmount(''); setItem2(''); setQty2(''); setPct(''); setProtein(''); setPellet('') }

  const fail = (msg, which) => {
    showToast(msg, 'error')
    const el = { name: nameRef, item: itemRef, qty: qtyRef, amount: amountRef }[which]
    if (el?.current) el.current.focus()
  }

  // السطر بيتحفظ على طول في مكانه الصح: المصروف في السجل، العلف في المخزن،
  // الجاز على الموتور، الأجر على العامل، والزريعة على التسكين.
  const save = async (e) => {
    e?.preventDefault()
    if (busy || !d) return
    const amt = num(amount)
    const q = num(qty)
    const nm = name.trim()
    const it = item.trim()
    const cycleId = cycle?.id ?? (await pickRunningCycle(d))
    if (!cycleId) return
    let line = null
    setBusy(true)
    try {
      if (kind === 'expense') {
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        const title = it && nm ? `${it} — ${nm}` : (it || nm || 'مصروف')
        const r = await addEntry({ kind: 'expense', category: it || 'مصروف', title, amount: amt, entry_date: date, cycle_id: cycleId })
        line = { text: title, amount: amt, undo: () => deleteEntry(r.entry_id) }
      } else if (kind === 'store') {
        if (!(q > 0)) {
          // الدفتر كتير بيكتب «علف» والمبلغ بس، من غير وزن. الفلوس بتتسجل على الدورة
          // كعلف، والكيلو يتحسب لما يتوزن — أحسن من إن السطر ما يتسجلش خالص.
          if (!(amt > 0)) { setBusy(false); return fail('اكتب الكمية أو المبلغ', 'qty') }
          const title = `علف ${it || ''}${nm ? ` — ${nm}` : ''}`.replace(/\s+/g, ' ').trim()
          const r = await addEntry({ kind: 'feed', category: it || 'علف', title, amount: amt, entry_date: date, cycle_id: cycleId, party: nm || null })
          line = { text: `${title} · الوزن مش متسجل`, amount: amt, undo: () => deleteEntry(r.entry_id) }
        } else {
          const sacks = unit === 'شكارة' ? q : 0
          const kg = unit === 'شكارة' ? q * SACK_KG : (unit === 'طن' ? q * 1000 : q)
          const r = await addFeedMove({ kind: 'in', feed_kind: 'feed', feed: it || 'علف', sacks, sack_kg: SACK_KG, kg, price: amt, credit, who: nm, date })
          line = { text: `${it || 'علف'} ${one(kg)} كجم${nm ? ` · ${nm}` : ''}`, amount: amt, undo: () => deleteFeedMove(r.move_id) }
        }
      } else if (kind === 'daily') {
        // يوم من غير علف خالص (صيام) بيتسجل بصفر كيلو: اليوم موجود، والكيلو صفر
        if (!(q > 0)) {
          const title = 'يوم صيام — مفيش علف'
          const r = await addEntry({ kind: 'feed', feed_kind: 'feed', category: it || 'علف', title, amount: 0, kg: 0, fasting: 1, note: it || null, entry_date: date, cycle_id: cycleId })
          line = { text: title, amount: 0, undo: () => deleteEntry(r.entry_id) }
        } else {
          const kg = unit === 'شكارة' ? q * SACK_KG : q
          const title = `${it || 'علف'} ${one(kg)} كجم`
          const r = await addEntry({ kind: 'feed', feed_kind: 'feed', category: it || 'علف', title, amount: 0, kg, qty: q, unit, sack_kg: unit === 'شكارة' ? SACK_KG : null, entry_date: date, cycle_id: cycleId })
          line = { text: title, amount: 0, undo: () => deleteEntry(r.entry_id) }
        }
      } else if (kind === 'fuel') {
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        const machine = q > 0 ? (d.machines || []).find((m) => m.name === nm) : null
        if (machine) {
          const r = await addFuel({ machine_id: machine.id, liters: q, price_per_liter: Math.round((amt / q) * 100) / 100, entry_date: date })
          line = { text: `جاز ${one(q)} لتر · ${machine.name}`, amount: amt, undo: () => deleteFuel(r.fuel_id) }
        } else {
          const title = q > 0 ? `سولار ${one(q)} لتر${nm ? ` — ${nm}` : ''}` : `سولار${nm ? ` — ${nm}` : ''}`
          const r = await addEntry({ kind: 'expense', category: 'سولار', title, amount: amt, kg: q, entry_date: date, cycle_id: cycleId })
          line = { text: title, amount: amt, undo: () => deleteEntry(r.entry_id) }
        }
      } else if (kind === 'wage') {
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        const w = (d.workers || []).find((x) => x.name === nm && x.active !== 0)
        if (w) {
          const r = await payWorker(w.id, { amount: amt, entry_date: date, note: it || null })
          line = { text: `أجر ${w.name}${it ? ` · ${it}` : ''}`, amount: amt, undo: () => deleteEntry(r.entry_id) }
        } else {
          // «المرتب» أو «أجور» من غير اسم: الفلوس بتتسجل، والاسم يتكتب لما يتعرف
          const title = nm ? `أجر ${nm}${it ? ` · ${it}` : ''}` : (it || 'أجر')
          const r = await addEntry({ kind: 'expense', category: 'أجور', title, amount: amt, entry_date: date, cycle_id: cycleId })
          line = { text: title, amount: amt, undo: () => deleteEntry(r.entry_id) }
        }
      } else if (kind === 'kona') {
        if (!(q > 0)) { setBusy(false); return fail('اكتب كمية الكونة', 'qty') }
        const title = `كونة ${one(q)} كجم`
        const r = await addEntry({
          kind: 'feed', feed_kind: 'kona', category: 'كونة', title, amount: 0, kg: q,
          feed_stage: it || 'حضانة',
          protein_pct: num(protein) > 0 ? num(protein) : null,
          pellet_mm: num(pellet) > 0 ? num(pellet) : null,
          entry_date: date, cycle_id: cycleId,
        })
        line = { text: `${title}${num(protein) ? ` · بروتين ${one(num(protein))}%` : ''}${num(pellet) ? ` · حبيبة ${one(num(pellet))} مم` : ''}`, amount: 0, undo: () => deleteEntry(r.entry_id) }
      } else if (kind === 'death') {
        if (!(q > 0)) { setBusy(false); return fail('اكتب عدد النافق', 'qty') }
        const title = `نافق ${q.toLocaleString('en-US')} سمكة`
        const r = await addEntry({ kind: 'death', category: 'نافق', title, amount: 0, fish_count: q, unit: 'سمكة', qty: q, note: it || null, entry_date: date, cycle_id: cycleId })
        line = { text: title, amount: 0, undo: () => deleteEntry(r.entry_id) }
      } else if (kind === 'advance') {
        if (!nm) { setBusy(false); return fail('اكتب اسم اللي خد السلفة', 'name') }
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        // العامل اللي واخدها على حساب مرتبه: بتتكتب في الملاحظة عشان تتخصم بعدين
        const isWorker = (d.workers || []).some((w) => w.name === nm)
        const note = ['سلفة', it || null, isWorker ? 'على حساب المرتب' : null].filter(Boolean).join(' · ')
        // مش مربوطة بدورة: السلفة فلوس لسه في إيد حد، مش تكلفة على دورة
        const r = await addDue('receivables', { who: nm, amount: amt, note })
        line = {
          text: `سلفة لـ ${nm}${isWorker ? ' · على حساب المرتب' : ''}${it ? ` · ${it}` : ''}`,
          amount: amt,
          undo: () => deleteDue('receivables', r.id),
        }
      } else if (kind === 'fry') {
        const it2 = item2.trim()
        const q2 = num(qty2)
        if (!it) { setBusy(false); return fail('اكتب نوع الزريعة', 'item') }
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        if (!cycle) { setBusy(false); return showToast('الزريعة بتتسجل جوه دورة شغالة، ومفيش دورة شغالة دلوقتي', 'error') }
        // الدفتر بيكتب «زريعة بوري وطوبار» والمبلغ، والعدد بيتكتب وقت التسكين.
        // المبلغ بيتسجل على الدورة كزريعة من غير ما نخترع عدد، والتسكين بيفضل للعدد.
        if (!(q > 0)) {
          const title = `زريعة ${it}${it2 ? ` و${it2}` : ''}`
          const r = await addEntry({ kind: 'stock', category: 'زريعة', title, amount: amt, entry_date: date, cycle_id: cycleId, species: it })
          line = { text: `${title} · العدد مش متسجل`, amount: amt, undo: () => deleteEntry(r.entry_id) }
        } else {
        if (it2 && !(q2 > 0)) { setBusy(false); return fail('اكتب عدد النوع التاني', 'qty2') }
        // المبلغ واحد في السطر، فبيتقسم على الأنواع بعدد السمك: النوع اللي عدده أكبر
        // بياخد حصة أكبر. ده اللي بيخلي سطر «بوري وجوڤار بمبلغ واحد» يدخل من غير اختراع سعر.
        const totalCount = q + (it2 ? q2 : 0)
        const lots = [{ species: it, count: q }, ...(it2 ? [{ species: it2, count: q2 }] : [])]
        const ids = []
        const parts = []
        for (const l of lots) {
          const share = Math.round((amt * l.count / totalCount) * 100) / 100
          const perThousand = Math.round((share / l.count) * 1000 * 100) / 100
          const r = await addLot({ pond_id: cycle.pond_id, cycle_id: cycle.id, species: l.species, fish_count: l.count, unit_price: perThousand, supplier: nm || null, lot_date: date })
          if (r?.lot_id) ids.push(r.lot_id)
          parts.push(`${l.species} ${l.count.toLocaleString('en-US')} · ${money(share)} جنيه`)
        }
        line = {
          text: parts.join(' + '),
          amount: amt,
          undo: async () => { for (const id of ids) await deleteLot(id) },
        }
        }
      }
      if (line) {
        setLines((ls) => [{ id: `${Date.now()}-${ls.length}`, kind, text: line.text, amount: line.amount, undo: line.undo }, ...ls])
        clear()
        showToast(line.amount ? `${label(kind)} اتسجل · ${money(line.amount)} جنيه` : `${label(kind)} اتسجل`)
        focusFirst()
        try { setD(await bootstrap({ force: true })) } catch { /* الشاشة بتكمل باللي معاها */ }
      }
    } catch (err) {
      showToast(err?.message || 'مش قادر أسجل السطر', 'error')
    }
    setBusy(false)
  }

  const undo = async (line) => {
    const ok = await askConfirm(`هيتشال السطر: ${line.text}${line.amount ? ` · ${money(line.amount)} جنيه` : ''}`, { title: 'ارجع عن السطر', danger: true, confirmLabel: 'امسح' })
    if (!ok) return
    try {
      await line.undo()
      setLines((ls) => ls.filter((l) => l.id !== line.id))
      showToast('اتشال')
      try { setD(await bootstrap({ force: true })) } catch { /* ignore */ }
    } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  if (error) {
    return (
      <div className="px-[13px] py-6">
        <Card className="p-4">
          <p className="text-[0.8333rem] font-semibold text-ink-2">{error}</p>
          <button type="button" onClick={() => reload()} className="mt-3 min-h-11 w-full rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">جرّب تاني</button>
        </Card>
      </div>
    )
  }
  if (!d) return <p className="px-[13px] py-6 text-[0.8333rem] font-semibold text-ink-3">بيتحمّل…</p>

  const sessionTotal = lines.reduce((s, l) => s + l.amount, 0)
  const dayTotal = savedToday.reduce((s, e) => s + (Number(e.amount) || 0), 0)
  // السطر بيعرض نتيجته قبل الحفظ: الغلطة في الشكارة أو الطن تبان هنا مش بعدين
  const q = num(qty)
  const biomassKg = cycle && cycle.stockedCount > 0 && cycle.avgWeightG > 0 ? (cycle.stockedCount * cycle.avgWeightG) / 1000 : null
  const konaHint = kind === 'kona' && num(pct) > 0 && biomassKg
    ? `${one(biomassKg)} كجم سمك في الحوض × ${one(num(pct))}% = ${one(biomassKg * num(pct) / 100)} كجم كونة في اليوم`
    : ''
  const preview = kind === 'store' && q > 0
    ? `${one(unit === 'شكارة' ? q * SACK_KG : unit === 'طن' ? q * 1000 : q)} كجم${num(amount) > 0 ? ` · ${money(num(amount))} جنيه` : ''}`
    : (kind === 'fry' && q > 0 && num(amount) > 0
      ? (() => {
        const q2n = num(qty2)
        const it2 = item2.trim()
        const tot = q + (it2 ? q2n : 0)
        const rows = [{ n: item.trim() || 'النوع الأول', c: q }, ...(it2 ? [{ n: it2, c: q2n }] : [])]
        if (!tot) return ''
        return rows.map((r) => `${r.n} ${money(Math.round((num(amount) * r.c / tot) * 100) / 100)} جنيه`).join(' + ') + ` · الإجمالي ${money(num(amount))}`
      })()
      : (konaHint || ''))

  return (
    <div className="px-[13px] pb-6 pt-3">
      <form onSubmit={save}>
        <Card className="p-3.5">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor="q-date" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">تاريخ الصفحة</label>
              <input id="q-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
            </div>
            <div className="pb-1.5 text-end">
              <p className="text-[0.7778rem] font-semibold text-ink-3">كتبت دلوقتي</p>
              <p className="text-[1rem] font-extrabold"><Num>{money(sessionTotal)}</Num> <span className="text-[0.8em] font-semibold opacity-70">جنيه</span></p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {KINDS.map((k) => (
              <button key={k.key} type="button" onClick={() => setKind(k.key)}
                className={`flex min-h-11 items-center justify-center gap-1 rounded-xl border px-1 text-[0.7778rem] font-extrabold ${kind === k.key ? 'border-green bg-green-soft text-green' : 'border-line bg-paper text-ink-2'}`}>
                <Icon name={k.icon} size={13} /> {k.label}
              </button>
            ))}
          </div>

          <div className="mt-3 grid gap-2">
            {spec.name ? (
              <div>
                <label htmlFor="q-name" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">{spec.name}</label>
                <input id="q-name" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)}
                  list={names.length ? 'q-names' : undefined} className={INPUT} enterKeyHint="next" autoComplete="off" />
                {names.length ? <datalist id="q-names">{names.map((n) => <option key={n} value={n} />)}</datalist> : null}
              </div>
            ) : null}

            {spec.item ? (
              <div>
                <label htmlFor="q-item" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">{spec.item}</label>
                <input id="q-item" ref={itemRef} value={item} onChange={(e) => setItem(e.target.value)}
                  list={items.length ? 'q-items' : undefined} className={INPUT} enterKeyHint="next" autoComplete="off" />
                {items.length ? <datalist id="q-items">{items.map((n) => <option key={n} value={n} />)}</datalist> : null}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              {spec.qty ? (
                <div>
                  <label htmlFor="q-qty" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">{spec.qty}</label>
                  <input id="q-qty" ref={qtyRef} value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className={INPUT} enterKeyHint="next" autoComplete="off" />
                </div>
              ) : null}
              {units.length ? (
                <div>
                  <label className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">الوحدة</label>
                  <div className="flex gap-1">
                    {units.map((u) => (
                      <button key={u} type="button" onClick={() => setUnit(u)}
                        className={`min-h-11 flex-1 rounded-xl border text-[0.7778rem] font-extrabold ${unit === u ? 'border-green bg-green-soft text-green' : 'border-line bg-paper text-ink-2'}`}>{u}</button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {spec.amount ? (
              <div>
                <label htmlFor="q-amt" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">المبلغ (جنيه)</label>
                <input id="q-amt" ref={amountRef} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={INPUT} enterKeyHint="done" autoComplete="off" />
              </div>
            ) : null}

            {spec.credit ? (
              <label className="flex items-center gap-2 text-[0.7778rem] font-bold text-ink-2">
                <input type="checkbox" checked={credit} onChange={(e) => setCredit(e.target.checked)} className="h-4 w-4" />
                عليها حساب (ما دفعتش)
              </label>
            ) : null}

            {kind === 'fry' ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="q-item2" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">نوع تاني (اختياري)</label>
                  <input id="q-item2" value={item2} onChange={(e) => setItem2(e.target.value)} list={items.length ? 'q-items' : undefined} className={INPUT} autoComplete="off" />
                </div>
                <div>
                  <label htmlFor="q-qty2" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">عدده</label>
                  <input id="q-qty2" value={qty2} onChange={(e) => setQty2(e.target.value)} inputMode="decimal" className={INPUT} autoComplete="off" />
                </div>
              </div>
            ) : null}

            {kind === 'kona' ? (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="q-pct" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">من وزن السمك %</label>
                  <input id="q-pct" value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" className={INPUT} autoComplete="off" />
                </div>
                <div>
                  <label htmlFor="q-protein" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">بروتين %</label>
                  <input id="q-protein" value={protein} onChange={(e) => setProtein(e.target.value)} inputMode="decimal" className={INPUT} autoComplete="off" />
                </div>
                <div>
                  <label htmlFor="q-pellet" className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">حبيبة (مم)</label>
                  <input id="q-pellet" value={pellet} onChange={(e) => setPellet(e.target.value)} inputMode="decimal" className={INPUT} autoComplete="off" />
                </div>
              </div>
            ) : null}

            {kind === 'fry' && running.length > 1 ? (
              <div>
                <label className="mb-1 block text-[0.7778rem] font-extrabold text-ink-3">على أنهي حوض؟</label>
                <select value={pondId} onChange={(e) => setPondId(e.target.value)} className={INPUT}>
                  {running.map((c) => <option key={c.id} value={String(c.pond_id)}>{c.pondName} · {c.name}</option>)}
                </select>
              </div>
            ) : null}
          </div>

          {preview ? <p className="mt-2 rounded-xl bg-paper-2 px-2.5 py-2 text-[0.7778rem] font-semibold text-ink-2">{preview}</p> : null}

          <button type="submit" disabled={busy}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-deep text-[1rem] font-extrabold text-white disabled:opacity-60">
            <Icon name="plus" size={16} /> {busy ? '…' : 'ضيف السطر'}
          </button>
          <p className="mt-1.5 text-center text-[0.7778rem] font-semibold text-ink-3">النوع والتاريخ بيفضلوا زي ما هما للسطر اللي بعده.</p>
        </Card>
      </form>

      {lines.length ? (
        <>
          <SectionHead title="اللي كتبته دلوقتي" note={`${countedText(lines.length, NOUN.entry)}`} />
          <div className="grid gap-1.5">
            {lines.map((l) => (
              <Card key={l.id} className="flex items-center gap-2 p-2.5">
                <span className="rounded-lg bg-green-soft px-2 py-1 text-[0.7rem] font-extrabold text-green">{label(l.kind)}</span>
                <span className="min-w-0 flex-1 truncate text-[0.8333rem] font-bold">{l.text}</span>
                {l.amount ? <span className="shrink-0 text-[0.8333rem] font-extrabold"><Num>{money(l.amount)}</Num></span> : null}
                <button type="button" onClick={() => undo(l)} aria-label="امسح السطر"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-clay"><Icon name="x" size={13} /></button>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      <SectionHead title="اللي في السجل على التاريخ ده" note={savedToday.length ? `${countedText(savedToday.length, NOUN.entry)} · ${money(dayTotal)} جنيه` : 'مفيش حاجة متسجلة'} />
      <Card className="p-3.5">
        <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">
          {savedToday.length
            ? <>دول الحركات اللي دخلت السجل على <DateLine d={date} />. العلف للمخزن والجاز والأجور والزريعة مكانهم شاشاتهم، والسلفة مكانها «اللي ليك».</>
            : <>لسه مفيش حركة في السجل على <DateLine d={date} />. لو ضفت سطر وملقيتوش هنا، يبقى ما اتحفظش.</>}
        </p>
      </Card>
    </div>
  )
}

function DateLine({ d }) {
  return <span className="font-extrabold">{arDate(d)}</span>
}
