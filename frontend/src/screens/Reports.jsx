import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, LoadState, showToast } from '../components/ui'
import { Num, money, one, countedText } from '../lib/format'
import { downloadReport, getReportDoc } from '../lib/api'
import { buildReportPdf } from '../lib/pdf'
import { useData } from '../lib/useData'

// تقارير الدورة: بتتنزّل للدورة اللي هو يختارها، مقفولة أو شغالة
const CYCLE_DOCS = [
  { key: 'cycle', title: 'تقرير الدورة', line: 'الربح، تكلفة الكيلو، والتكلفة راحت فين', icon: 'chart' },
  { key: 'cost', title: 'المصاريف حسب البند', line: 'كل بند بمبلغه ونسبته', icon: 'receipt' },
  { key: 'partner', title: 'كشف الشريك', line: 'نصيبه، المسحوبات، والمتبقي', icon: 'user' },
  { key: 'log', title: 'سجل الحركات', line: 'كل حركة بتاريخها ومبلغها', icon: 'log' },
]

// تقارير المزرعة كلها: مش مربوطة بدورة واحدة
const FARM_DOCS = [
  { key: 'cycles', title: 'كل الدورات مع بعض', line: 'تكلفة الكيلو والربح لكل دورة في سطر', icon: 'chart' },
  { key: 'dues', title: 'اللي ليك واللي عليك', line: 'كل حساب بطرفه والمبلغ اللي فاضل منه', icon: 'wallet' },
  { key: 'money', title: 'الدفعات والتسليمات', line: 'مين دفع ومين استلم، وكل تسليم', icon: 'handshake' },
  { key: 'obligations', title: 'الالتزامات بمواعيدها', line: 'الإيجار والرخصة والأقساط وحالة كل واحد', icon: 'cal' },
]

