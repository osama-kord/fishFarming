import { askConfirm, openSheet, showToast } from './ui'
import { useState } from 'react'
import Icon from './Icon'
import StartFarm from '../screens/StartFarm'
import { SheetHost, ToastHost } from './ui'
import { Counted, NOUN, count, countedText, money, one, daysUntil, Num } from '../lib/format'
import { nextTurn, turnDay, turnWindow } from '../lib/water'
import { useData } from '../lib/useData'
import { logout, switchFarm, createFarm, updateFarm, deleteFarm, farmPurgePreview, bootstrap } from '../lib/api'
import { buildNeeds, useFeedRunout } from '../lib/needs'
import { NeedsSheet } from './NeedsList'
import FarmPhoto from './FarmPhoto'
import AddButton from './AddButton'

const TABS = [
  { key: 'home', label: 'الرئيسية', icon: 'home' },
  { key: 'ponds', label: 'الأحواض', icon: 'pond' },
  { key: 'quick', label: 'قيد', icon: 'plus' },
  { key: 'log', label: 'السجل', icon: 'log' },
  { key: 'money', label: 'الفلوس', icon: 'receipt' },
]

// الأقسام متجمّعة بالترتيب اللي بيتشغّل بيه اليوم: مزرعة، تحضير، علف، شغل يومي، فلوس، بيع، تقفيل، إعدادات
const GROUPS = [
  {
    title: 'المزرعة',
    items: [
      { key: 'ponds', label: 'الأحواض', icon: 'pond' },
      { key: 'machines', label: 'الموتيرات والسولار', icon: 'motor' },
      { key: 'workers', label: 'العمال والغفير', icon: 'user' },
      { key: 'users', label: 'المستخدمين والحسابات', icon: 'user' },
      { key: 'lists', label: 'القوايم', icon: 'receipt' },
    ],
  },
  { title: 'تحضير الحوض', items: [{ key: 'dryings', label: 'التجفيف والجير', icon: 'sun' }] },
  {
    title: 'الزريعة والعلف',
    items: [
      { key: 'feed', label: 'مخزن العلف', icon: 'sack' },
      { key: 'suppliers', label: 'الموردين', icon: 'handshake' },
    ],
  },
  {
    title: 'الشغل اليومي',
    items: [
      { key: 'quick', label: 'قيد سريع', icon: 'plus' },
      { key: 'log', label: 'السجل', icon: 'log' },
      { key: 'water', label: 'مناوبة المية', icon: 'drop' },
      { key: 'incidents', label: 'الكوارث والخساير', icon: 'alert' },
    ],
  },
  {
    title: 'الفلوس',
    items: [
      { key: 'farmexp', label: 'مصروفات المزرعة', icon: 'receipt' },
      { key: 'dues', label: 'اللي عليك', icon: 'cal' },
      { key: 'cash', label: 'الفلوس في الإيد', icon: 'wallet' },
      { key: 'money', label: 'الفلوس ليه وعليه', icon: 'receipt' },
      { key: 'people', label: 'الناس', icon: 'user' },
      { key: 'partner', label: 'حساب الشريك', icon: 'handshake' },
      { key: 'breakeven', label: 'نقطة التعادل', icon: 'chart' },
      { key: 'riskmap', label: 'خريطة المخاطر', icon: 'chart' },
    ],
  },
  {
    title: 'الطلعة والبيع',
    items: [
      { key: 'harvest', label: 'الطلعة', icon: 'truck' },
      { key: 'prices', label: 'الحلقة والسعر', icon: 'scale' },
      { key: 'papers', label: 'أوراق البيع', icon: 'paper' },
    ],
  },
  {
    title: 'التقفيل',
    items: [
      { key: 'close', label: 'التقفيل', icon: 'chart' },
      { key: 'reports', label: 'التقارير والتصدير', icon: 'share' },
    ],
  },
  { title: 'الإعدادات', items: [{ key: 'settings', label: 'الإعدادات', icon: 'gear' }] },
]

const MORE = GROUPS.flatMap((g) => g.items)

// عدّاد بالعامية: صفر "مفيش"، اتنين جمع مثنى، والباقي رقم + الاسم
function countLine(n, forms) {
  const v = Number(n) || 0
  if (v === 0) return `مفيش ${forms.few}`
  if (v === 2) return forms.two
  return `${v} ${count(v, forms)}`
}

