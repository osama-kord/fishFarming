import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, LoadState, showToast } from '../components/ui'
import { Num, money, one } from '../lib/format'
import { downloadReport } from '../lib/api'
import { useData } from '../lib/useData'

const DOCS = [
  { key: 'cycle', title: 'تقرير الدورة', line: 'الربح، تكلفة الكيلو، والتكلفة راحت فين', icon: 'chart' },
  { key: 'cost', title: 'المصاريف حسب البند', line: 'كل بند بمبلغه ونسبته', icon: 'receipt' },
  { key: 'partner', title: 'كشف الشريك', line: 'نصيبه، المسحوبات، والمتبقي', icon: 'user' },
  { key: 'log', title: 'سجل الحركات', line: 'كل حركة بتاريخها ومبلغها', icon: 'log' },
]

export default function Reports() {
  const { d, error, reload } = useData()
  const [busy, setBusy] = useState('')
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const grab = async (key) => {
    setBusy(key)
    try {
      const name = await downloadReport(key, 'csv')
      showToast(`اتنزّل: ${name}`)
    } catch {
      showToast('مش قادر أجيب التقرير، جرّب تاني', 'error')
    } finally {
      setBusy('')
    }
  }

  const summary = d.closed
    ? [
        ['المبيعات', money(d.closed.revenue), 'جنيه'],
        ['التكلفة', money(d.closed.cost), 'جنيه'],
        ['الربح', money(d.closed.profit), 'جنيه'],
        ['تكلفة الكيلو', one(d.closed.costPerKg), 'جنيه'],
        ['سعر البيع للكيلو', one(d.closed.avgPrice), 'جنيه'],
      ]
    : []

  return (
    <div>
      <SectionHead title="التقارير" note="Excel أو طباعة PDF" />

      <SectionHead title="المستندات" note={<><Num>4</Num> تقارير</>} />
      <div className="grid gap-2 px-5">
        {DOCS.map((doc) => (
          <Card key={doc.key} className="flex items-center gap-3 p-3.5">
            <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-paper-2 text-deep">
              <Icon name={doc.icon} size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-extrabold">{doc.title}</p>
              <p className="text-[11px] font-semibold text-ink-3">{doc.line}</p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => grab(doc.key)}
                disabled={busy === doc.key}
                className="flex h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-[10.5px] font-extrabold text-ink-2 disabled:opacity-50"
              >
                <Icon name="download" size={14} /> {busy === doc.key ? 'بينزل' : 'Excel'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-[10.5px] font-extrabold text-ink-2"
              >
                <Icon name="log" size={14} /> طباعة
              </button>
            </div>
          </Card>
        ))}
      </div>

      <SectionHead title="ملخص سريع" note="الدورة اللي قفلت" />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {summary.length === 0 ? (
            <p className="py-3 text-[12.5px] font-semibold text-ink-3">مفيش دورة مقفولة لسه.</p>
          ) : (
            summary.map(([label, value, unit]) => (
              <div key={label} className="flex items-center justify-between py-2.5 text-[13px]">
                <span className="font-bold">{label}</span>
                <span className="font-extrabold">
                  <Num>{value}</Num> <span className="text-[10.5px] font-semibold text-ink-3">{unit}</span>
                </span>
              </div>
            ))
          )}
        </Card>
      </div>
      <div className="mt-3 px-5 pb-2">
        <p className="text-[11px] font-semibold leading-5 text-ink-3">
          الملف بينزل من نفس أرقام الشاشة، ومفيش فيه أي حاجة مش مسجّلة. الطباعة بتطلع PDF من المتصفح.
        </p>
      </div>
    </div>
  )
}
