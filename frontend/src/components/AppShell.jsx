import { useState } from 'react'
import Icon from './Icon'
import { ToastHost, SheetHost } from './ui'
import { farm } from '../lib/fixtures'
import { Counted, NOUN } from '../lib/format'

const TABS = [
  { key: 'home', label: 'الرئيسية', icon: 'home' },
  { key: 'log', label: 'السجل', icon: 'log' },
  { key: 'close', label: 'التقفيل', icon: 'chart' },
  { key: 'ponds', label: 'الأحواض', icon: 'pond' },
]

const MORE = [
  { key: 'machines', label: 'الموتيرات والسولار', icon: 'gear', note: '3 موتيرات' },
  { key: 'incidents', label: 'الكوارث والخسائر', icon: 'alert', note: '16,080 جنيه' },
  { key: 'money', label: 'الفلوس — ليه وعليه', icon: 'receipt', note: '124,000 ليك' },
  { key: 'dues', label: 'الاستحقاقات', icon: 'cal', note: 'أقربها بعد 70 يوم' },
  { key: 'breakeven', label: 'نقطة التعادل', icon: 'chart', note: '57.1 جنيه للكيلو' },
  { key: 'partner', label: 'حساب الشريك', icon: 'user', note: 'نصيبه والمتبقي' },
  { key: 'reports', label: 'التقارير والتصدير', icon: 'share', note: '4 تقارير' },
]

export default function AppShell({ tab, onTab, children }) {
  const [menu, setMenu] = useState(new URLSearchParams(location.search).get('menu') === '1')
  const go = (k) => { setMenu(false); onTab(k) }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-paper">
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-line/70 bg-paper/92 px-5 pb-3 pt-4 backdrop-blur">
        <button type="button" aria-label="الأقسام" onClick={() => setMenu(true)}
          className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="menu" size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-extrabold leading-6">{farm.name}</p>
          <p className="text-[11.5px] font-semibold text-ink-3">
            {farm.place} · <Counted n={farm.feddan} forms={NOUN.feddan} /> · <Counted n={farm.ponds} forms={NOUN.pond} />
          </p>
        </div>
        <button type="button" aria-label="التنبيهات"
          className="relative grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="bell" size={18} />
          <i className="absolute end-2 top-2 h-1.5 w-1.5 rounded-full bg-clay" />
        </button>
      </header>

      <main className="flex-1 pb-[92px]">{children}</main>

      <nav aria-label="أقسام التطبيق"
        className="no-print fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-[430px] items-stretch border-t border-line bg-surface/96 backdrop-blur"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {TABS.map((t) => {
          const on = tab === t.key
          return (
            <button key={t.key} type="button" onClick={() => go(t.key)} aria-current={on ? 'page' : undefined}
              className="flex min-h-[62px] flex-1 flex-col items-center justify-center gap-1">
              <span className={`grid h-7 w-11 place-items-center rounded-full ${on ? 'bg-green-soft text-green' : 'text-ink-3'}`}>
                <Icon name={t.icon} size={18} stroke={on ? 2 : 1.7} />
              </span>
              <span className={`text-[10.5px] ${on ? 'font-extrabold text-green' : 'font-semibold text-ink-3'}`}>{t.label}</span>
            </button>
          )
        })}
      </nav>

      {menu ? (
        <div className="fixed inset-0 z-[70] flex bg-black/40" onClick={() => setMenu(false)}>
          <div onClick={(e) => e.stopPropagation()}
            className="sheet-panel h-full w-[82%] max-w-[330px] overflow-y-auto rounded-e-3xl bg-surface p-4 shadow-2xl"
            style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-extrabold">كل الأقسام</p>
              <button type="button" onClick={() => setMenu(false)} aria-label="اقفل"
                className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-2">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="mt-3 grid gap-1">
              {[...TABS, ...MORE].map((m) => {
                const on = tab === m.key
                return (
                  <button key={m.key} type="button" onClick={() => go(m.key)}
                    className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-start ${on ? 'bg-green-soft' : ''}`}>
                    <span className={`grid h-8 w-8 place-items-center rounded-lg ${on ? 'bg-green text-white' : 'bg-paper-2 text-deep'}`}>
                      <Icon name={m.icon} size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[13px] ${on ? 'font-extrabold text-green' : 'font-bold'}`}>{m.label}</span>
                      {m.note ? <span className="block text-[10.5px] font-semibold text-ink-3">{m.note}</span> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : null}

      <ToastHost />
      <SheetHost />
    </div>
  )
}