// كل حاجة المسح بيشيلها بتتقال قبل المسح. اللي عدده صفر ما بيتقالش، والباقي كله بيتقال:
// شاشة بتعد سبع حاجات وتمسح تسعة هي نفس الغلطة بتاعة زرار الحفظ اللي ما بيحفظش.
function purgeLine(c) {
  const say = (n, forms) => (Number(n) || 0) === 0 ? null : countLine(n, forms)
  const parts = [
    say(c.ponds, NOUN.pond),
    say(c.cycles, NOUN.cycle),
    (Number(c.entries) || 0) === 0
      ? null
      : `${countLine(c.entries, NOUN.entry)}${(Number(c.sales) || 0) > 0 ? ` (منهم ${countLine(c.sales, NOUN.sale)})` : ''}`,
    say(c.transfers, { one: 'نقلة سمك', two: 'نقلتين سمك', few: 'نقلات سمك', many: 'نقلة سمك' }),
    say(c.photos, NOUN.photo),
    say(c.partnerMoves, NOUN.item) && `${countLine(c.partnerMoves, NOUN.item)} في دفتر الشريك`,
    say(c.partnerPeriods, NOUN.period),
    (Number(c.partners) || 0) > 0 ? 'حساب الشريك نفسه' : null,
    say(c.workers, NOUN.worker),
    say(c.machines, NOUN.motor),
    say(c.feedMoves, NOUN.feedMove),
    say(c.lots, NOUN.lot),
    say(c.harvests, NOUN.harvest),
    say(c.samples, NOUN.sample),
    say(c.treatments, NOUN.treatment),
    say(c.waterReadings, NOUN.reading),
    say(c.fuelLogs, NOUN.fuelLog),
    say(c.services, NOUN.service),
    say(c.powerCuts, NOUN.powerCut),
    say(c.settlements, NOUN.settlement),
    say(c.obligations, NOUN.due),
    say(c.dues, NOUN.duesAccount),
    say(c.incidents, NOUN.incident),
  ].filter(Boolean)
  return parts.join(' · ')
}

// every figure in the drawer comes from the same payload the screens read
function moreNotes(d) {
  if (!d) return {}
  const incidents = (d.incidents || []).reduce((s, i) => s + i.value, 0)
  const owed = (d.receivables || []).reduce((s, r) => s + r.amount, 0)
  const next = [...(d.obligations || [])].sort((a, b) => String(a.due).localeCompare(String(b.due)))[0]
  const turn = nextTurn(d.waterTurns)
  return {
    water: turn ? `${turnDay(turn)} · ${turnWindow(turn)}` : '',
    machines: d.machines?.length ? countedText(d.machines.length, NOUN.motor) : '',
    incidents: incidents ? `${money(incidents)} جنيه` : '',
    money: owed ? `${money(owed)} ليك` : '',
    dues: next ? `أقربها بعد ${countedText(daysUntil(next.due), NOUN.day)}` : '',
    breakeven: d.breakEven ? `${one(d.breakEven.costPerKg)} جنيه للكيلو` : '',
    partner: d.partner ? `${d.partner.share}%` : '',
    workers: (d.workers || []).length ? `${d.workers.length} ${d.workers.length === 1 ? 'عامل' : 'عمال'}` : '',
    reports: '8 تقارير',
  }
}

// الحساب لسه فاضي: مفيش أي مزرعة. أول حاجة يشوفها اسمها إيه، وبعدها زرار واحد يبدأ بيه.
function FirstFarm({ onAdd }) {
  return (
    <div className="grid place-items-center px-[18px] py-10">
      <div className="w-full rounded-2xl border border-line bg-surface p-6 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-green-soft text-green">
          <Icon name="plus" size={26} stroke={2} />
        </div>
        <p className="mt-4 text-[1.2222rem] font-extrabold leading-7">ابدأ مزرعتك الأولى</p>
        <p className="mt-2 text-[1rem] leading-6 text-ink-2">
          لسه مفيش مزارع على الحساب. اكتب اسم مزرعتك وصاحبها، وبعدها تسجّل الأحواض والتسكينة والعلف يوم بيوم.
        </p>
        <button type="button" onClick={onAdd}
          className="mt-5 min-h-12 w-full rounded-xl bg-deep px-4 text-[1rem] font-bold text-white">
          ضيف مزرعة
        </button>
      </div>
    </div>
  )
}

