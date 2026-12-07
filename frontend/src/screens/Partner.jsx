import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet } from '../components/ui'
import { Num, Money, money, one } from '../lib/format'
import { bootstrap, addSettlement, reportUrl } from '../lib/api'

export default function Partner() {
  const [d, setD] = useState(null)
  useEffect(() => { bootstrap().then(setD) }, [])
  if (!d) return <div className="px-5 py-10 text-[13px] font-semibold text-ink-3">بيتحمّل…</div>
  const p = d.partner
  if (!p) {
    return (
      <div>
        <SectionHead title="حساب الشريك" />
        <EmptyState icon="user" title="مفيش شريك مسجّل" line="لو المزرعة مع شريك، سجّل نسبته عشان الحساب يطلع لوحده." action="أضف شريك" />
      </div>
    )
  }

  const addAdvance = async () => {
    const r = await openSheet({
      title: 'سجّل مسحوبات الشريك',
      description: 'الفلوس اللي خدها على حساب نصيبه قبل التقفيل.',
      fields: [
        { name: 'advances', label: 'المبلغ', type: 'number', required: true },
        { name: 'note', label: 'ملاحظة', placeholder: 'مسحوبات نقدية' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await addSettlement(+v.advances, v.note); return v },
    })
    if (r) { showToast('اتسجلت المسحوبات'); const fresh = await bootstrap(); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="حساب الشريك" note={`${p.share}%`} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11.5px] font-semibold text-ink-3">نصيب {p.name} من الدورة اللي قفلت</div>
              <div className="mt-1 text-[30px] font-black"><Money value={p.his} /></div>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-paper-2 text-deep"><Icon name="user" size={18} /></div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line-2 pt-3">
            <div>
              <div className="text-[10.5px] font-semibold text-ink-3">ربح الدورة</div>
              <div className="text-[13.5px] font-extrabold"><Money value={p.profit} currency="" /></div>
            </div>
            <div className="border-s border-line-2 ps-2">
              <div className="text-[10.5px] font-semibold text-ink-3">المسحوبات</div>
              <div className="text-[13.5px] font-extrabold"><Money value={p.advances} currency="" /></div>
            </div>
            <div className="border-s border-line-2 ps-2">
              <div className="text-[10.5px] font-semibold text-ink-3">نصيبك</div>
              <div className="text-[13.5px] font-extrabold"><Money value={p.mine} currency="" /></div>
            </div>
          </div>
        </Card>
      </div>

      <SectionHead title="التسوية" note="بعد المسحوبات" />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11.5px] font-semibold text-ink-3">{p.settle >= 0 ? `المتبقي لـ${p.name}` : 'الشريك خد أكتر من نصيبه'}</div>
              <div className={`mt-0.5 text-[22px] font-extrabold ${p.settle >= 0 ? 'text-deep' : 'text-clay'}`}>
                <Money value={Math.abs(p.settle)} />
              </div>
            </div>
            <Pill tone={p.settle >= 0 ? 'sky' : 'clay'}>{p.settle >= 0 ? 'عليك' : 'ليه'}</Pill>
          </div>
          <p className="mt-2 text-[11.5px] font-semibold leading-6 text-ink-3">
            الحساب: نصيبه <Num>{money(p.his)}</Num> ناقص المسحوبات <Num>{money(p.advances)}</Num>.
          </p>
        </Card>
      </div>

      <div className="mt-3 grid gap-2 px-5">
        <button type="button" onClick={addAdvance}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[13px] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل مسحوبات
        </button>
        <a href={reportUrl('partner', 'csv')} download
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[13px] font-bold text-ink-2">
          <Icon name="download" size={16} /> كشف الشريك Excel
        </a>
      </div>
    </div>
  )
}
