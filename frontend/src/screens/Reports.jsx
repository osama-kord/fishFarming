import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast } from '../components/ui'
import { Num, money, one } from '../lib/format'

const PERIODS = [['cycle', 'الدورة اللي قفلت'], ['month', 'الشهر ده'], ['season', 'الموسم']]
const DOCS = [
  { key: 'cycle', title: 'تقرير الدورة', line: 'الربح، تكلفة الكيلو، والتكلفة راحت فين', icon: 'chart' },
  { key: 'cost', title: 'المصاريف حسب البند', line: 'كل بند بمبلغه ونسبته', icon: 'receipt' },
  { key: 'partner', title: 'كشف الشريك', line: 'نصيبه، المسحوبات، والمتبقي', icon: 'user' },
  { key: 'log', title: 'سجل الحركات', line: 'كل حركة بتاريخها ومبلغها', icon: 'log' },
]

export default function Reports() {
  const [period, setPeriod] = useState('cycle')
  return (
    <div>
      <SectionHead title="التقارير" note="PDF أو Excel" />
      <div className="px-5">
        <div className="tab-fade flex gap-1.5 overflow-x-auto no-scrollbar">
          {PERIODS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setPeriod(k)}
              className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[12px] font-bold ${
                period === k ? 'border-deep bg-deep text-white' : 'border-line bg-surface text-ink-2'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <SectionHead title="المستندات" note={<><Num>4</Num> تقارير</>} />
      <div className="grid gap-2 px-5">
        {DOCS.map((d) => (
          <Card key={d.key} className="flex items-center gap-3 p-3.5">
            <div className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-paper-2 text-deep"><Icon name={d.icon} size={17} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-extrabold">{d.title}</p>
              <p className="text-[11px] font-semibold text-ink-3">{d.line}</p>
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => showToast('بيتجهّز PDF')}
                className="flex h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-[10.5px] font-extrabold text-ink-2">
                <Icon name="download" size={14} /> PDF
              </button>
              <button type="button" onClick={() => showToast('بيتجهّز Excel')}
                className="flex h-9 items-center gap-1 rounded-xl border border-line px-2.5 text-[10.5px] font-extrabold text-ink-2">
                <Icon name="download" size={14} /> XLS
              </button>
            </div>
          </Card>
        ))}
      </div>

      <SectionHead title="ملخص سريع" note="الدورة اللي قفلت" />
      <div className="px-5">
        <Card className="divide-y divide-line-2 px-4">
          {[['المبيعات', '458,000'], ['التكلفة', '411,380'], ['الربح', '46,620'], ['تكلفة الكيلو', '57.1'], ['سعر البيع للكيلو', '63.6']].map(([l, v]) => (
            <div key={l} className="flex items-center justify-between py-2.5 text-[13px]">
              <span className="font-bold">{l}</span>
              <span className="font-extrabold"><Num>{v}</Num></span>
            </div>
          ))}
        </Card>
      </div>
      <div className="mt-3 px-5 pb-2">
        <p className="text-[11px] font-semibold leading-5 text-ink-3">
          التقارير بتطلع بنفس أرقام الشاشة، ومفيش فيها أي حاجة مش مسجّلة.
        </p>
      </div>
    </div>
  )
}