export default function Reports() {
  const { d, error, reload } = useData()
  const [busy, setBusy] = useState('')
  const [picked, setPicked] = useState(null)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const cycles = [...(d.cycles || [])].reverse()
  const lastClosed = (d.cycles || []).filter((c) => c.status === 'closed').pop()
  const chosen = picked ?? lastClosed?.id ?? cycles[0]?.id ?? null
  const cy = cycles.find((c) => c.id === chosen) || null

  const pdf = async (key, withCycle) => {
    setBusy('pdf-' + key)
    try {
      const doc = await getReportDoc(key, withCycle ? chosen : null)
      const name = await buildReportPdf(doc)
      showToast(`اتنزّل: ${name}`)
    } catch {
      showToast('مش قادر أطلع الـPDF، جرّب تاني', 'error')
    } finally {
      setBusy('')
    }
  }

  const grab = async (key, withCycle) => {
    setBusy(key)
    try {
      const name = await downloadReport(key, 'csv', withCycle ? chosen : null)
      showToast(`اتنزّل: ${name}`)
    } catch {
      showToast('مش قادر أجيب التقرير، جرّب تاني', 'error')
    } finally {
      setBusy('')
    }
  }

  const Doc = ({ doc, withCycle }) => (
    <Card className="p-3.5">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-paper-2 text-deep-ink">
          <Icon name={doc.icon} size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[1rem] font-extrabold leading-snug">{doc.title}</p>
          <p className="mt-0.5 text-[0.7778rem] font-semibold leading-snug text-ink-3">{doc.line}</p>
        </div>
      </div>
      <div className="mt-2.5 flex gap-1.5">
        <button type="button" onClick={() => pdf(doc.key, withCycle)} disabled={busy === 'pdf-' + doc.key || (withCycle && !chosen)}
          className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white disabled:opacity-50">
          <Icon name="download" size={13} /> {busy === 'pdf-' + doc.key ? 'بيطلع…' : 'PDF'}
        </button>
        <button type="button" onClick={() => grab(doc.key, withCycle)} disabled={busy === doc.key || (withCycle && !chosen)}
          className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl border border-line text-[0.7778rem] font-extrabold text-ink-2 disabled:opacity-50">
          <Icon name="download" size={13} /> {busy === doc.key ? 'بينزل' : 'Excel'}
        </button>
      </div>
    </Card>
  )

  const summary = cy
    ? [
        ['المبيعات', money(cy.revenue || 0), 'جنيه'],
        ['التكلفة', money(cy.cost || 0), 'جنيه'],
        ['الربح', money(cy.profit || 0), 'جنيه'],
        ['كيلو مباع', cy.kgSold ? one(cy.kgSold) : '—', 'كجم'],
        ['تكلفة الكيلو', cy.costPerKg === null || cy.costPerKg === undefined ? '—' : one(cy.costPerKg), 'جنيه'],
        ['سعر البيع للكيلو', cy.avgPrice === null || cy.avgPrice === undefined ? '—' : one(cy.avgPrice), 'جنيه'],
        // التقرير ما يطلعش رقم ربح على تكلفة ناقصة من غير ما يقول إنها ناقصة
        ...(cy.complete === false
          ? [['حالة التكلفة', 'ناقصة: ' + ((cy.missing || []).map((g) => g.label).join('، ') || 'بيانات ناقصة'), '']]
          : []),
      ]
    : []

  return (
    <div>
      <SectionHead title="التقارير" note="ملف يفتح على Excel، والطباعة PDF" />

      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-paper-2 text-deep-ink">
              <Icon name="download" size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[1rem] font-extrabold">نزّل كل بياناتي</p>
              <p className="mt-0.5 text-[0.7778rem] font-semibold leading-snug text-ink-3">
                نسخة كاملة من كل حاجة في المزرعة في ملف واحد: الأحواض، الدورات، الحركات، العلف، الدفعات، التسليمات، العمال، الالتزامات، الشريك، وكل الباقي. احتفظ بيها عندك.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => grab('backup', false)} disabled={busy === 'backup'}
            className="mt-3 h-10 w-full rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white disabled:opacity-60">
            {busy === 'backup' ? 'بينزل…' : 'نزّل النسخة الكاملة'}
          </button>
        </Card>
      </div>

      <SectionHead title="تقارير الدورة" note={cycles.length ? 'اختار الدورة' : 'مفيش دورات لسه'} />
      <div className="px-5">
        <Card className="p-3.5">
          <label htmlFor="rep-cycle" className="mb-1 block text-[0.7778rem] font-bold text-ink-2">الدورة</label>
          <select id="rep-cycle" value={chosen ?? ''} onChange={(e) => setPicked(Number(e.target.value))}
            disabled={cycles.length === 0}
            className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[1rem] font-semibold text-ink outline-none focus:border-gold disabled:opacity-50">
            {cycles.length === 0 ? <option value="">مفيش دورات</option> : cycles.map((c) => (
              <option key={c.id} value={c.id}>{c.name} — {c.status === 'closed' ? 'مقفولة' : 'شغالة'}</option>
            ))}
          </select>
          {cy && (
            <p className="mt-1.5 text-[0.7778rem] font-semibold text-ink-3">
              {cy.pondName ? `${cy.pondName} · ` : ''}{countedText(cy.entryCount, { one: 'حركة مسجّلة', two: 'حركتين مسجّلة', few: 'حركات مسجّلة', many: 'حركة مسجّلة' })}
            </p>
          )}
        </Card>
      </div>
      <div className="mt-2 grid gap-2 px-5">
        {CYCLE_DOCS.map((doc) => <Doc key={doc.key} doc={doc} withCycle />)}
      </div>

      <SectionHead title="تقارير المزرعة" note={<><Num>4</Num> تقارير</>} />
      <div className="grid grid-cols-1 gap-2 px-5">
        {FARM_DOCS.map((doc) => <Doc key={doc.key} doc={doc} withCycle={false} />)}
      </div>

      <SectionHead title="ملخص الدورة المختارة" note={cy ? (cy.status === 'closed' ? 'مقفولة' : 'شغالة') : '—'} />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {summary.length === 0 ? (
            <p className="py-3 text-[0.8333rem] font-semibold text-ink-3">مفيش دورة مختارة.</p>
          ) : (
            summary.map(([label, value, unit]) => (
              <div key={label} className="flex items-center justify-between py-2.5 text-[0.8333rem]">
                <span className="font-bold">{label}</span>
                <span className="font-extrabold">
                  <Num>{value}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">{unit}</span>
                </span>
              </div>
            ))
          )}
        </Card>
      </div>
      <div className="mt-3 px-5 pb-2">
        <p className="text-[0.7778rem] font-semibold leading-5 text-ink-3">
          الملف بينزل من نفس أرقام الشاشة، ومفيش فيه أي حاجة مش مسجّلة. كشف حساب أي طرف بينزل من صفحته.
        </p>
      </div>
    </div>
  )
}
