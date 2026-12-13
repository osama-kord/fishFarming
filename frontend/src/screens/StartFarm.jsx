// بداية المزرعة من شاشة واحدة: اسم المزرعة وصاحبها، وتحتها أحواضها (اسم ومساحة ونوع)
// كلها بتتحفظ مرة واحدة. مفيش معالج خطوة خطوة يضيّع اللي كتبه، والشاشة مظبوطة للإيد الواحدة.
import { useState } from 'react'
import Icon from '../components/Icon'
import { showToast } from '../components/ui'
import { startFarm } from '../lib/api'

const SPECIES = ['بلطي', 'بوري', 'قشر بياض', 'مبري', 'خناين', 'لبيس', 'شر']
const input = 'w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[1rem] font-semibold text-ink outline-none focus:border-gold'
const label = 'mb-1 block text-[0.7778rem] font-extrabold text-ink-3'

let seq = 1
const blankPond = (n) => ({ key: `p${seq++}`, name: `حوض ${n}`, feddan: '', species: '' })

export default function StartFarm({ onDone, onCancel }) {
  const [name, setName] = useState('')
  const [owner, setOwner] = useState('')
  const [phone, setPhone] = useState('')
  const [place, setPlace] = useState('')
  const [ponds, setPonds] = useState(() => [blankPond(1)])
  // الأحواض مستقلة ولا مفتوحة على بعضها — ده بيغيّر فين بتتسجل أرقام السمك
  const [pondMode, setPondMode] = useState('separate')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const setPond = (key, patch) => setPonds((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  const addPond = () => setPonds((list) => [...list, blankPond(list.length + 1)])
  const removePond = (key) => setPonds((list) => (list.length > 1 ? list.filter((p) => p.key !== key) : list))
  const totalFeddan = ponds.reduce((s, p) => s + (Number(p.feddan) > 0 ? Number(p.feddan) : 0), 0)

  const save = async () => {
    setErr('')
    if (!name.trim()) { setErr('اكتب اسم المزرعة'); return }
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i]
      if (!String(p.name).trim()) { setErr(`اكتب اسم الحوض رقم ${i + 1}`); return }
      if (!(Number(p.feddan) > 0)) { setErr(`اكتب مساحة «${p.name}» بالفدان`); return }
    }
    setBusy(true)
    try {
      await startFarm({
        name: name.trim(), owner: owner.trim(), phone: phone.trim(), place: place.trim(),
        pond_mode: pondMode,
        ponds: ponds.map((p) => ({ name: String(p.name).trim(), feddan: Number(p.feddan), species: String(p.species).trim() })),
      })
      showToast('المزرعة اتفتحت بأحواضها')
      if (onDone) onDone()
      else location.reload()
    } catch (e) {
      setErr(e?.message || 'مش قادر أفتح المزرعة')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-paper">
      <div className="mx-auto w-full max-w-[430px] px-[18px] pb-28 pt-4">
        <div className="flex items-center gap-2">
          {onCancel ? (
            <button type="button" onClick={onCancel} aria-label="إلغاء"
              className="grid h-10 w-10 place-items-center rounded-full border border-line bg-surface text-ink-2">
              <Icon name="x" size={16} />
            </button>
          ) : null}
          <p className="text-[1.2222rem] font-extrabold">ابدأ مزرعتك</p>
        </div>
        <p className="mt-1 text-[0.8333rem] font-semibold leading-6 text-ink-3">
          اكتب بيانات المزرعة، وضيف أحواضها تحت — الاسم والمساحة بالفدان ونوع السمك. كله بيتحفظ مرة واحدة.
        </p>

        <div className="mt-4 grid gap-3">
          <div>
            <label className={label} htmlFor="sf-name">اسم المزرعة</label>
            <input id="sf-name" className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="مزرعة البركة" autoComplete="off" />
          </div>
          <div>
            <label className={label} htmlFor="sf-owner">صاحب المزرعة</label>
            <input id="sf-owner" className={input} value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="الاسم اللي يطلع في الفاتورة" autoComplete="off" />
          </div>
          <div>
            <label className={label} htmlFor="sf-phone">تليفونه (اختياري)</label>
            <input id="sf-phone" className={input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" inputMode="tel" autoComplete="off" />
          </div>
          <div>
            <label className={label} htmlFor="sf-place">المكان (اختياري)</label>
            <input id="sf-place" className={input} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="المنصورة" autoComplete="off" />
          </div>
        </div>

        <div className="mt-6 flex items-baseline justify-between">
          <p className="text-[1rem] font-extrabold">الأحواض</p>
          <p className="text-[0.7778rem] font-semibold text-ink-3">
            {ponds.length} {ponds.length === 1 ? 'حوض' : 'أحواض'}
            {totalFeddan > 0 ? ` · ${totalFeddan} فدان` : ''}
          </p>
        </div>

        <div className="mt-2 grid gap-2.5">
          {ponds.map((p, i) => (
            <div key={p.key} className="rounded-2xl border border-line bg-surface p-3">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-green-soft text-[0.8333rem] font-extrabold text-green">{i + 1}</span>
                <input aria-label={`اسم الحوض ${i + 1}`} className={input} value={p.name}
                  onChange={(e) => setPond(p.key, { name: e.target.value })} placeholder={`حوض ${i + 1}`} autoComplete="off" />
                {ponds.length > 1 ? (
                  <button type="button" onClick={() => removePond(p.key)} aria-label={`امسح الحوض ${i + 1}`}
                    className="grid h-9 w-9 flex-none place-items-center rounded-lg border border-line text-clay">
                    <Icon name="x" size={13} />
                  </button>
                ) : null}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <label className={label} htmlFor={`sf-fed-${p.key}`}>المساحة (فدان)</label>
                  <input id={`sf-fed-${p.key}`} className={input} value={p.feddan} inputMode="decimal"
                    onChange={(e) => setPond(p.key, { feddan: e.target.value })} placeholder="2" autoComplete="off" />
                </div>
                <div>
                  <label className={label} htmlFor={`sf-sp-${p.key}`}>نوع السمك</label>
                  <input id={`sf-sp-${p.key}`} className={input} value={p.species} list="sf-species"
                    onChange={(e) => setPond(p.key, { species: e.target.value })} placeholder="بلطي" autoComplete="off" />
                </div>
              </div>
            </div>
          ))}
        </div>
        <datalist id="sf-species">
          {SPECIES.map((s) => <option key={s} value={s} />)}
        </datalist>

        <button type="button" onClick={addPond}
          className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[0.8333rem] font-extrabold text-deep-ink">
          <Icon name="plus" size={14} /> ضيف حوض
        </button>

        <div className="mt-6">
          <p className="text-[1rem] font-extrabold">الأحواض دي إيه؟</p>
          <div className="mt-2 grid gap-2">
            {[
              { key: 'separate', title: 'كل حوض لوحده', line: 'كل حوض ليه دورته وتسكينه وعلفه ومصاريفه وبيعه، والسمك ينفع يتنقل بين حوض وحوض.' },
              { key: 'open', title: 'مفتوحة على بعضها', line: 'المزرعة وحدة واحدة: العدد والوزن والعلف والمصاريف والبيع بيتسجلوا على المزرعة، مش على حوض حوض، لأن السمك بيتنقل بينهم.' },
            ].map((o) => (
              <button key={o.key} type="button" onClick={() => setPondMode(o.key)}
                className={`rounded-2xl border p-3 text-start ${pondMode === o.key ? 'border-green bg-green-soft' : 'border-line bg-surface'}`}>
                <span className="flex items-center gap-2">
                  <span className={`grid h-5 w-5 place-items-center rounded-full border ${pondMode === o.key ? 'border-green bg-green text-white' : 'border-line'}`}>
                    {pondMode === o.key ? <Icon name="check" size={12} /> : null}
                  </span>
                  <b className="text-[0.9444rem] font-extrabold">{o.title}</b>
                </span>
                <span className="mt-1 block text-[0.7778rem] font-semibold leading-6 text-ink-3">{o.line}</span>
              </button>
            ))}
          </div>
        </div>

        {err ? <p className="mt-3 rounded-xl bg-clay-soft px-3 py-2 text-[0.8333rem] font-bold text-clay">{err}</p> : null}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-paper/95 px-[18px] py-3 backdrop-blur">
        <div className="mx-auto w-full max-w-[430px]">
          <button type="button" onClick={save} disabled={busy}
            className="min-h-12 w-full rounded-xl bg-deep text-[1rem] font-extrabold text-white disabled:opacity-60">
            {busy ? 'بيتحفظ…' : 'احفظ المزرعة وأحواضها'}
          </button>
        </div>
      </div>
    </div>
  )
}
