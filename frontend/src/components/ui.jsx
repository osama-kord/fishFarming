import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Num, Money, today } from '../lib/format'
import Icon from './Icon'
import { shrink } from '../lib/photo'

/* ── surfaces ─────────────────────────────────────────────── */
export function Card({ children, className = '', as: Tag = 'div', ...rest }) {
  return (
    <Tag className={`rounded-3xl border border-line bg-surface shadow-[0_10px_30px_-18px_rgba(10,54,38,0.35)] ${className}`} {...rest}>
      {children}
    </Tag>
  )
}

export function SectionHead({ title, note, action, onAction }) {
  return (
    <div className="mt-4 mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-5">
      <h2 className="min-w-0 text-[1.1111rem] font-extrabold tracking-tight">{title}</h2>
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 whitespace-nowrap">
        {note ? <span className="text-[0.7778rem] font-semibold text-ink-3">{note}</span> : null}
        {action ? (
          <button type="button" onClick={onAction} className="text-[0.7778rem] font-bold text-green">
            {action}
          </button>
        ) : null}
      </div>
    </div>
  )
}

/* زرار اختيار جوّه مجموعة: المختار بيتلوّن بلون العلامة ونصّه أبيض/غامق حسب الوضع،
   وغير المختار ليه حد ظاهر عشان المجموعة تبان ٣ اختيارات مش ٢. */
export function Choice({ selected, onClick, children, size = 'md', className = '', style }) {
  const sizes = { md: 'min-h-11 text-[0.7778rem]', lg: 'min-h-12 text-[0.8333rem]' }
  return (
    <button type="button" onClick={onClick} aria-pressed={selected ? 'true' : 'false'} style={style}
      className={`flex ${sizes[size]} min-w-0 flex-1 items-center justify-center whitespace-normal break-words rounded-lg border px-1 py-1 text-center font-extrabold leading-tight transition-colors ${selected ? 'border-pick bg-pick text-pick-ink' : 'border-ink-3/40 bg-surface text-ink-2'} ${className}`}>
      {children}
    </button>
  )
}

export function Stat({ label, value, unit, sub, tone = '', size = 'md', className = '' }) {
  const sizes = { md: 'text-[1.2222rem]', lg: 'text-[1.5556rem]', sm: 'text-[1rem]' }
  return (
    <div className={className}>
      <div className="text-[0.7778rem] font-semibold text-ink-3">{label}</div>
      <div className={`mt-0.5 font-extrabold ${sizes[size]} ${tone}`}>
        <Money value={value} currency={unit} />
      </div>
      {sub ? <div className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{sub}</div> : null}
    </div>
  )
}

export function Pill({ children, tone = 'neutral' }) {
  const tones = {
    neutral: 'bg-paper-2 text-ink-2',
    green: 'bg-green-soft text-green',
    clay: 'bg-clay-soft text-clay',
    gold: 'bg-gold-soft text-gold',
    sky: 'bg-sky-soft text-sky',
  }
  return <span className={`rounded-full px-2.5 py-[3px] text-[0.7778rem] font-bold ${tones[tone]}`}>{children}</span>
}

export function Bar({ parts, height = 6 }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  return (
    <div className="flex overflow-hidden rounded-full bg-line-2" style={{ height }}>
      {parts.map((p) => (
        <i key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
      ))}
    </div>
  )
}

// مصاريف الدورة اللي مش حركة: إيجار الأرض من المستحقات، والسولار من سجلات الموتورات،
// والعلف من المخزن. السطر ده بيخلي التكلفة قابلة للتتبع من الشاشة نفسها.
export function CostSources({ extras, className = '' }) {
  const rows = [
    ['إيجار', Number(extras?.rent) || 0],
    ['سولار', Number(extras?.diesel) || 0],
    ['علف من المخزن', Number(extras?.feedCost) || 0],
  ].filter(([, v]) => v > 0)
  if (!rows.length) return null
  return (
    <p className={`text-[0.7778rem] font-semibold leading-relaxed text-ink-3 ${className}`}>
      كمان على الدورة دي مصاريف مش مسجّلة كحركة:{' '}
      {rows.map(([label, v], i) => (
        <span key={label}>
          {i ? ' · ' : ''}{label} <Money value={v} currency="" />
        </span>
      ))}
      {' '}— بتتجمّع من المستحقات المدفوعة وسجلات السولار ومخزن العلف.
    </p>
  )
}

