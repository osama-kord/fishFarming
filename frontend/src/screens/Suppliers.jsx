import { useState } from 'react'
import { Card, SectionHead, EmptyState, LoadState, showToast, askConfirm, openSheet } from '../components/ui'
import { addSupplier, updateSupplier, deleteSupplier } from '../lib/api'
import { Money as MoneyText, money, arDate, Counted, NOUN, countedText } from '../lib/format'
import { useData } from '../lib/useData'

// الموردين: لكل مورد رصيد واحد بدل صفوف ديون متفرقة.
// الرصيد هو اللي عليه من ديون مفتوحة، وتحت كل مورد الديون اللي كوّنته والنقلات اللي جت منه.
export default function Suppliers({ onTab }) {
  const { d, error, reload } = useData()
  const [open, setOpen] = useState(null)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const rows = d.suppliers || []
  const total = rows.reduce((s, x) => s + Number(x.balance || 0), 0)

  // تصحيح اسم مورد: الاسم هو المفتاح، فالتعديل بيمشي على الديون والنقلات كمان
  const renameSupplier = async (sup) => {
    const r = await openSheet({
      title: `اسم المورد: ${sup.name}`,
      description: 'تصحيح الاسم بيمشي على ديونه ونقلاته كمان، عشان ما يفضلش صف تاني بالاسم القديم.',
      submitLabel: 'احفظ',
      fields: [{ name: 'name', label: 'الاسم', required: true, defaultValue: sup.name }],
      onSubmit: async (v) => v,
    })
    if (!r) return
    const name = String(r.name || '').trim()
    if (!name || name === sup.name) return
    try { await updateSupplier(sup.id, name); showToast('اتغيّر اسم المورد'); await reload() }
    catch (e) { showToast(e?.message || 'مش قادر أغيّر الاسم', 'error') }
  }

  const newSupplier = async () => {
    const r = await openSheet({
      title: 'ضيف مورد',
      description: 'المورد اللي بتتعامل معاه. أول نقلة أو دين باسمه بيتربط بيه لوحده.',
      submitLabel: 'ضيف',
      fields: [{ name: 'name', label: 'اسم المورد', required: true, placeholder: 'اسم التاجر أو الشركة' }],
      onSubmit: async (v) => v,
    })
    if (!r) return
    const name = String(r.name || '').trim()
    if (!name) return
    try { await addSupplier(name); showToast('اتضاف المورد'); await reload() }
    catch (e) { showToast(e?.message || 'مش قادر أضيف المورد', 'error') }
  }

  return (
    <div>
      <SectionHead title="الموردين" note="رصيد كل واحد" />
      <div className="px-5">
        <Card className="p-3.5">
          <div className="flex items-baseline justify-between">
            <span className="text-[0.7778rem] font-bold text-ink-2">إجمالي اللي عليك للموردين</span>
            <span className="text-[1.2222rem] font-extrabold text-clay"><MoneyText value={total} /></span>
          </div>
        </Card>
      </div>

      {rows.length === 0 ? (
        <div className="mt-3 px-5">
          <EmptyState icon="handshake" title="مفيش موردين" line="أول نقلة علف باسم مورد هتفتحله رصيد هنا." />
        </div>
      ) : (
        <div className="mt-3 grid gap-2 px-5">
          {rows.map((sup) => {
            const isOpen = open === sup.id
            return (
              <Card key={sup.id} className="p-3.5">
                <button type="button" onClick={() => setOpen(isOpen ? null : sup.id)} className="flex w-full items-start justify-between gap-2 text-start">
                  <div className="min-w-0">
                    <p className="text-[0.8333rem] font-extrabold">{sup.name}</p>
                    <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                      <Counted n={(sup.payables || []).length} forms={NOUN.account} />
                      {' · '}
                      <Counted n={(sup.moves || []).length} forms={NOUN.feedMove} />
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-[1.1111rem] font-extrabold leading-none"><MoneyText value={sup.balance} /></p>
                    <p className="text-[0.7778rem] font-bold text-ink-3">{isOpen ? 'اقفل' : 'التفاصيل'}</p>
                  </div>
                </button>

                {isOpen ? (
                  <div className="mt-2.5 grid gap-2 border-t border-line-2 pt-2.5">
                    {(sup.payables || []).length ? (
                      <div className="grid gap-1.5">
                        <p className="text-[0.7778rem] font-extrabold text-ink-3">ديون عليه</p>
                        {sup.payables.map((p) => (
                          <div key={p.id} className="rounded-xl border border-line-2 px-2.5 py-2">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[0.7778rem] font-extrabold"><MoneyText value={p.amount} /></span>
                              <span className="text-[0.7778rem] font-semibold text-ink-3">{arDate(p.date)}</span>
                            </div>
                            <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                              {p.note}
                              {p.paidAmount > 0 ? <> · اتدفع <Num2 v={p.paidAmount} /></> : null}
                              {' · '}باقي <Num2 v={p.remaining} />
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {(sup.moves || []).length ? (
                      <div className="grid gap-1.5">
                        <p className="text-[0.7778rem] font-extrabold text-ink-3">نقلات العلف</p>
                        {sup.moves.map((m) => (
                          <div key={m.id} className="rounded-xl border border-line-2 px-2.5 py-2">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[0.7778rem] font-extrabold">{m.feed} · {countedText(m.sacks, NOUN.sack)}</span>
                              <span className="text-[0.7778rem] font-semibold text-ink-3">{arDate(m.date)}</span>
                            </div>
                            <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                              {money(m.kg)} كجم{m.price > 0 ? <> · <MoneyText value={m.price} /></> : null}
                              {m.payableId ? ' · عليها حساب' : ''}
                              {m.kind === 'out' ? ' · خارجة لبره' : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => onTab && onTab(`statement:${encodeURIComponent(sup.name)}`)}
                      className="rounded-xl border border-line-2 px-3 py-2 text-[0.7778rem] font-extrabold text-ink-2"
                    >
                      كشف الحساب
                    </button>

                    <button
                      type="button"
                      onClick={() => renameSupplier(sup)}
                      className="rounded-xl border border-line-2 px-3 py-2 text-[0.7778rem] font-extrabold text-ink-2"
                    >
                      غيّر الاسم
                    </button>

                    {Number(sup.balance || 0) === 0 && (sup.payables || []).length === 0 && (sup.moves || []).length === 0 ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await askConfirm(`هنمسح ${sup.name} من الموردين. مفيش عليه ديون ولا نقلات.`, { danger: true, confirmLabel: 'امسح' })
                          if (!ok) return
                          try { await deleteSupplier(sup.id); showToast('اتمسح المورد'); await reload() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
                        }}
                        className="rounded-xl border border-line-2 px-3 py-2 text-[0.7778rem] font-extrabold text-clay"
                      >
                        شيل المورد
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            )
          })}
        </div>
      )}
      <div className="mt-3 px-5">
        <button type="button" onClick={newSupplier}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[0.8333rem] font-extrabold text-ink-2">
          ضيف مورد
        </button>
      </div>
      <div className="h-4" />
    </div>
  )
}

function Num2({ v }) {
  return <MoneyText value={v} />
}
