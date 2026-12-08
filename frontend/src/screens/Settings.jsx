import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, showToast } from '../components/ui'
import { FONT_LEVELS, applyFontLevel, savedFontLevel } from '../lib/fontScale'
import { THEME_LEVELS, applyTheme, savedTheme } from '../lib/theme'
import { FONT_FAMILIES, applyFontFamily, savedFontFamily } from '../lib/fontFamily'

// الإعدادات: كل حاجة بتخصّ الشكل والحساب في مكان واحد بدل ما تكون مدفونة
export default function Settings({ onTab }) {
  const [fontLevel, setFontLevel] = useState(savedFontLevel())
  const [theme, setTheme] = useState(savedTheme())
  const [fontFamily, setFontFamily] = useState(savedFontFamily())

  return (
    <div>
      <SectionHead title="الإعدادات" note="الشكل والحساب" />

      <SectionHead title="الوضع الليلي" note="بيتحفظ على جهازك" />
      <div className="px-5">
        <Card className="p-3.5">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">«تلقائي» بيمشي ورا إعداد التليفون: لو التليفون على الغامق، الشاشة تبقى غامقة لوحدها.</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {THEME_LEVELS.map((t) => (
              <button key={t.key} type="button"
                onClick={() => { setTheme(applyTheme(t.key)); showToast('اتغيّر الوضع') }}
                className={`flex h-11 min-w-[72px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border px-1 text-[0.7778rem] font-extrabold ${theme === t.key ? 'border-green/40 bg-green-soft text-deep' : 'border-line text-ink-2'}`}>
                {t.label}
              </button>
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
              <button key={l.key} type="button"
                onClick={() => { setFontLevel(applyFontLevel(l.key)); showToast('اتغيّر حجم الخط') }}
                className={`flex h-11 min-w-[72px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border px-1 text-[0.7778rem] font-extrabold ${fontLevel === l.key ? 'border-green/40 bg-green-soft text-deep' : 'border-line text-ink-2'}`}>
                {l.label}
              </button>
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
              <button key={f.key} type="button"
                onClick={() => { setFontFamily(applyFontFamily(f.key)); showToast('اتغيّر الخط') }}
                className={`flex h-12 items-center justify-center whitespace-nowrap rounded-lg border px-1 text-[0.8333rem] font-extrabold ${fontFamily === f.key ? 'border-green/40 bg-green-soft text-deep' : 'border-line text-ink-2'}`}
                style={{ fontFamily: `${f.family}, sans-serif` }}>
                {f.label}
              </button>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="الحساب" note="مين بيسجّل ومين بيشوف" />
      <div className="px-5">
        <button type="button" onClick={() => onTab && onTab('users')}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 text-start">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep"><Icon name="user" size={16} /></span>
          <span className="min-w-0 flex-1 text-[0.8333rem] font-bold">المستخدمين والحسابات</span>
          <Icon name="back" size={15} className="text-ink-3" />
        </button>
      </div>
    </div>
  )
}