export function EmptyState({ icon = 'pond', title, line, action, onAction, actionIcon = 'plus' }) {
  return (
    <div className="mx-5 rounded-3xl border border-line bg-surface px-6 pb-8 pt-7 text-center shadow-[0_10px_30px_-18px_rgba(10,54,38,0.35)]">
      <div className="relative mx-auto grid h-[68px] w-[68px] place-items-center">
        <span className="absolute inset-0 rounded-[22px] bg-green-soft" aria-hidden="true" />
        <span className="absolute inset-[7px] rounded-[16px] border border-green/20" aria-hidden="true" />
        <span className="relative text-green"><Icon name={icon} size={32} stroke={1.5} /></span>
      </div>
      <p className="mt-3 text-[1rem] font-extrabold">{title}</p>
      {line ? <p className="mt-1 text-[0.8333rem] font-semibold leading-6 text-ink-3">{line}</p> : null}
      {action ? (
        <button type="button" onClick={onAction}
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-deep px-4 text-[0.8333rem] font-bold text-white">
          <Icon name={actionIcon} size={16} /> {action}
        </button>
      ) : null}
    </div>
  )
}

/* ورقة مفتوحة فوق الشاشة: بنعلّم الجسم إن فيه ورقة بتتطبع، فالباقي كله يختفي
   وقت الطباعة والورقة تطلع لوحدها على A4. */
export function printOverlay() {
  try {
    document.body.classList.add('printing-overlay')
    const done = () => {
      document.body.classList.remove('printing-overlay')
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    window.print()
    setTimeout(done, 1500)
  } catch { /* ignore */ }
}

/* ── toasts ───────────────────────────────────────────────── */
let pushToast = null
let seq = 0
export function showToast(message, type = 'success') {
  if (pushToast) pushToast({ id: (seq += 1), message, type })
}

export function ToastHost() {
  const [items, setItems] = useState([])
  useEffect(() => {
    let timer = null
    // رسالة واحدة بس على الشاشة: الجديدة بتبدّل اللي قبلها بدل ما تتراكم فوقها
    pushToast = (t) => {
      setItems([t])
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setItems([]), t.type === 'error' ? 5000 : 3200)
    }
    return () => { pushToast = null; if (timer) clearTimeout(timer) }
  }, [])
  if (!items.length) return null
  return (
    <div role="status" aria-live="polite"
      className="no-print pointer-events-none fixed inset-x-0 top-3 z-[90] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div key={t.id}
          className={`toast-in pointer-events-auto flex max-w-sm items-start gap-2 rounded-2xl px-4 py-3 text-[0.8333rem] font-bold text-white shadow-2xl ${t.type === 'error' ? 'bg-clay text-clay-ink' : 'bg-deep'}`}>
          <Icon name={t.type === 'error' ? 'alert' : 'check'} size={16} className={t.type === 'error' ? '' : 'text-gold'} />
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  )
}

/* ── sheets: a promise, not a component tree ───────────────── */
let showSheet = null
export function openSheet(spec) {
  return new Promise((resolve) => {
    if (!showSheet) { resolve(null); return }
    showSheet({ ...spec, resolve })
  })
}
export async function askConfirm(message, { title = 'تأكيد', danger = false, confirmLabel = 'تأكيد' } = {}) {
  const r = await openSheet({ title, description: message, fields: [], tone: danger ? 'danger' : 'primary', submitLabel: confirmLabel, onSubmit: async () => true })
  return r === true
}

