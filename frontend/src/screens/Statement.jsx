import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, EmptyState, LoadState, showToast } from '../components/ui'
import { Money as MoneyText, money, arDate, Counted, NOUN } from '../lib/format'
import { getStatement } from '../lib/api'
import { buildReportPdf } from '../lib/pdf'

// كشف حساب طرف واحد: من أول يوم لحد النهاردة بالترتيب، والرصيد بعد كل حركة.
export default function Statement({ who, onTab }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let on = true
    setD(null)
    setError(null)
    getStatement(who).then((r) => { if (on) setD(r) }).catch((e) => { if (on) setError(e?.message || 'مش قادر أجيب الكشف') })
    return () => { on = false }
  }, [who])

  if (error) return <LoadState error={error} onRetry={() => location.reload()} />
  if (!d) return <LoadState />

  const rows = d.lines || []
  const sideIn = d.side === 'in'

  // PDF بنفس أرقام الشاشة بالحرف: راس فيه المزرعة وصاحبها، وجدول عربي، والإجماليات في الآخر
  const pdfOut = async () => {
    setBusy(true)
    try {
      const name = await buildReportPdf({
        file: 'statement',
        title: `كشف حساب — ${d.who}`,
        meta: [['المزرعة', d.farm || ''], ['صاحبها', d.owner || ''], ['نوع الكشف', sideIn ? 'عميل (ليه)' : 'مورد (عليه)']],
        columns: ['التاريخ', 'الحركة', 'ملاحظة', 'زاد', 'قل', 'الباقي بعدها'],
        rows: rows.map((r) => [r.date, r.label, r.note || '', r.debit || 0, r.credit || 0, r.balance ?? '']),
        totals: [['زاد', d.totalDebit], ['قل', d.totalCredit], [sideIn ? 'فاضل عليه' : 'فاضل له', d.balance]],
        printed_at: (() => {
          const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Cairo' }))
          const p2 = (n) => String(n).padStart(2, '0')
          return `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`
        })(),
      })
      showToast(`اتنزّل: ${name}`)
    } catch {
      showToast('مش قادر أطلع الـPDF، جرّب تاني', 'error')
    } finally {
      setBusy(false)
    }
  }

  // نفس الكشف اللي على الشاشة بينزل ملف يفتح على Excel، من غير سيرفر ولا أرقام تانية
  const exportCsv = () => {
    const head = ['التاريخ', 'الحركة', 'ملاحظة', 'زاد', 'قل', 'الباقي بعدها']
    const lines = rows.map((r) => [r.date, r.label, r.note || '', r.debit || 0, r.credit || 0, r.balance ?? ''])
    const csv = [head, ...lines].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `كشف-${d.who}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
  return (
    <div className="fade-up">
      <div className="px-5 pt-4">
        <button type="button" onClick={() => onTab(sideIn ? 'money' : 'suppliers')}
          className="inline-flex items-center gap-1 text-[0.7778rem] font-bold text-ink-3">
          <Icon name="back" size={15} /> رجوع
        </button>
        <p className="mt-2 text-[0.7778rem] font-bold text-ink-3">{sideIn ? 'كشف حساب عميل' : 'كشف حساب مورد'}</p>
        <div className="flex items-start justify-between gap-2">
          <h1 className="mt-0.5 text-[1.2222rem] font-extrabold leading-tight">{d.who}</h1>
          {rows.length > 0 && (
            <div className="mt-1 flex flex-none gap-1.5">
              <button type="button" onClick={pdfOut} disabled={busy}
                className="flex h-11 items-center gap-1 rounded-xl bg-deep px-2.5 text-[0.7778rem] font-extrabold text-white disabled:opacity-60">
                <Icon name="download" size={13} /> {busy ? 'بيطلع…' : 'PDF'}
              </button>
              <button type="button" onClick={exportCsv}
                className="flex h-11 items-center gap-1 rounded-xl border border-line px-2.5 text-[0.7778rem] font-extrabold text-ink-2">
                <Icon name="download" size={13} /> Excel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 px-5">
        <Card className="p-4">
          <p className="text-[0.7778rem] font-bold text-ink-3">{sideIn ? 'فاضل عليه' : 'فاضل له'}</p>
          <p className="mt-1 text-[1.6667rem] font-extrabold leading-none">
            <MoneyText value={Math.abs(d.balance)} currency="" /> <span className="text-[0.7778rem] font-bold text-ink-3">جنيه</span>
          </p>
          <p className="mt-2 text-[0.7778rem] font-semibold text-ink-3">
            زاد <MoneyText value={d.totalDebit} currency="" /> · قلّ <MoneyText value={d.totalCredit} currency="" />
          </p>
        </Card>
      </div>

      <SectionHead title="الحركات" note={<Counted n={rows.length} forms={NOUN.entry} />} />
      {rows.length === 0 ? (
        <EmptyState icon="receipt" title="مفيش حركات" line="لسه مفيش حاجة مسجلة بينك وبينه." />
      ) : (
        <div className="grid grid-cols-1 gap-2 px-5">
          {rows.map((r, i) => (
            <Card key={i} className="p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[0.8333rem] font-extrabold">{r.label}</p>
                  <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                    {arDate(r.date)}{r.note ? ` · ${r.note}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-end">
                  <p className={`text-[1rem] font-extrabold leading-none ${r.debit > r.credit ? 'text-clay' : 'text-green'}`}>
                    <MoneyText value={r.debit > r.credit ? r.debit : r.credit} currency="" />
                  </p>
                  <p className="mt-1 text-[0.7778rem] font-bold text-ink-3">
                    {r.debit > 0 && r.credit > 0 ? 'اتقفل' : r.debit > 0 ? 'زاد' : 'قل'}
                  </p>
                </div>
              </div>
              <p className="mt-1.5 border-t border-line-2 pt-1.5 text-[0.7778rem] font-bold text-ink-3">
                الباقي بعدها <MoneyText value={Math.abs(r.balance)} currency="" />
              </p>
            </Card>
          ))}
        </div>
      )}
      <div className="h-4" />
    </div>
  )
}
