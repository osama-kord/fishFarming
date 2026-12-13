import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, Choice, SectionHead, openSheet, showToast } from '../components/ui'
import { bootstrap, setFarmChain, setPartnerSetting, updateFarm } from '../lib/api'
import { useData } from '../lib/useData'
import { FONT_LEVELS, applyFontLevel, savedFontLevel } from '../lib/fontScale'
import { Num, money } from '../lib/format'
import { THEME_LEVELS, applyTheme, savedTheme } from '../lib/theme'
import { FONT_FAMILIES, applyFontFamily, savedFontFamily } from '../lib/fontFamily'

// الإعدادات: كل حاجة بتخصّ الشكل والحساب في مكان واحد بدل ما تكون مدفونة
export default function Settings({ onTab }) {
  const { d, setD } = useData()
  const setting = (d && d.partnerSetting) || { hasPartner: true, share: 50, name: null }
  // بيانات المزرعة اللي بتطبع على كل ورقة: الاسم وصاحبه ورقمه
  const askFarm = () => openSheet({
    title: 'بيانات المزرعة',
    fields: [
      { name: 'name', label: 'اسم المزرعة', required: true, defaultValue: d?.farm?.name || '' },
      { name: 'owner', label: 'اسم صاحب المزرعة', defaultValue: d?.farm?.owner || '' },
      { name: 'phone', label: 'رقم التليفون', ltr: true, defaultValue: d?.farm?.phone || '', placeholder: '01xxxxxxxxx', hint: 'الرقم ده بيطبع على التقفيل وأوراق البيع' },
    ],
    submitLabel: 'حفظ',
    onSubmit: async (v) => {
      await updateFarm(d.farm.id, { name: v.name, owner: v.owner || '', phone: v.phone || '' })
      const fresh = await bootstrap({ force: true }); setD(fresh)
      showToast('اتحفظت بيانات المزرعة')
      return v
    },
  })

  const askTarget = () => openSheet({
    title: 'هدف الربح في الدورة',
    fields: [{ name: 'target', label: 'الهدف بالجنيه', type: 'number', defaultValue: d?.farm?.profitTarget ? String(d.farm.profitTarget) : '', placeholder: 'مثال: 20000', hint: 'سيبه فاضي لو مش عايز هدف' }],
    submitLabel: 'حفظ',
    onSubmit: async (v) => {
      const raw = String(v.target ?? '').trim()
      await updateFarm(d.farm.id, { profit_target: raw === '' ? '' : Number(raw) })
      const fresh = await bootstrap({ force: true }); setD(fresh)
      showToast(raw === '' ? 'اتشال الهدف' : 'اتحفظ الهدف')
      return v
    },
  })
  // وضع الأحواض: مستقل ولا مفتوح. ما بيتغيّرش وفيه دورة شغالة، والسبب بيتقال بالكلام
  const askPondMode = () => openSheet({
    title: 'الأحواض',
    description: 'الوصل بين الأحواض بيتحدد على الحوض نفسه («مفتوح مع اللي بعده؟» في شاشة الحوض). الاختيار هنا بيوصل كل الأحواض مرة واحدة أو يفصلها كلها. كل حوض لوحده: كل حوض ليه دورته وعدده وفلوسه. مفتوحة على بعضها: كلهم جسم مية واحد، والعدد والوزن والعلف والفلوس عليهم مع بعض، والمية والعلاج لكل حوض لوحده.',
    fields: [{
      name: 'mode', label: 'الأحواض', type: 'select', defaultValue: d?.farm?.pondMode === 'open' ? 'open' : 'separate',
      options: [{ value: 'separate', label: 'كل حوض لوحده' }, { value: 'open', label: 'مفتوحة على بعضها' }],
    }],
    submitLabel: 'حفظ',
    onSubmit: async (v) => {
      try {
        await setFarmChain(d.farm.id, v.mode === 'open' ? 'open' : 'separate')
      } catch (e) {
        throw e
      }
      const fresh = await bootstrap({ force: true }); setD(fresh)
      showToast(v.mode === 'open' ? 'الأحواض بقت مفتوحة على بعضها' : 'كل حوض بقى لوحده')
      return v
    },
  })

  // طريقة حساب المزرعة: كل حوض لوحده، أو المزرعة كلها في بعضها
  const askAccounting = () => openSheet({
    title: 'حساب المزرعة',
    description: 'كل حوض لوحده: كل دورة بتتحسب لوحدها وربحها لوحدها. المزرعة كلها في بعضها: التكلفة والمبيعات بتتجمع في رقم واحد للمزرعة، وسعر الكيلو يبقى للمزرعة كلها.',
    fields: [{
      name: 'mode', label: 'تحسب إزاي؟', type: 'select', defaultValue: d?.farm?.accountingMode === 'pooled' ? 'pooled' : 'per_pond',
      options: [{ value: 'per_pond', label: 'كل حوض لوحده' }, { value: 'pooled', label: 'المزرعة كلها في بعضها' }],
    }],
    submitLabel: 'حفظ',
    onSubmit: async (v) => {
      await updateFarm(d.farm.id, { accounting_mode: v.mode === 'pooled' ? 'pooled' : 'per_pond' })
      const fresh = await bootstrap({ force: true }); setD(fresh)
      showToast(v.mode === 'pooled' ? 'المزرعة بقت بتتحسب كلها مع بعض' : 'كل حوض بقى بيتحسب لوحده')
      return v
    },
  })

  const [busyPartner, setBusyPartner] = useState(false)
  const [fontLevel, setFontLevel] = useState(savedFontLevel())
  const [theme, setTheme] = useState(savedTheme())
  const [fontFamily, setFontFamily] = useState(savedFontFamily())

  // فيه شريك؟ إعداد على المزرعة، مش على الجهاز. القفل مش بيمسح أي بيانات شريك قديمة،
  // والفتح بيرجّعها زي ما كانت — عشان كده بقى له مفتاح في الإعدادات مش جوه الشاشة اللي بتختفي.
  const savePartner = async (has, extra = {}) => {
    if (busyPartner) return
    setBusyPartner(true)
    try {
      await setPartnerSetting({
        has_partner: has,
        name: extra.name !== undefined ? extra.name : (setting.name || ''),
        share: extra.share !== undefined ? extra.share : (setting.share || 50),
      })
      const fresh = await bootstrap({ force: true })
      setD(fresh)
      showToast(has ? 'الشريك اتفعّل' : 'الشريك اتقفل، وبياناته محفوظة')
    } catch (e) {
      showToast(e?.message || 'ما قدرتش أحفظ إعداد الشريك', 'error')
    }
    setBusyPartner(false)
  }

  const askPartner = async () => {
    const r = await openSheet({
      title: 'بيانات الشريك',
      description: 'نصيبه من الربح، والباقي ليك. بيتقفل على الدورة لحظة التقفيل.',
      fields: [
        { name: 'name', label: 'اسم الشريك', required: true, defaultValue: setting.name || '', placeholder: 'اسم الشريك' },
        { name: 'share', label: 'نصيبه من الربح (%)', type: 'number', defaultValue: String(setting.share || 50), hint: 'الباقي ليك' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await savePartner(true, { name: v.name, share: +v.share || 0 }); return v },
    })
    return r
  }

  return (
    <div>
      <SectionHead title="الإعدادات" note="الشكل والحساب" />

      <SectionHead title="الوضع الليلي" note="بيتحفظ على جهازك" />
      <div className="px-5">
        <Card className="p-3.5">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">«تلقائي» بيمشي ورا إعداد التليفون: لو التليفون على الغامق، الشاشة تبقى غامقة لوحدها.</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {THEME_LEVELS.map((t) => (
              <Choice key={t.key} selected={theme === t.key}
                onClick={() => { setTheme(applyTheme(t.key)); showToast('اتغيّر الوضع') }}>
                {t.label}
              </Choice>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="حجم الخط" note="بيتحفظ على جهازك" />
      <div className="px-5">
        <Card className="p-3.5">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">بيغيّر كل الشاشات. «عادي» هو الافتراضي، و«كبير» لما تكون بعيد عن التليفون.</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {FONT_LEVELS.map((l) => (
              <Choice key={l.key} selected={fontLevel === l.key}
                onClick={() => { setFontLevel(applyFontLevel(l.key)); showToast('اتغيّر حجم الخط') }}>
                {l.label}
              </Choice>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="الخط" note="كل خط بيتحمّل لوحده" />
      <div className="px-5">
        <Card className="p-3.5">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">بيغيّر شكل الحروف في كل الشاشات. الأرقام بتفضل لاتينية ومرصوصة زي ما هي.</p>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {FONT_FAMILIES.map((f) => (
              <Choice key={f.key} selected={fontFamily === f.key}
                onClick={() => { setFontFamily(applyFontFamily(f.key)); showToast('اتغيّر الخط') }}
                size="lg" style={{ fontFamily: `${f.family}, sans-serif` }}>
                {f.label}
              </Choice>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="في شريك؟" note="بيتحكم في حساب الشريك" />
      <div className="px-5">
        <Card className="p-3.5">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">لو فيه شريك، «حساب الشريك» يظهر في القايمة والربح يتقسم بنصيبه. لو مفيش، الحساب يختفي من القايمة وبياناته تفضل محفوظة زي ما هي.</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Choice selected={setting.hasPartner} onClick={() => { if (!setting.hasPartner) { if (setting.name) savePartner(true); else askPartner() } }}>
              فيه شريك
            </Choice>
            <Choice selected={!setting.hasPartner} onClick={() => { if (setting.hasPartner) savePartner(false) }}>
              مفيش شريك
            </Choice>
          </div>
          <div className="mt-2.5 border-t border-line-2 pt-2.5">
            {setting.hasPartner ? (
              <button type="button" onClick={askPartner} disabled={busyPartner}
                className="flex min-h-11 w-full items-center gap-2 text-start">
                <span className="min-w-0 flex-1 text-[0.8333rem] font-bold">
                  {setting.name
                    ? <>الشريك: {setting.name} · <Num>{setting.share}</Num>%</>
                    : 'لسه ما حددتش اسمه ونصيبه — اضغط تحددهم'}
                </span>
                <Icon name="back" size={15} className="text-ink-3" />
              </button>
            ) : (
              <p className="text-[0.7778rem] font-semibold text-ink-3">مفيش شريك على المزرعة. أي بيانات شريك قديمة لسه محفوظة، وترجع زي ما هي لو رجّعت «فيه شريك».</p>
            )}
          </div>
        </Card>
      </div>

      <SectionHead title="بيانات المزرعة" note="اللي بتطبع على الأوراق" />
      <div className="px-5">
        <button type="button" onClick={askFarm}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-start">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep-ink"><Icon name="pond" size={16} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.8333rem] font-bold">{d?.farm?.name || 'المزرعة'}</span>
            <span className="block text-[0.7222rem] font-semibold text-ink-3">
              {[d?.farm?.owner, d?.farm?.phone].filter(Boolean).join(' · ') || 'مفيش اسم ولا رقم مسجلين'}
            </span>
          </span>
          <Icon name="back" size={15} className="text-ink-3" />
        </button>
      </div>

      <SectionHead title="حساب المزرعة" note="كل حوض لوحده، أو المزرعة كلها في بعضها" />
      <div className="px-5">
        <button type="button" onClick={askAccounting}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-start">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep-ink"><Icon name="pond" size={16} /></span>
          <span className="min-w-0 flex-1 text-[0.8333rem] font-bold">
            {d?.farm?.accountingMode === 'pooled' ? 'المزرعة كلها في بعضها' : 'كل حوض لوحده'}
          </span>
          <Icon name="back" size={15} className="text-ink-3" />
        </button>
        <p className="mt-1.5 px-1 text-[0.7778rem] font-semibold leading-5 text-ink-3">
          {d?.farm?.accountingMode === 'pooled'
            ? 'التكلفة والمبيعات بتتجمع في رقم واحد للمزرعة، وسعر الكيلو يبقى للمزرعة كلها.'
            : 'كل دورة بتتحسب لوحدها، وربح كل حوض بيبان لوحده.'}
        </p>
      </div>

      <SectionHead title="الأحواض" note="مستقلة، ولا مفتوحة على بعضها" />
      <div className="px-5">
        <button type="button" onClick={askPondMode}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-start">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep-ink"><Icon name="pond" size={16} /></span>
          <span className="min-w-0 flex-1 text-[0.8333rem] font-bold">
            {d?.farm?.pondMode === 'open' ? 'مفتوحة على بعضها' : (d?.farm?.pondMode === 'mixed' ? 'مختلط' : 'كل حوض لوحده')}
          </span>
          <Icon name="back" size={15} className="text-ink-3" />
        </button>
        <p className="mt-1.5 px-1 text-[0.7778rem] font-semibold leading-5 text-ink-3">
          {d?.farm?.pondMode === 'open'
            ? 'كل الأحواض جسم مية واحد: العدد والوزن والعلف والفلوس عليهم مع بعض. المية والعلاج والتجفيف والمواتير لكل حوض لوحده.'
            : (d?.farm?.pondMode === 'mixed'
              ? <>الأحواض مش زي بعضها: {(d.groups || []).map((g) => g.label).join(' · ')}. المتوصلين بيتحاسبوا مع بعض، والباقي كل واحد لوحده.</>
              : 'كل حوض ليه دورته وتسكينه ومصروفه وبيعه. عايز توصل حوض باللي بعده؟ من تعديل الحوض.')}
        </p>
      </div>

      <SectionHead title="هدف الربح" note="الرقم اللي بيتحسب عليه سعر الكيلو" />
      <div className="px-5">
        <button type="button" onClick={askTarget}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-start">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep-ink"><Icon name="chart" size={16} /></span>
          <span className="min-w-0 flex-1 text-[0.8333rem] font-bold">
            {d?.farm?.profitTarget ? <>الهدف: <Num>{money(d.farm.profitTarget)}</Num> جنيه في الدورة</> : 'مفيش هدف محدد'}
          </span>
          <Icon name="back" size={15} className="text-ink-3" />
        </button>
        <p className="mt-1.5 text-[0.7222rem] font-semibold leading-6 text-ink-3">
          بيتستخدم في سطر واحد بس: «لو عايز تكسب كذا، لازم تبيع الكيلو بكام». سايبه فاضي يعني مفيش سطر هدف.
        </p>
      </div>

      <SectionHead title="الحساب" note="مين بيسجّل ومين بيشوف" />
      <div className="px-5">
        <button type="button" onClick={() => onTab && onTab('users')}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-start">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep-ink"><Icon name="user" size={16} /></span>
          <span className="min-w-0 flex-1 text-[0.8333rem] font-bold">المستخدمين والحسابات</span>
          <Icon name="back" size={15} className="text-ink-3" />
        </button>
      </div>
    </div>
  )
}