const field = 'w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[1rem] font-semibold text-ink outline-none focus:border-gold'

// القوايم اللي بتطول مع الوقت (حركات، علف، مناوبات): بنرسم أول دفعة بس والباقي بزرار.
// الشاشة تفتح بسرعة، والتمرير ما يبقاش كيلومترات لحد ما يوصل للسطر اللي عايزه.
export function usePaged(total, step = 40) {
  const [cap, setCap] = useState(step)
  useEffect(() => { setCap(step) }, [total, step])
  return {
    cap: Math.min(cap, total),
    more: Math.max(0, total - cap),
    grow: () => setCap((c) => c + step),
  }
}

export function MoreButton({ more, onClick }) {
  if (!more) return null
  return (
    <button type="button" onClick={onClick}
      className="mt-2 min-h-11 w-full rounded-xl border border-line bg-surface text-[0.8333rem] font-extrabold text-deep-ink">
      شوف الباقي · {more.toLocaleString('en-US')}
    </button>
  )
}

// مسودة الشيت: لو الصفحة اتعملها تحميل (شبكة قطعت، أو المتصفح قفل التاب وهو بيكتب)
// اللي كتبه يرجع له لما يفتح نفس الشيت تاني في نص ساعة. أي حفظ أو إلغاء بيمسح المسودة.
const DRAFT_KEY = 'ff_draft:'
const DRAFT_TTL = 30 * 60 * 1000
function readDraft(title) {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY + title)
    if (!raw) return null
    const j = JSON.parse(raw)
    if (!j || !j.values || Date.now() - (j.at || 0) > DRAFT_TTL) { sessionStorage.removeItem(DRAFT_KEY + title); return null }
    return j.values
  } catch { return null }
}
function writeDraft(title, values) {
  try {
    const keep = {}
    for (const [k, v] of Object.entries(values || {})) if (typeof v === 'string' || typeof v === 'number') keep[k] = v
    sessionStorage.setItem(DRAFT_KEY + title, JSON.stringify({ at: Date.now(), values: keep }))
  } catch { /* ignore */ }
}
function clearDraft(title) { try { if (title) sessionStorage.removeItem(DRAFT_KEY + title) } catch { /* ignore */ } }

