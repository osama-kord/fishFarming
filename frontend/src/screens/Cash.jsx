import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Money as MoneyText, money, arDate, Counted, countedText, NOUN } from '../lib/format'
import { addPayment, deletePayment, addHandover, deleteHandover, renameCashHand, bootstrap } from '../lib/api'
import { useData } from '../lib/useData'
import ReceiptOverlay, { METHOD_LABEL } from '../components/Receipt'

// الفلوس في الإيد: السؤال اللي بيوجع صاحب المزرعة مش "كام قبضت"، هو "الفلوس فين وديت مين".
// عشان كده كل دفعة ليها مستلم بالاسم، والتسليم بين الأشخاص سجل لوحده،
// واللي في إيد أي حد = اللي وصل له − اللي سلّمه.

const today = () => new Date().toISOString().slice(0, 10)

export default function Cash() {
  const { d, error, reload, setD } = useData()
  const [receipt, setReceipt] = useState(null)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const payments = d.payments || []
  const handovers = d.handovers || []
  const hands = d.cashHands || []
  const ownerName = d.me?.display_name || d.me?.name || d.me?.username || 'صاحب المزرعة'
  const workerNames = (d.workers || []).map((w) => w.name).filter(Boolean)

  // مفيش useMemo بعد الـ return: الشاشة بتقع لو عدد الهوكس اتغير بين الرسمتين
  const people = Array.from(new Set([ownerName, ...workerNames, ...hands.map((h) => h.name)])).filter(Boolean)

  const peopleOpts = people.map((n) => ({ value: n, label: n }))
  const recvOpts = [...peopleOpts, { value: '__other__', label: 'اسم مش في القائمة' }]

  const save = async (fresh) => { const f = fresh ? await bootstrap({ force: true }) : null; if (f) setD(f) }

  const newPayment = async () => {
    const r = await openSheet({
      title: 'سجّل دفعة',
      fields: [
        { name: 'payer', label: 'مين اللي دفع', type: 'text', required: true, placeholder: 'اسم اللي دفع' },
        { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true },
        { name: 'received_by', label: 'مين اللي استلم', type: 'select', options: recvOpts, defaultValue: ownerName, required: true },
        { name: 'received_by_other', label: 'لو مش في القائمة: اسم اللي استلم', type: 'text' },
        { name: 'method', label: 'طريقة الدفع', type: 'select', options: Object.entries(METHOD_LABEL).map(([value, label]) => ({ value, label })), defaultValue: 'cash' },
        { name: 'paid_on', label: 'التاريخ', type: 'date', defaultValue: today() },
        { name: 'receivable_id', label: 'على حساب مفتوح؟', type: 'select', options: [{ value: '', label: 'مفيش' }, ...(d.receivables || []).map((x) => ({ value: String(x.id), label: `${x.who} — باقي ${money(x.amount)}` }))], defaultValue: '' },
        { name: 'note', label: 'ملاحظة', type: 'text' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        const receivedBy = (v.received_by === '__other__' ? (v.received_by_other || '').trim() : v.received_by) || ''
        if (!receivedBy) throw new Error('اكتب اسم اللي استلم')
        await addPayment({
          payer: v.payer, amount: +v.amount, received_by: receivedBy, method: v.method,
          paid_on: v.paid_on, receivable_id: v.receivable_id ? +v.receivable_id : null, note: v.note || '',
        })
        return v
      },
    })
    if (r) { showToast('اتسجّلت الدفعة'); await save(true) }
  }

  const newHandover = async () => {
    const r = await openSheet({
      title: 'سلّم فلوس',
      fields: [
        { name: 'from_person', label: 'مين سلّم', type: 'select', options: peopleOpts, defaultValue: workerNames[0] || ownerName, required: true },
        { name: 'to_person', label: 'مين استلم', type: 'select', options: peopleOpts, defaultValue: ownerName, required: true },
        { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true },
        { name: 'on_date', label: 'التاريخ', type: 'date', defaultValue: today() },
        { name: 'note', label: 'ملاحظة', type: 'text' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await addHandover({ from_person: v.from_person, to_person: v.to_person, amount: +v.amount, on_date: v.on_date, note: v.note || '' })
        return v
      },
    })
    if (r) { showToast('اتسجّل التسليم'); await save(true) }
  }

  const removePayment = async (p) => {
    if (!(await askConfirm(`هتمسح دفعة ${money(p.amount)} جنيه من ${p.payer}؟`, { danger: true, confirmLabel: 'امسح' }))) return
    await deletePayment(p.id)
    showToast('اتمسحت الدفعة')
    await save(true)
  }

  // تصحيح اسم خزنة: بننقل كل حركات الاسم الغلط للاسم الصح (دمج)، والأرصدة تتجمع.
  // بنقول له قبل التأكيد كام حركة وكام جنيه هيتنقلوا، ومفيش حركة بتتمسح.
  const renameHand = async (h) => {
    const others = hands.filter((x) => x.name !== h.name).map((x) => x.name)
    const r = await openSheet({
      title: `اسم «${h.name}»`,
      description: 'لو الاسم مكتوب غلط، اكتب الصح هنا. كل دفعاته وتحويلاته هتتنقل للاسم الصح، والفلوس بتتجمع في إيد واحدة.',
      submitLabel: 'كمّل',
      fields: [
        { name: 'to', label: 'الاسم الصح', required: true, defaultValue: h.name, hint: others.length ? `أسماء موجودة: ${others.join(' · ')}` : 'اكتب الاسم الصح زي ما بيتكتب في الدفعات' },
      ],
      onSubmit: async (v) => v,
    })
    if (!r) return
    const to = String(r.to || '').trim()
    if (!to) { showToast('اكتب الاسم الصح', 'error'); return }
    if (to === h.name) { showToast('الاسم زي ما هو، مفيش حاجة اتغيرت'); return }
    let pv = null
    try { pv = await renameCashHand({ from: h.name, to, preview: true }) } catch (e) { showToast(e?.message || 'مش قادر أقرا حركات الاسم ده', 'error'); return }
    const pvv = (pv && pv.preview) || { moves: 0, amount: 0 }
    const ok = await askConfirm(
      `هننقل ${countedText(pvv.moves || 0, NOUN.entry)} بإجمالي ${money(pvv.amount || 0)} جنيه من «${h.name}» لـ«${to}». مفيش حركة هتتمسح.`,
      { confirmLabel: 'غيّر الاسم' },
    )
    if (!ok) return
    try {
      await renameCashHand({ from: h.name, to })
      showToast('اتغيّر الاسم')
      const fresh = await bootstrap({ force: true })
      setD(fresh)
    } catch (e) { showToast(e?.message || 'مش قادر أغيّر الاسم', 'error') }
  }

  const removeHandover = async (h) => {
    if (!(await askConfirm(`هتمسح تسليم ${money(h.amount)} جنيه من ${h.from} لـ ${h.to}؟`, { danger: true, confirmLabel: 'امسح' }))) return
    await deleteHandover(h.id)
    showToast('اتمسح التسليم')
    await save(true)
  }

  return (
    <div>
      <SectionHead title="الفلوس في الإيد" note="مين شايل كام" />

      {hands.length === 0 ? (
        <div className="px-5">
          <EmptyState icon="wallet" title="مفيش فلوس متسجّلة" line="سجّل أول دفعة، وحدد مين استلمها." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 px-5">
          {hands.map((h) => (
            <Card key={h.name} className="p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[0.8333rem] font-extrabold">{h.name}</span>
                <span className={`text-[1.2222rem] font-extrabold ${h.inHand < 0 ? 'text-clay' : ''}`}>
                  <MoneyText value={h.inHand} />
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.7778rem] font-semibold text-ink-3">
                {h.received > 0 && <span>استلم {money(h.received)}</span>}
                {h.taken > 0 && <span>حد سلّمه {money(h.taken)}</span>}
                {h.handedOver > 0 && <span>سلّم {money(h.handedOver)}</span>}
                {h.paid > 0 && <span>دفع لموردين {money(h.paid)}</span>}
              </div>
              <button type="button" onClick={() => renameHand(h)}
                className="mt-2 flex min-h-9 w-full items-center justify-center rounded-lg border border-line text-[0.7778rem] font-bold text-ink-2">
                الاسم مكتوب غلط؟ غيّره
              </button>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 ff-grid2 gap-2 px-5">
        <button type="button" onClick={newPayment}
          className="min-h-11 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">سجّل دفعة</button>
        <button type="button" onClick={newHandover}
          className="min-h-11 rounded-xl border border-line bg-surface text-[0.8333rem] font-extrabold text-ink-2">سلّم فلوس</button>
      </div>

      <SectionHead title="آخر الدفعات" note={<Counted n={payments.length} forms={NOUN.payment} />} />
      {payments.length === 0 ? (
        <div className="px-5"><EmptyState icon="receipt" title="مفيش دفعات" line="كل قبض بيتسجل بمستلم ووصل." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-2 px-5">
          {payments.slice(0, 20).map((p) => (
            <Card key={p.id} className="p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-[0.8333rem] font-extrabold">{p.payer}</span>
                <span className="text-[1rem] font-extrabold"><MoneyText value={p.amount} /></span>
              </div>
              <div className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
                {arDate(p.date)} · {METHOD_LABEL[p.method] || 'نقدي'} · استلمها {p.receivedBy}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" onClick={() => setReceipt({ kind: 'payment', ...p })}
                  className="flex min-h-9 items-center gap-1 rounded-lg border border-line px-2.5 text-[0.7778rem] font-extrabold text-ink-2">
                  <Icon name="receipt" className="h-3.5 w-3.5" /> الوصل
                </button>
                <button type="button" onClick={() => removePayment(p)}
                  className="min-h-9 rounded-lg border border-line px-2.5 text-[0.7778rem] font-extrabold text-clay">امسح</button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <SectionHead title="التسليمات" note={<Counted n={handovers.length} forms={NOUN.handover} />} />
      {handovers.length === 0 ? (
        <div className="px-5"><EmptyState icon="handshake" title="مفيش تسليم" line="لما حد يسلّم فلوس لحد، سجّلها هنا." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-2 px-5">
          {handovers.slice(0, 20).map((h) => (
            <Card key={h.id} className="p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-[0.8333rem] font-extrabold">{h.from} ← {h.to}</span>
                <span className="text-[1rem] font-extrabold"><MoneyText value={h.amount} /></span>
              </div>
              <div className="mt-1 text-[0.7778rem] font-semibold text-ink-3">{arDate(h.date)}</div>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" onClick={() => setReceipt({ kind: 'handover', ...h })}
                  className="flex min-h-9 items-center gap-1 rounded-lg border border-line px-2.5 text-[0.7778rem] font-extrabold text-ink-2">
                  <Icon name="receipt" className="h-3.5 w-3.5" /> الوصل
                </button>
                <button type="button" onClick={() => removeHandover(h)}
                  className="min-h-9 rounded-lg border border-line px-2.5 text-[0.7778rem] font-extrabold text-clay">امسح</button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="h-4" />
      {receipt && <ReceiptOverlay doc={receipt} farm={d.farm} onClose={() => setReceipt(null)} />}
    </div>
  )
}
