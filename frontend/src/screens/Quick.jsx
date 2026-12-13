import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, showToast, askConfirm } from '../components/ui'
import { Num, money, one, today, arDate, NOUN, countedText } from '../lib/format'
import { useData } from '../lib/useData'
import {
  addEntry, deleteEntry, addFeedMove, deleteFeedMove, addFuel, deleteFuel,
  payWorker, addLot, deleteLot, activeCycleId, listNames, bootstrap,
} from '../lib/api'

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
  store: { name: 'من عند مين', item: 'نوع العلف', qty: 'الكمية', units: ['شكارة', 'كجم', 'طن'], amount: true, credit: true },
  daily: { name: '', item: 'نوع العلف', qty: 'الكمية', units: ['كجم', 'شكارة'] },
  fuel: { name: 'الموتور (اختياري)', qty: 'اللترات', units: ['لتر'], amount: true },
  wage: { name: 'اسم العامل', item: 'ملاحظة (اختياري)', amount: true },
  fry: { name: 'المفرخ (اختياري)', item: 'نوع الزريعة', qty: 'العدد', units: ['عدد'], amount: true },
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

  const clear = () => { setName(''); setItem(''); setQty(''); setAmount('') }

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
    const cycleId = cycle?.id ?? activeCycleId(d)
    let line = null
    setBusy(true)
    try {
      if (kind === 'expense') {
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        const title = it && nm ? `${it} — ${nm}` : (it || nm || 'مصروف')
        const r = await addEntry({ kind: 'expense', category: it || 'مصروف', title, amount: amt, entry_date: date, cycle_id: cycleId })
        line = { text: title, amount: amt, undo: () => deleteEntry(r.entry_id) }
      } else if (kind === 'store') {
        if (!(q > 0)) { setBusy(false); return fail('اكتب الكمية', 'qty') }
        const sacks = unit === 'شكارة' ? q : 0
        const kg = unit === 'شكارة' ? q * SACK_KG : (unit === 'طن' ? q * 1000 : q)
        const r = await addFeedMove({ kind: 'in', feed_kind: 'feed', feed: it || 'علف', sacks, sack_kg: SACK_KG, kg, price: amt, credit, who: nm, date })
        line = { text: `${it || 'علف'} ${one(kg)} كجم${nm ? ` · ${nm}` : ''}`, amount: amt, undo: () => deleteFeedMove(r.move_id) }
      } else if (kind === 'daily') {
        if (!(q > 0)) { setBusy(false); return fail('اكتب الكمية', 'qty') }
        const kg = unit === 'شكارة' ? q * SACK_KG : q
        const title = `${it || 'علف'} ${one(kg)} كجم`
        const r = await addEntry({ kind: 'feed', feed_kind: 'feed', category: it || 'علف', title, amount: 0, kg, qty: q, unit, sack_kg: unit === 'شكارة' ? SACK_KG : null, entry_date: date, cycle_id: cycleId })
        line = { text: title, amount: 0, undo: () => deleteEntry(r.entry_id) }
      } else if (kind === 'fuel') {
        if (!(q > 0)) { setBusy(false); return fail('اكتب اللترات', 'qty') }
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        const machine = (d.machines || []).find((m) => m.name === nm)
        if (machine) {
          const r = await addFuel({ machine_id: machine.id, liters: q, price_per_liter: Math.round((amt / q) * 100) / 100, entry_date: date })
          line = { text: `جاز ${one(q)} لتر · ${machine.name}`, amount: amt, undo: () => deleteFuel(r.fuel_id) }
        } else {
          const title = `سولار ${one(q)} لتر${nm ? ` — ${nm}` : ''}`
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
          if (!nm) { setBusy(false); return fail('اكتب اسم اللي خد الفلوس', 'name') }
          const title = `أجر ${nm}${it ? ` · ${it}` : ''}`
          const r = await addEntry({ kind: 'expense', category: 'أجور', title, amount: amt, entry_date: date, cycle_id: cycleId })
          line = { text: title, amount: amt, undo: () => deleteEntry(r.entry_id) }
        }
      } else if (kind === 'fry') {
        if (!it) { setBusy(false); return fail('اكتب نوع الزريعة', 'item') }
        if (!(q > 0)) { setBusy(false); return fail('اكتب عدد الإصبعية', 'qty') }
        if (!(amt > 0)) { setBusy(false); return fail('اكتب المبلغ', 'amount') }
        if (!cycle) { setBusy(false); return showToast('الزريعة بتتسجل جوه دورة شغالة، ومفيش دورة شغالة دلوقتي', 'error') }
        const perThousand = Math.round((amt / q) * 1000 * 100) / 100
        const r = await addLot({ pond_id: cycle.pond_id, cycle_id: cycle.id, species: it, fish_count: q, unit_price: perThousand, supplier: nm || null, lot_date: date })
        line = { text: `زريعة ${it} ${q.toLocaleString('en-US')} · ${money(perThousand)} للألف`, amount: amt, undo: () => deleteLot(r.lot_id) }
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
  const preview = kind === 'store' && q > 0
    ? `${one(unit === 'شكارة' ? q * SACK_KG : unit === 'طن' ? q * 1000 : q)} كجم${num(amount) > 0 ? ` · ${money(num(amount))} جنيه` : ''}`
    : (kind === 'fry' && q > 0 && num(amount) > 0 ? `${money(Math.round((num(amount) / q) * 1000 * 100) / 100)} جنيه للألف` : '')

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
            ? <>دول الحركات اللي دخلت السجل على <DateLine d={date} />. العلف للمخزن والجاز والأجور والزريعة مكانهم شاشاتهم، وكلهم بيدخلوا حسابات الدورة زي بعض.</>
            : <>لسه مفيش حركة في السجل على <DateLine d={date} />. لو ضفت سطر وملقيتوش هنا، يبقى ما اتحفظش.</>}
        </p>
      </Card>
    </div>
  )
}

function DateLine({ d }) {
  return <span className="font-extrabold">{arDate(d)}</span>
}
