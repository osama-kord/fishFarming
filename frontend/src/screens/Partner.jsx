import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, LoadState } from '../components/ui'
import { Num, Money, money, one } from '../lib/format'
import { bootstrap, addSettlement, reportUrl, setPartnerSetting } from '../lib/api'
import { useData } from '../lib/useData'

export default function Partner() {
  const { d, error, reload, setD } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const p = d.partner
  const setting = d.partnerSetting || { hasPartner: true, share: 50, name: null }

  // الإعداد: فيه شريك ولا لأ. لما مفيش شريك، الشاشة دي ما بتظهرش أصلاً.
  const openSetting = async () => {
    const r = await openSheet({
      title: 'إعداد الشريك',
      description: 'لو مفيش شريك، الربح كله ليك والنظام ما يقسمش حاجة.',
      fields: [
        { name: 'has_partner', label: 'المزرعة مع شريك؟', type: 'select', options: [{ value: '1', label: 'فيه شريك' }, { value: '0', label: 'مفيش شريك' }], defaultValue: setting.hasPartner ? '1' : '0' },
        { name: 'name', label: 'اسم الشريك', defaultValue: setting.name || '', placeholder: 'اسم الشريك' },
        { name: 'share', label: 'نصيبه من الربح (%)', type: 'number', defaultValue: String(setting.share ?? 50), hint: 'الباقي ليك' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await setPartnerSetting({ has_partner: v.has_partner === '1', name: v.name, share: +v.share || 0 })
        return v
      },
    })
    if (r) { showToast('اتحفظ الإعداد'); const fresh = await bootstrap(); setD(fresh) }
  }

  if (!p) {
    return (
      <div>
        <SectionHead title="حساب الشريك" />
        <EmptyState icon="handshake" title={setting.hasPartner ? 'مفيش شريك مسجّل' : 'مفيش شريك على المزرعة'} line="الربح كله ليك. لو دخل شريك، حدّد نسبته والحساب يطلع لوحده." action="حدّد الشريك" onAction={openSetting} />
        <div className="mt-3 px-5">
          <button type="button" onClick={openSetting}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[13px] font-bold text-ink-2">
            <Icon name="handshake" size={16} /> إعداد الشريك
          </button>
        </div>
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
    if (r) { showToast('اتسجّلت المسحوبات'); const fresh = await bootstrap(); setD(fresh) }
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
        <button type="button" onClick={openSetting}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[13px] font-bold text-ink-2">
          <Icon name="handshake" size={16} /> إعداد الشريك
        </button>
        <a href={reportUrl('partner', 'csv')} download
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[13px] font-bold text-ink-2">
          <Icon name="download" size={16} /> كشف الشريك Excel
        </a>
      </div>
    </div>
  )
}