export default function AppShell({ tab, onTab, children }) {
  const [menu, setMenu] = useState(new URLSearchParams(location.search).get('menu') === '1')
  const [farmSheet, setFarmSheet] = useState(false)
  const [busyFarm, setBusyFarm] = useState(false)
  const [startOpen, setStartOpen] = useState(false)
  const { d, setD } = useData()
  const [needsOpen, setNeedsOpen] = useState(false)
  const feedRo = useFeedRunout()
  // نفس القايمة اللي في الرئيسية: الجرس بيفتحها، والعداد بتاعه هو عددها
  const needs = buildNeeds(d, feedRo)
  const notes = moreNotes(d)
  // مفيش شريك يعني مفيش شاشة حساب شريك أصلاً
  const noPartner = !!(d && d.partnerSetting && d.partnerSetting.hasPartner === false)
  const items = noPartner ? MORE.filter((m) => m.key !== 'partner') : MORE
  // الجروب اللي مفيش فيه حاجة بيختفي هو وعنوانه
  const groups = GROUPS
    .map((g) => ({ ...g, items: noPartner ? g.items.filter((m) => m.key !== 'partner') : g.items }))
    .filter((g) => g.items.length > 0)
  const farm = d?.farm || { name: 'مزرعتي', place: '', owner: '', phone: '', feddan: 0, ponds: 0 }
  const go = (k) => { setMenu(false); onTab(k) }
  // مزرعة واحدة يعني ما فيش داعي لقايمة تبديل، والزرار يفضل زي ما هو
  const farms = (d && d.farms && d.farms.length) ? d.farms : (d && d.farm ? [{ ...d.farm }] : [])
  const manyFarms = farms.length > 1
  // اتأكدنا من الرد: مفيش ولا مزرعة على الحساب
  const noFarms = !!(d && Array.isArray(d.farms) && d.farms.length === 0 && !d.farm?.id)
  const pickFarm = async (id) => {
    if (busyFarm || Number(id) === Number(farm.id)) { setFarmSheet(false); return }
    setBusyFarm(true)
    try { await switchFarm(id); location.reload() }
    catch (e) { setBusyFarm(false); showToast(e?.message || 'ما قدرتش أبدّل المزرعة', 'error') }
  }
  // المسح: أول حاجة الأرقام اللي هتتمسح، وبعدين الاسم مكتوب بالظبط
  const removeFarm = async () => {
    setBusyFarm(true)
    let c = null
    try { c = (await farmPurgePreview(farm.id)).counts } catch (e) {
      setBusyFarm(false)
      showToast(e?.message || 'مش قادر أجيب بيانات المزرعة', 'error')
      return
    }
    setBusyFarm(false)
    setFarmSheet(false)
    const r = await openSheet({
      title: `مسح مزرعة ${farm.name}`,
      description: `هيتشال مع المزرعة نهائي:\n${purgeLine(c)}\n\nصور المزرعة تتمسح من السيرفر كمان، والمسح ما ينفعش يترجع. عشان تتأكد، اكتب اسم المزرعة زي ما هو.`,
      fields: [{ name: 'name', label: 'اسم المزرعة', required: true, placeholder: farm.name }],
      submitLabel: 'امسح المزرعة',
      tone: 'danger',
      onSubmit: async (v) => {
        if (String(v.name || '').trim() !== farm.name) {
          throw Object.assign(new Error('الاسم مش مطابق'), { fieldErrors: { name: 'الاسم مش مطابق لاسم المزرعة' } })
        }
        await deleteFarm(farm.id, String(v.name).trim())
        return v
      },
    })
    if (r) { showToast('اتمسحت المزرعة'); setTimeout(() => location.reload(), 600) }
  }
  const editFarm = async () => {
    const r = await openSheet({
      title: 'بيانات المزرعة',
      description: 'الاسم وصاحب المزرعة والتليفون بيطلعوا في أول الشاشة وفي فاتورة الطلعة.',
      fields: [
        { name: 'name', label: 'اسم المزرعة', required: true, defaultValue: farm.name },
        { name: 'place', label: 'المكان', defaultValue: farm.place || '' },
        { name: 'owner', label: 'صاحب المزرعة', defaultValue: farm.owner || '' },
        { name: 'phone', label: 'تليفونه', defaultValue: farm.phone || '' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await updateFarm(farm.id, { name: v.name, place: v.place, owner: v.owner, phone: v.phone }); return v },
    })
    if (r) { showToast('اتحفظت بيانات المزرعة'); setTimeout(() => location.reload(), 500) }
  }

  // مفيش مزرعة؟ الشاشة الواحدة اللي بتفتح المزرعة بأحواضها مرة واحدة
  const addFarm = async () => {
    if (noFarms) { setStartOpen(true); return }
    const r = await openSheet({
      title: 'ضيف مزرعة',
      description: 'المزرعة الجديدة تبدأ فاضية: أحواض وموتيرات وحسابات لوحدها.',
      fields: [
        { name: 'name', label: 'اسم المزرعة', required: true, placeholder: 'مزرعة تانية' },
        { name: 'place', label: 'المكان', placeholder: 'مش لازم' },
        { name: 'owner', label: 'صاحب المزرعة', placeholder: 'الاسم اللي يطلع في الفاتورة' },
        { name: 'phone', label: 'تليفونه', placeholder: 'مش لازم' },
      ],
      submitLabel: 'ضيف',
      onSubmit: async (v) => { await createFarm({ name: v.name, place: v.place, owner: v.owner, phone: v.phone }); return v },
    })
    if (r) { showToast('اتضافت المزرعة، وجبناها هي الشغالة'); setTimeout(() => location.reload(), 400) }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-paper">
      <header className="sticky top-0 z-30 flex items-center gap-[8px] border-b border-line/70 bg-paper/92 px-[13px] pb-3 pt-4 backdrop-blur">
        <button type="button" aria-label="الأقسام" onClick={() => setMenu(true)}
          className="grid h-[44px] w-[44px] flex-none place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="menu" size={18} />
        </button>
        <button type="button" onClick={() => (noFarms ? addFarm() : setFarmSheet(true))} aria-label="المزارع"
          className="min-w-0 flex-1 text-start">
          <p className="flex items-center gap-1.5 truncate text-[1.1111rem] font-extrabold leading-6">
            <span className="truncate">{noFarms ? 'أكوابايلوت' : farm.name}</span>
            {manyFarms ? <span className="hidden shrink-0 rounded-full bg-green-soft px-1.5 py-0.5 text-[0.7778rem] font-extrabold text-green min-[431px]:inline">بدّل</span> : null}
          </p>
          {d ? (
            <p className="ff-farm-sub text-[0.7778rem] font-semibold leading-4 text-ink-3">
              {noFarms ? 'مفيش مزرعة لسه' : farm.owner || farm.place ? (
                <>
                  {farm.owner || farm.place}
                  {farm.phone ? <span className="whitespace-nowrap">{` · ${farm.phone}`}</span> : ''}
                </>
              ) : (
                <><Counted n={farm.feddan} forms={NOUN.feddan} /> · <Counted n={farm.ponds} forms={NOUN.pond} /></>
              )}
            </p>
          ) : null}
        </button>
        <button type="button" aria-label="الإعدادات" onClick={() => onTab('settings')}
          className="grid h-[44px] w-[44px] flex-none place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="gear" size={18} />
        </button>
        <button type="button" aria-label="التنبيهات" onClick={() => setNeedsOpen(true)}
          className="relative grid h-[44px] w-[44px] flex-none place-items-center rounded-full border border-line bg-surface text-ink-2">
          <Icon name="bell" size={18} />
          {needs.count ? (
            <span className="absolute -end-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-clay px-1 text-[0.66rem] font-extrabold text-white">
              <Num>{needs.count}</Num>
            </span>
          ) : null}
        </button>
      </header>

      {startOpen ? (
        <StartFarm onCancel={() => setStartOpen(false)} onDone={() => { setStartOpen(false); setTimeout(() => location.reload(), 300) }} />
      ) : null}
      <main className="flex-1 pb-[92px]">{noFarms ? <FirstFarm onAdd={addFarm} /> : children}</main>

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
              <span className={`text-[0.7778rem] ${on ? 'font-extrabold text-green' : 'font-semibold text-ink-3'}`}>{t.label}</span>
            </button>
          )
        })}
      </nav>

      {menu ? (
        <div className="fixed inset-0 z-[70] flex bg-black/40" onClick={() => setMenu(false)}>
          <div onClick={(e) => e.stopPropagation()}
            className="sheet-panel flex h-[100dvh] w-[82%] max-w-[330px] flex-col rounded-e-3xl bg-surface shadow-2xl"
            style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
            <div className="flex flex-none items-center justify-between px-4">
              <p className="text-[1rem] font-extrabold">كل الأقسام</p>
              <button type="button" onClick={() => setMenu(false)} aria-label="اقفل"
                className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-2">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-y-auto px-4 pb-3"
              style={{ WebkitOverflowScrolling: 'touch' }}>
              <div className="grid gap-0.5">
              {groups.map((g) => (
                <div key={g.title}>
                  <p className="px-3 pb-1 pt-3 text-[0.7778rem] font-extrabold text-ink-3">{g.title}</p>
                  {g.items.map((m) => {
                    const on = tab === m.key
                    return (
                      <button key={m.key} type="button" onClick={() => go(m.key)}
                        className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start ${on ? 'bg-green-soft' : ''}`}>
                        <span className={`grid h-8 w-8 place-items-center rounded-lg ${on ? 'bg-pick text-pick-ink' : 'bg-paper-2 text-deep-ink'}`}>
                          <Icon name={m.icon} size={16} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-[0.8333rem] ${on ? 'font-extrabold text-green' : 'font-bold'}`}>{m.label}</span>
                          {notes[m.key] ? <span className="block text-[0.7778rem] font-semibold text-ink-3">{notes[m.key]}</span> : null}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
              </div>
            </div>
            <div className="flex-none border-t border-line-2 p-4">
              <button type="button"
                onClick={async () => {
                  const ok = await askConfirm('هتقفل الجلسة على الجهاز ده، وهتحتاج كلمة السر تاني عشان تدخل.',
                    { title: 'خروج من الحساب', danger: true, confirmLabel: 'اخرج' })
                  if (!ok) return
                  await logout()
                  location.reload()
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-clay">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-clay-soft"><Icon name="x" size={15} /></span>
                <span className="text-[0.8333rem] font-bold">خروج من الحساب</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <NeedsSheet open={needsOpen} needs={needs} onClose={() => setNeedsOpen(false)} onGo={go} />

      {farmSheet ? (
        <div className="fixed inset-0 z-[70] flex items-end bg-black/45" onClick={() => setFarmSheet(false)}>
          <div onClick={(e) => e.stopPropagation()}
            className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl"
            style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
            <div className="flex items-center justify-between">
              <p className="text-[1rem] font-extrabold">المزارع</p>
              <button type="button" onClick={() => setFarmSheet(false)} aria-label="اقفل"
                className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-2">
                <Icon name="x" size={16} />
              </button>
            </div>
            <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">
              كل مزرعة بحساباتها لوحدها. اللي بتسجله بيتحسب على المزرعة الشغالة بس.
            </p>
            <div className="mt-3">
              <p className="mb-1.5 text-[0.8333rem] font-extrabold">صورة المزرعة</p>
              <FarmPhoto photo={d && d.farm ? d.farm.photo : null} onChanged={async () => { try { setD(await bootstrap({ force: true })) } catch { } }} />
            </div>
            <div className="mt-3 grid gap-1.5">
              {farms.map((f) => {
                const on = Number(f.id) === Number(farm.id)
                return (
                  <button key={f.id} type="button" onClick={() => pickFarm(f.id)} disabled={busyFarm}
                    className={`flex min-h-14 items-center gap-3 rounded-xl px-3 text-start ${on ? 'bg-green-soft' : 'border border-line-2'}`}>
                    <span className={`grid h-9 w-9 place-items-center rounded-lg ${on ? 'bg-pick text-pick-ink' : 'bg-paper-2 text-deep-ink'}`}>
                      <Icon name="pond" size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[1rem] ${on ? 'font-extrabold text-green' : 'font-extrabold'}`}>{f.name}</span>
                      <span className="block truncate text-[0.7778rem] font-semibold text-ink-3">
                        {f.place ? `${f.place} · ` : ''}<Counted n={f.ponds} forms={NOUN.pond} />
                      </span>
                    </span>
                    {on ? <span className="shrink-0 text-[0.7778rem] font-extrabold text-green">شغال عليها</span> : null}
                  </button>
                )
              })}
            </div>
            <button type="button" onClick={() => { setFarmSheet(false); editFarm() }} disabled={busyFarm}
              className="mb-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line text-[0.8333rem] font-extrabold text-ink-2">
              بيانات المزرعة (الاسم وصاحبها وتليفونه)
            </button>
            <AddButton onClick={() => { setFarmSheet(false); addFarm() }} disabled={busyFarm}>ضيف مزرعة</AddButton>
            {manyFarms ? (
              <button type="button" onClick={removeFarm} disabled={busyFarm}
                className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-clay">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-clay-soft"><Icon name="x" size={15} /></span>
                <span className="text-[0.8333rem] font-bold">امسح المزرعة دي</span>
              </button>
            ) : null}
            {!manyFarms ? (
              <p className="mt-3 text-[0.7778rem] font-semibold text-ink-3">
                عندك مزرعة واحدة دلوقتي. لو بتدير أكتر من مزرعة، ضيف التانية وهتلاقي الاتنين هنا.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <SheetHost />
      {/* الرسائل: كانت بتتبني على شاشة الدخول بس، فكل تأكيد أو غلطة بعد الدخول كان بيضيع */}
      <ToastHost />
    </div>
  )
}