// تاريخ بيتكتب بالإيد: يوم/شهر/سنة على الشاشة، والقيمة اللي بتتخزن في الشيت ISO.
// تقويم النظام مش بيتصور في التسجيل ومش واضح على الموبايل، والقلم أسرع منه في التسجيل.
function isoToText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''))
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}
function textToIso(text) {
  const d = String(text || '').replace(/[^\d]/g, '')
  if (d.length !== 8) return ''
  const day = Number(d.slice(0, 2)); const mon = Number(d.slice(2, 4)); const yr = Number(d.slice(4))
  if (yr < 2000 || yr > 2100 || mon < 1 || mon > 12 || day < 1 || day > 31) return ''
  const dt = new Date(Date.UTC(yr, mon - 1, day))
  if (dt.getUTCDate() !== day || dt.getUTCMonth() !== mon - 1) return ''
  return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function DateField({ name, value, onISO, invalid }) {
  const [text, setText] = useState(isoToText(value))
  const last = useRef(isoToText(value))
  useEffect(() => {
    const t = isoToText(value)
    if (t !== last.current) { last.current = t; setText(t) }
  }, [value])
  return (
    <input id={`s-${name}`} name={name} data-field={name} inputMode="numeric" dir="ltr" autoComplete="off"
      value={text} placeholder="يوم/شهر/سنة"
      onChange={(e) => {
        const raw = e.target.value
        setText(raw)
        const iso = textToIso(raw)
        last.current = isoToText(iso)
        onISO(iso)
      }}
      aria-invalid={invalid ? 'true' : undefined}
      className={`${field} ${invalid ? 'border-clay' : ''}`} />
  )
}

function optLabel(f, value) {
  for (const o of f.options || []) {
    const val = typeof o === 'string' ? o : o.value
    if (String(val) === String(value ?? '')) return typeof o === 'string' ? o : o.label
  }
  return ''
}

export function SheetHost() {
  const [spec, setSpec] = useState(null)
  const [values, setValues] = useState({})
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  // المسح خطوتين: أول دوسة بتسلّح الزرار، والتانية بتمسح
  const [delArmed, setDelArmed] = useState(false)
  // القايمة المفتوحة على الشاشة: واحدة بس في المرة
  const [openPick, setOpenPick] = useState(null)
  // اسم النوع الجديد اللي بيتكتب جوّه الشيت نفسه
  const [newNames, setNewNames] = useState({})
  // الشيت بيفتح بأنيميشن نص ثانية تقريبًا. الزرار ما يشتغلش غير لما يستقر،
  // عشان دبلة سريعة على الموبايل ما تحصلش على "امسح" وهي لسه بتطلع.
  const [ready, setReady] = useState(false)
  const panel = useRef(null)

  useEffect(() => {
    showSheet = (next) => {
      const init = {}
      for (const f of next.fields || []) init[f.name] = f.defaultValue ?? ''
      const draft = next.title ? readDraft(next.title) : null
      let restored = false
      if (draft) {
        for (const k of Object.keys(init)) {
          if (draft[k] !== undefined && draft[k] !== '') { init[k] = draft[k]; restored = true }
        }
      }
      setValues(init); setErrors({}); setBusy(false); setDelArmed(false); setOpenPick(null); setSpec(next)
      if (restored) showToast('رجّعت اللي كنت كتبته')
    }
    return () => { showSheet = null }
  }, [])

  useEffect(() => {
    if (!spec) { setReady(false); return undefined }
    setReady(false)
    const el = panel.current
    let done = false
    const finish = () => { if (!done) { done = true; setReady(true) } }
    if (el) el.addEventListener('animationend', finish)
    const timer = setTimeout(finish, 400)
    return () => { clearTimeout(timer); if (el) el.removeEventListener('animationend', finish) }
  }, [spec])

  useEffect(() => {
    if (!spec) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape' && !busy) close(null) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  })

  // المسودة بتتسجل مع كل حرف، عشان التحميل المفاجئ ما يضيعش اللي اتكتب
  useEffect(() => { if (spec) writeDraft(spec.title, values) }, [values, spec])

  const close = (result) => { if (!spec) return; clearDraft(spec.title); spec.resolve(result); setSpec(null) }

  if (!spec) return null
  const danger = spec.tone === 'danger'

  const submit = async (e) => {
    e.preventDefault()
    if (busy || !ready) return
    // الصورة: بنقراها من الإنبوت نفسه وقت الحفظ كمان، عشان لو المتصفح ما بعتش التغيير
    // الحركة تتسجل بالصورة اللي اختارها، وما تتسجلش من غيرها وهي موجودة.
    const vals = { ...values }
    for (const f of spec.fields || []) {
      if (f.type !== 'photo' || vals[f.name]) continue
      const el = document.getElementById(`s-${f.name}`)
      const file = el && el.files && el.files[0]
      if (!file) continue
      try { vals[f.name] = await shrink(file) } catch { /* الحركة تتسجل من غير صورة */ }
    }
    const errs = {}
    for (const f of spec.fields || []) {
      const need = typeof f.required === 'function' ? f.required(vals) : !!f.required
      if (need && !String(vals[f.name] ?? '').trim()) errs[f.name] = 'الحقل ده مطلوب'
    }
    // تاريخ في المستقبل: أي شيت بيسجل حاجة حصلت خلاص ما يقبلش تاريخ بعد النهاردة.
    // الميعاد اللي لسه جاي (زي استحقاق أو مناوبة مجدولة) بيتعلّم بـ allowFuture.
    if (!spec.allowFuture) {
      const t = today()
      for (const f of spec.fields || []) {
        if (f.type !== 'date' || f.allowFuture) continue
        const v = String(vals[f.name] ?? '').trim()
        if (v && v > t) errs[f.name] = 'التاريخ ما يعدّيش النهاردة'
      }
    }
    if (Object.keys(errs).length) { setErrors(errs); return }
    setBusy(true)
    try {
      const out = await spec.onSubmit(vals)
      // بعد الحفظ: الصورة تترفع لوحدها، ولو فشلت الحركة تفضل مسجلة
      if (spec.afterSave) {
        try { await spec.afterSave(vals, out) } catch (err) { showToast(err?.message || 'الصورة ما اترفعتش', 'error') }
      }
      clearDraft(spec.title); setSpec(null); spec.resolve(out ?? true)
    } catch (err) {
      const known = new Set((spec.fields || []).map((f) => f.name))
      const onScreen = err && err.fieldErrors && Object.keys(err.fieldErrors).some((k) => known.has(k))
      if (onScreen) setErrors(err.fieldErrors)
      else showToast(err?.message || 'حصلت مشكلة', 'error')
    }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4" onClick={() => !busy && close(null)}>
      <form ref={panel} onSubmit={submit} noValidate onClick={(e) => e.stopPropagation()}
        className="sheet-panel max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl sm:max-w-md sm:rounded-2xl"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
        <h3 className="text-[1.1111rem] font-extrabold">{spec.title}</h3>
        {spec.description ? <p className="mt-1.5 whitespace-pre-line text-[0.8333rem] font-semibold leading-6 text-ink-2">{spec.description}</p> : null}
        {(spec.fields || []).length ? (
          <div className="mt-4 grid gap-3">
            {spec.fields.filter((f) => !f.showIf || f.showIf(values)).map((f) => (
              <div key={f.name}>
                <label htmlFor={`s-${f.name}`} className="mb-1 block text-[0.8333rem] font-bold text-ink-2">{f.label}</label>
                {f.type === 'chips' ? (
                  <div>
                    <div className="flex flex-wrap gap-1.5">
                      {(f.options || []).map((o) => {
                        const val = typeof o === 'string' ? o : o.value
                        const lab = typeof o === 'string' ? o : o.label
                        const cur = Array.isArray(values[f.name]) ? values[f.name] : []
                        const on = cur.includes(val)
                        return (
                          <button key={val} type="button" data-chip={val} aria-pressed={on ? 'true' : 'false'}
                            onClick={() => {
                              const next = on ? cur.filter((x) => x !== val) : [...cur, val]
                              setValues({ ...values, [f.name]: next })
                              if (errors[f.name]) setErrors({ ...errors, [f.name]: undefined })
                            }}
                            className={`min-h-9 rounded-full border px-3 text-[0.8333rem] font-bold ${on ? 'border-pick bg-pick text-pick-ink' : 'border-line bg-paper text-ink-2'}`}>
                            {on ? '✓ ' : ''}{lab}
                          </button>
                        )
                      })}
                      {f.allowNew ? (
                        <span className="flex items-center gap-1.5">
                          <input
                            value={newNames[f.name] || ''}
                            onChange={(e) => setNewNames({ ...newNames, [f.name]: e.target.value })}
                            placeholder="نوع جديد"
                            aria-label="نوع جديد"
                            className="min-h-9 w-28 rounded-full border border-dashed border-line bg-paper px-3 text-[0.8333rem] font-bold text-ink outline-none focus:border-gold" />
                          <button type="button" data-new-option={f.name}
                            onClick={async () => {
                              if (!f.onNew) return
                              const clean = String(newNames[f.name] || '').trim()
                              if (!clean) return
                              try {
                                await f.onNew(clean)
                                const cur = Array.isArray(values[f.name]) ? values[f.name] : []
                                setValues({ ...values, [f.name]: cur.includes(clean) ? cur : [...cur, clean] })
                                setNewNames({ ...newNames, [f.name]: '' })
                              } catch (e) { showToast(e?.message || 'النوع ما اتضافش', 'error') }
                            }}
                            className="min-h-9 rounded-full border border-line px-3 text-[0.8333rem] font-bold text-green">
                            + ضيف
                          </button>
                        </span>
                      ) : null}
                    </div>
                    {f.hint ? <p className="mt-1 text-[0.7778rem] font-semibold leading-5 text-ink-3">{f.hint}</p> : null}
                  </div>
                ) : f.type === 'select' ? (
                  <div>
                    <button type="button" id={`s-${f.name}`} data-field={f.name}
                      aria-haspopup="listbox" aria-expanded={openPick === f.name ? 'true' : 'false'}
                      onClick={() => setOpenPick(openPick === f.name ? null : f.name)}
                      className={`${field} flex items-center justify-between gap-2 text-start ${errors[f.name] ? 'border-clay' : ''}`}>
                      <span className={`min-w-0 break-words ${values[f.name] ? '' : 'text-ink-3'}`}>
                        {optLabel(f, values[f.name]) || f.placeholder || 'اختار من القايمة'}
                      </span>
                      <Icon name="back" size={16} className="flex-none rotate-[-90deg] text-ink-3" />
                    </button>
                    {openPick === f.name ? (
                      <div role="listbox"
                        className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface shadow-sm">
                        {(f.options || []).map((o) => {
                          const val = typeof o === 'string' ? o : o.value
                          const lab = typeof o === 'string' ? o : o.label
                          const sel = String(values[f.name] ?? '') === String(val)
                          return (
                            <button key={val} type="button" role="option" data-opt={val} aria-selected={sel ? 'true' : 'false'}
                              onClick={() => {
                                setValues({ ...values, [f.name]: val })
                                setOpenPick(null)
                                if (errors[f.name]) setErrors({ ...errors, [f.name]: undefined })
                              }}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-3 text-start text-[0.9444rem] font-bold ${sel ? 'bg-pick text-pick-ink' : 'text-ink-2'}`}>
                              <span className="min-w-0 break-words">{lab}</span>
                              {sel ? <Icon name="check" size={15} className="flex-none" /> : null}
                            </button>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : f.type === 'date' ? (
                  <DateField name={f.name} value={values[f.name] ?? ''} invalid={!!errors[f.name]}
                    onISO={(iso) => { setValues({ ...values, [f.name]: iso }); if (errors[f.name]) setErrors({ ...errors, [f.name]: undefined }) }} />
                ) : f.type === 'photo' ? (
                  <div>
                    <input id={`s-${f.name}`} name={f.name} type="file" accept="image/*" capture="environment"
                      onChange={async (e) => {
                        const file = e.target.files && e.target.files[0]
                        if (!file) return
                        try {
                          const small = await shrink(file)
                          setValues((prev) => ({ ...prev, [f.name]: small }))
                        } catch (err) { showToast(err?.message || 'مش قادر أقرا الصورة', 'error') }
                      }}
                      className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[0.8333rem] font-semibold text-ink-2" />
                    {values[f.name] ? (
                      <img src={URL.createObjectURL(values[f.name])} alt="الصورة اللي هتترفع" className="mt-2 h-24 w-24 rounded-xl object-cover" />
                    ) : null}
                  </div>
                ) : (
                  <input id={`s-${f.name}`} name={f.name} value={values[f.name] ?? ''} placeholder={f.placeholder}
                    type={f.type === 'date' ? 'date' : f.type === 'password' ? 'password' : 'text'}
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    autoComplete={f.type === 'password' ? 'new-password' : undefined}
                    dir={f.type === 'number' || f.type === 'date' || f.type === 'password' || f.ltr ? 'ltr' : undefined}
                    onChange={(e) => { setValues({ ...values, [f.name]: e.target.value }); if (errors[f.name]) setErrors({ ...errors, [f.name]: undefined }) }}
                    aria-invalid={errors[f.name] ? 'true' : undefined}
                    className={`${field} ${errors[f.name] ? 'border-clay' : ''}`} />
                )}
                {f.hint && !errors[f.name] ? <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">{f.hint}</p> : null}
                {errors[f.name] ? <p className="mt-1 text-[0.7778rem] font-bold text-clay">{errors[f.name]}</p> : null}
              </div>
            ))}
          </div>
        ) : null}
        {spec.liveTotal && spec.liveTotal(values) ? (
          <div className="mt-3 rounded-xl bg-green-soft px-3.5 py-2.5 text-[0.8333rem] font-extrabold text-green">
            {spec.liveTotal(values)}
          </div>
        ) : null}
        {spec.liveWarn && spec.liveWarn(values) ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-clay-soft px-3.5 py-2.5 text-[0.8333rem] font-bold leading-5 text-clay">
            <Icon name="alert" size={15} />
            <span>{spec.liveWarn(values)}</span>
          </div>
        ) : null}
        {spec.onDelete ? (
          <button type="button" disabled={busy}
            onClick={async () => {
              if (!delArmed) { setDelArmed(true); return }
              setBusy(true)
              try { await spec.onDelete(); close(null) } catch (err) { setBusy(false); setDelArmed(false); showToast(err?.message || 'مش قادر أمسح دلوقتي', 'error') }
            }}
            className={`mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border text-[0.8889rem] font-extrabold disabled:opacity-60 ${
              delArmed ? 'border-clay bg-clay text-clay-ink' : 'border-clay/50 bg-clay-soft text-clay'}`}>
            <Icon name="x" size={15} /> {delArmed ? 'متأكد؟ دوس تاني وامسح' : (spec.deleteLabel || 'امسح الحركة')}
          </button>
        ) : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" disabled={busy} onClick={() => close(null)}
            className="min-h-11 rounded-xl border border-line px-5 text-[0.8333rem] font-bold text-ink-2 disabled:opacity-50">إلغاء</button>
          <button type="submit" disabled={busy || !ready}
            className={`min-h-11 rounded-xl px-5 text-[0.8333rem] font-extrabold text-white disabled:opacity-60 ${danger ? 'bg-clay text-clay-ink' : 'bg-deep'}`}>
            {busy ? '…' : spec.submitLabel || 'تأكيد'}
          </button>
        </div>
      </form>
    </div>
  )
}

export function LoadState({ error, onRetry }) {
  if (error && typeof console !== 'undefined') console.warn('load failed', error)
  if (!error) return <div className="px-5 py-10 text-[0.8333rem] font-semibold text-ink-3">بيتحمّل…</div>
  return (
    <div className="px-5 py-8">
      <Card className="p-4 text-center">
        <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-clay-soft text-clay"><Icon name="alert" size={18} /></div>
        <p className="mt-2 text-[1rem] font-extrabold">مش عارف أجيب بيانات المزرعة</p>
        <p className="mt-1 text-[0.7778rem] font-semibold leading-5 text-ink-3">حصلت مشكلة في الاتصال بالسيرفر. جرّب تاني بعد لحظة.</p>
        <button type="button" onClick={onRetry}
          className="mt-3 min-h-10 rounded-xl bg-deep px-4 text-[0.8333rem] font-extrabold text-white">جرّب تاني</button>
      </Card>
    </div>
  )
}

// صورة بكامل الشاشة: بتتفتح من سطر الحركة وتتقفل بالضغط.
// بترسم على body مباشرة: الشاشة اللي فيها السجل عليها animation بتحوّل،
// وأي transform على الأب بيخلّي fixed تتقاس عليه بدل الشاشة، فالصورة تطلع بره الشوفة.
export function Lightbox({ src, onClose }) {
  if (!src) return null
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/85 p-4" onClick={onClose}>
      <img src={src} alt="صورة الحركة" className="max-h-full max-w-full rounded-2xl object-contain" />
      <button type="button" aria-label="اقفل الصورة" onClick={onClose}
        className="absolute end-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white">
        <Icon name="x" size={18} />
      </button>
    </div>,
    document.body,
  )
}
