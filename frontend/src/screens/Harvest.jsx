import { useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, showToast, openSheet, askConfirm, LoadState, EmptyState } from '../components/ui'
import { Num, Counted, NOUN, arDate, money, today } from '../lib/format'
import {
  bootstrap, addGrade, updateGrade, deleteGrade,
  addHarvest, deleteHarvest, addTruck, deleteTruck, addHarvestLine, updateHarvestLine, deleteHarvestLine,
  setTruckPaid, setTruckEmpty, setTruckBroker, payReceivable, listOptions, closeHarvest,
} from '../lib/api'
import InvoiceOverlay from '../components/Invoice'
import { useData } from '../lib/useData'

// أنواع العربيات جاية من قوايم المزرعة. النوع ليه كود محفوظ (truck/barrel)
// فالاسم في الليستة بيتطابق بالكود، وأي بند جديد بيتعامل على إنه تلاجة.
const truckOptions = () => listOptions('truck', [{ value: 'truck', label: 'تلاجة' }, { value: 'barrel', label: 'براميل' }], 'truck')

const num = (n) => Number(n || 0).toLocaleString('en-US')
const plain = (n) => {
  const v = Number(n || 0)
  return Number.isInteger(v) ? num(v) : v.toLocaleString('en-US', { maximumFractionDigits: 1 })
}
const kgText = (n) => `${plain(n)} كجم`

// الواتس والرسايل: التطبيق بيفتح رسالة جاهزة وهو بيبعتها بنفسه. مفيش بعت من عندنا.
function phoneDigits(phone) {
  return String(phone || '').replace(/[^\d]/g, '')
}
function waLink(phone, text) {
  const d = phoneDigits(phone)
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}
function smsLink(phone, text) {
  return `sms:${String(phone || '').replace(/\s/g, '')}&body=${encodeURIComponent(text)}`
}

function truckMessage(t, day) {
  const what = t.kind === 'barrel'
    ? `${plain(t.barrels)} برميل (${plain(t.boxes)} بوكسة)`
    : 'تلاجة'
  const lines = (t.lines || []).map((l) => `${l.grade}${l.species ? ` ${l.species}` : ''}: ${plain(l.boxes)} بوكسة`)
  return `أهلاً ${t.owner}، طلعة ${arDate(day.date)} في ${day.pond} — ${what}، ${plain(t.boxes)} بوكسة${lines.length ? ` (${lines.join('، ')})` : ''}.`
}

// الطلعة: يوم الحصاد. العربيات اللي جت، وكل عربية شالت إيه بالدرجة والبوكسة.
// الفلوس مش هنا عن قصد: لحد ما يقول صاحب العربية بيدفع إمتى، الطلعة بتتسجل بوكسات وكيلو بس.
export default function Harvest() {
  const { d, error, reload, setD } = useData()
  const [open, setOpen] = useState(null)
  const [invoice, setInvoice] = useState(null)
  if (error || !d) return <LoadState error={error} onRetry={reload} />

  const days = d.harvests || []
  const grades = d.grades || []
  const ponds = d.ponds || []
  const types = (d.fishTypes || []).map((t) => (typeof t === 'string' ? t : t.name)).filter(Boolean)
  const refresh = async () => { const fresh = await bootstrap({ force: true }); setD(fresh) }

  // أسبوعه: آخر 7 يوم، والدرجات متجمعة زي ما هي في اليوم
  const weekFrom = (() => {
    const x = new Date(`${today()}T00:00:00`)
    x.setDate(x.getDate() - 6)
    return x.toISOString().slice(0, 10)
  })()
  const week = days.filter((h) => h.date >= weekFrom)
  const weekByGrade = {}
  for (const h of week) for (const g of h.byGrade || []) {
    weekByGrade[g.grade] = (weekByGrade[g.grade] || 0) + Number(g.boxes || 0)
  }
  const weekBoxes = week.reduce((s, h) => s + Number(h.boxes || 0), 0)
  const weekKg = week.reduce((s, h) => s + Number(h.kg || 0), 0)

  // سجل كل صاحب عربية: جت إمتى، وشالت إيه، ورجعت ولا لأ
  const owners = {}
  for (const h of days) for (const t of h.trucks || []) {
    const key = `${t.owner}·${phoneDigits(t.phone)}`
    if (!owners[key]) owners[key] = { owner: t.owner, phone: t.phone, visits: 0, boxes: 0, kg: 0, last: '', kinds: {}, lastEmpty: false }
    const o = owners[key]
    o.visits += 1
    if (!t.empty) {
      o.boxes += Number(t.boxes || 0)
      o.kg += Number(t.kg || 0)
    }
    if (h.date > o.last) { o.last = h.date; o.lastEmpty = !!t.empty }
    o.kinds[t.kind] = (o.kinds[t.kind] || 0) + 1
  }
  const ownerList = Object.values(owners).sort((a, b) => (a.last < b.last ? 1 : -1))

  const newDay = async () => {
    if (!ponds.length) { showToast('مفيش حوض مسجّل', 'error'); return }
    const r = await openSheet({
      title: 'طلعة جديدة',
      description: 'يوم الحصاد. بعد كده بتضيف العربيات اللي جت، وكل عربية شالت إيه.',
      fields: [
        ...(d.farm?.pondMode === 'open'
          // المزرعة المفتوحة: الطلعة على المزرعة كلها مش على حوض
          ? [{ name: 'pond_id', label: 'الحوض', type: 'select', hint: 'الأحواض مفتوحة على بعضها، فالحصاد بيتحسب على المزرعة.', options: [{ value: '', label: 'المزرعة كلها' }], defaultValue: '' }]
          : [{ name: 'pond_id', label: 'الحوض', type: 'select', options: ponds.map((p) => ({ value: String(p.id), label: p.name })), defaultValue: String(ponds[0].id) }]),
        { name: 'harvest_date', label: 'تاريخ الطلعة', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
        { name: 'box_kg', label: 'وزن البوكسة (كجم)', type: 'number', defaultValue: '25', hint: 'غالبًا 25 كجم. البوكس اللي في آخر العربية بوزن مختلف بتغيّره على السطر بتاعه.' },
        { name: 'note', label: 'ملاحظة (اختياري)', placeholder: 'طلعة أولى من الحوض' },
      ],
      submitLabel: 'ابدأ الطلعة',
      onSubmit: async (v) => { await addHarvest({ pond_id: v.pond_id ? +v.pond_id : null, harvest_date: v.harvest_date, box_kg: v.box_kg ? +v.box_kg : 25, note: v.note || null }); return v },
    })
    if (r) { showToast('الطلعة اتفتحت'); await refresh() }
  }

  const removeDay = async (h) => {
    const trucks = (h.trucks || []).length
    if (!(await askConfirm(`هتمسح طلعة ${arDate(h.date)}${trucks ? ` و${trucks} عربية تحتها` : ''}.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteHarvest(h.id); showToast('الطلعة اتمسحت'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  // قفل الطلعة: بيكتب بيعة لكل عربية محمّلة على اسم مشتريها. القفل مرة واحدة،
  // وبعدها السطور بتتظبط مع سطر البيعة، والبيعة مش بتتكتب باليد تاني.
  const closeTrip = async (h) => {
    const loaded = (h.trucks || []).filter((t) => !t.empty && Number(t.amount) > 0)
    const names = loaded.map((t) => t.owner).join('، ')
    const ok = await askConfirm(
      `هتتقفل طلعة ${arDate(h.date)} وتتكتب بيعة لكل عربية على اسم مشتريها: ${names}. الإجمالي ${money(h.amount)} جنيه هيدخل مبيعات الدورة، ومش هينفع تتكتب تاني باليد.`,
      { confirmLabel: 'اقفل وسجّل' },
    )
    if (!ok) return
    const closeWith = async (body) => {
      try {
        const r = await closeHarvest(h.id, body)
        showToast(r?.already ? 'الطلعة دي كانت مقفولة خلاص' : `اتقفلت، واتسجلت ${(r?.sales || []).length} بيعة`)
        await refresh()
        return true
      } catch (e) {
        // الوزن ناقص: بنسأل هنا نفس المكان، مش بنبعته لشاشة تانية
        if (String(e?.message || '').includes('متوسط وزن السمكة')) {
          const w = await openSheet({
            title: 'وزن السمكة',
            description: 'الطلعة بتشيل سمك من الحوض، ومن غير وزن السمكة مفيش عدد يتخصم من عدد الحوض.',
            fields: [{ name: 'avg_g', label: 'متوسط وزن السمكة بالجرام', type: 'number', required: true, placeholder: 'مثال 250' }],
            submitLabel: 'كمّل التقفيل',
          })
          if (w && Number(w.avg_g) > 0) return closeWith({ avg_g: Number(w.avg_g) })
          return false
        }
        showToast(e?.message || 'مش قادر أقفل الطلعة', 'error')
        return false
      }
    }
    await closeWith({})
  }

  const newTruck = async (h) => {
    const r = await openSheet({
      title: `عربية في طلعة ${arDate(h.date)}`,
      fields: [
        { name: 'owner_name', label: 'اسم صاحب العربية', required: true, placeholder: 'مثال: عم رجب' },
        { name: 'more', label: 'تفاصيل زيادة', type: 'select', options: [{ value: '', label: 'مش محتاج' }, { value: '1', label: 'افتح التفاصيل' }], defaultValue: '' },
        { name: 'owner_phone', label: 'رقمه (اختياري)', ltr: true, placeholder: '01xxxxxxxxx', showIf: (v) => v.more === '1' },
        { name: 'kind', label: 'نوع العربية', ...(truckOptions().length ? { type: 'select', options: truckOptions(), defaultValue: truckOptions()[0].value } : { type: 'text' }), showIf: (v) => v.more === '1' },
        { name: 'ice', label: 'فيها تلج؟', type: 'select', options: [{ value: '1', label: 'فيه تلج' }, { value: '0', label: 'مفيش تلج' }], defaultValue: '1', showIf: (v) => v.more === '1' },
        { name: 'ice_kg', label: 'التلج (كجم، اختياري)', type: 'number', showIf: (v) => v.more === '1' && String(v.ice) === '1' },
        { name: 'barrels', label: 'عدد البراميل', type: 'number', showIf: (v) => v.more === '1' && v.kind === 'barrel', hint: 'البرميل بياخد حوالي 3 بوكسات' },
        { name: 'boxes_per_barrel', label: 'بوكسات البرميل', type: 'number', defaultValue: '3', showIf: (v) => v.more === '1' && v.kind === 'barrel', hint: 'غيّرها لو البرميل عندك غير كده' },
        { name: 'note', label: 'ملاحظة (اختياري)' },
      ],
      submitLabel: 'ضيف العربية',
      onSubmit: async (v) => {
        await addTruck({
          harvest_id: h.id,
          owner_name: v.owner_name,
          owner_phone: v.owner_phone || null,
          kind: v.kind || (truckOptions()[0] || {}).value || 'truck',
          ice: v.ice === undefined || v.ice === '' ? true : String(v.ice) === '1',
          ice_kg: (v.more === '1' ? v.ice_kg : null) || null,
          barrels: v.more === '1' && v.kind === 'barrel' ? v.barrels : null,
          boxes_per_barrel: v.more === '1' && v.kind === 'barrel' ? v.boxes_per_barrel : null,
          note: v.note || null,
        })
        return v
      },
    })
    if (r) { showToast('العربية اتضافت'); await refresh() }
  }

  const removeTruck = async (t) => {
    if (!(await askConfirm(`هتمسح عربية ${t.owner} وكل سطورها.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteTruck(t.id); showToast('العربية اتمسحت'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  // سطر الطلعة: إضافة أو تعديل. نفس الشيت للحالتين — اللي بيكتب سطر جديد
  // هو اللي بيصلحه، من غير ما يمسح السطر ويعيد كتابته.
  const lineSheet = async (t, day, line = null) => {
    if (!grades.length) { showToast('ضيف درجة الأول', 'error'); return }
    const r = await openSheet({
      title: line ? `تعديل سطر ${line.grade}` : `سطر في عربية ${t.owner}`,
      description: line ? 'غيّر اللي اتكتب غلط، والمجموع بيتظبط لوحده.' : 'كل نوع ودرجة لوحده: عدد البوكسات، ووزن البوكسة.',
      fields: [
        { name: 'grade', label: 'الدرجة', type: 'select', options: grades.map((g) => ({ value: g.name, label: g.band ? `${g.name} · ${g.band}` : g.name })), defaultValue: line ? line.grade : grades[0].name },
        { name: 'species', label: 'النوع', type: 'select', options: [{ value: '', label: 'من غير نوع' }, ...types.map((t2) => ({ value: t2, label: t2 }))], defaultValue: line && line.species ? line.species : '' },
        { name: 'boxes', label: 'عدد البوكسات', type: 'number', required: true, defaultValue: line ? String(line.boxes ?? '') : '' },
        { name: 'box_kg', label: 'وزن البوكسة (كجم)', type: 'number', defaultValue: line && line.boxKg ? String(line.boxKg) : (day && day.boxKg ? String(day.boxKg) : '25'), hint: day && day.boxKg ? `الافتراضي من الطلعة ${plain(day.boxKg)} كجم — غيّرها للسطر ده بس لو البوكس وزنه مختلف` : '25 كجم هي البوكسة اللي بتتوزن على العربية' },
        { name: 'kg', label: 'الوزن لو اتوزن لوحده (كجم)', type: 'number', defaultValue: line && line.kg ? String(line.kg) : '', hint: 'سيبها فاضية والوزن هيطلع من البوكسات × وزن البوكسة' },
        { name: 'price', label: 'السعر', type: 'number', defaultValue: line && line.price !== null && line.price !== undefined ? String(line.price) : '', hint: 'سيبها فاضية لو لسه ما اتفقناش على سعر' },
        { name: 'price_basis', label: 'السعر على إيه؟', type: 'select', options: [{ value: 'kg', label: 'الكيلو' }, { value: 'box', label: 'البوكسة' }], defaultValue: line && line.priceBasis ? line.priceBasis : 'kg' },
      ],
      liveTotal: (v) => {
        const kg = v.kg ? Number(v.kg) : Number(v.boxes || 0) * Number(v.box_kg || 0)
        const price = Number(v.price || 0)
        const amount = price > 0 ? (v.price_basis === 'box' ? Number(v.boxes || 0) * price : kg * price) : 0
        const parts = []
        if (kg > 0) parts.push(`الوزن: ${kgText(kg)}`)
        if (amount > 0) parts.push(`المبلغ: ${money(amount)} جنيه`)
        return parts.length ? parts.join(' · ') : null
      },
      submitLabel: line ? 'احفظ التعديل' : 'احفظ السطر',
      onSubmit: async (v) => {
        const payload = { grade: v.grade, species: v.species || null, boxes: v.boxes, box_kg: v.box_kg || null, kg: v.kg || null, price: v.price || null, price_basis: v.price_basis || 'kg' }
        if (line) await updateHarvestLine(line.id, payload)
        else await addHarvestLine({ truck_id: t.id, ...payload })
        return v
      },
    })
    if (r) { showToast(line ? 'السطر اتحفظ' : 'السطر اتضاف'); await refresh() }
  }

  const newLine = (t, day) => lineSheet(t, day, null)

  const removeLine = async (l) => {
    if (!(await askConfirm(`هتمسح سطر ${l.grade} بعدد ${plain(l.boxes)} بوكسة.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteHarvestLine(l.id); showToast('السطر اتمسح'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  const togglePaid = async (t, paid) => {
    try {
      await setTruckPaid(t.id, paid)
      showToast(paid ? 'اتسجلت مدفوعة' : 'اتسجل عليها حساب')
      await refresh()
    } catch (e) { showToast(e?.message || 'مش قادر أسجل الدفع', 'error') }
  }

  const toggleEmpty = async (t, empty) => {
    if (empty && !(await askConfirm(`هنعلّم عربية ${t.owner} إنها جت وما حملتش. هتفضل في السجل، وما هتتحسب في أي مجموع.`, { confirmLabel: 'ما حملتش' }))) return
    try {
      await setTruckEmpty(t.id, empty)
      showToast(empty ? 'اتعلمت ما حملتش' : 'رجعت زي ما كانت')
      await refresh()
    } catch (e) { showToast(e?.message || 'مش قادر أغيّر حالة العربية', 'error') }
  }

  const editBroker = async (t) => {
    const r = await openSheet({
      title: `الحلقة على عربية ${t.owner}`,
      description: 'اسم السمسار، وعمولته نسبة من إجمالي العربية أو مبلغ ثابت. الصافي بعد العمولة بيظهر لوحده.',
      fields: [
        { name: 'more', label: 'تفاصيل زيادة', type: 'select', options: [{ value: '', label: 'مش محتاج' }, { value: '1', label: 'افتح التفاصيل' }], defaultValue: (t.broker || t.commissionPct !== null || t.commissionFlat !== null) ? '1' : '' },
        { name: 'broker', label: 'اسم السمسار', placeholder: 'مثال: عم سمير', showIf: (v) => v.more === '1' },
        { name: 'commission_kind', label: 'العمولة إزاي', type: 'select', showIf: (v) => v.more === '1',
          options: [{ value: 'pct', label: 'نسبة من الإجمالي (%)' }, { value: 'flat', label: 'مبلغ ثابت (جنيه)' }],
          defaultValue: t.commissionFlat !== null ? 'flat' : 'pct' },
        { name: 'commission_value', label: 'قيمة العمولة', type: 'number', showIf: (v) => v.more === '1',
          defaultValue: t.commissionPct !== null ? String(t.commissionPct) : (t.commissionFlat !== null ? String(t.commissionFlat) : '') },
      ],
      liveTotal: (v) => {
        const val = Number(v.commission_value || 0)
        const total = Number(t.amount || 0)
        if (!val || !total) return null
        const cut = v.commission_kind === 'flat' ? val : Math.round(total * val) / 100
        return `العمولة ${money(cut)} جنيه · صافي في إيدك ${money(Math.max(0, total - cut))} جنيه`
      },
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await setTruckBroker(t.id, {
          broker: v.broker || '',
          commission_kind: v.commission_kind || 'pct',
          commission_value: v.commission_value === '' || v.commission_value === null ? null : v.commission_value,
        })
        return v
      },
    })
    if (r) { showToast('اتحفظت الحلقة والعمولة'); await refresh() }
  }

  const settle = async (t) => {
    if (!t.receivableId) { showToast('مفيش استحقاق على العربية دي', 'error'); return }
    const r = await openSheet({
      title: `دفعة من ${t.owner}`,
      description: `عليها ${money(t.amount)} جنيه`,
      fields: [{ name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true, defaultValue: String(Math.round(t.amount)) }],
      submitLabel: 'سجّل الدفعة',
      onSubmit: async (v) => { await payReceivable(t.receivableId, +v.amount); return v },
    })
    if (r) { showToast('اتسجلت الدفعة'); await refresh() }
  }

  const newGrade = async () => {
    const r = await openSheet({
      title: 'ضيف درجة',
      description: 'الدرجات بتاعتك انت: سمّيها زي ما بتسميها في السوق، والوزن اختياري.',
      fields: [
        { name: 'name', label: 'اسم الدرجة', required: true, placeholder: 'مثال: سوبر' },
        { name: 'min_g', label: 'أصغر وزن (جم)', type: 'number' },
        { name: 'max_g', label: 'أكبر وزن (جم)', type: 'number' },
      ],
      submitLabel: 'ضيف',
      onSubmit: async (v) => { await addGrade({ name: v.name, min_g: v.min_g || null, max_g: v.max_g || null }); return v },
    })
    if (r) { showToast('الدرجة اتضافت'); await refresh() }
  }

  const editGrade = async (g) => {
    const r = await openSheet({
      title: `عدّل ${g.name}`,
      fields: [
        { name: 'name', label: 'اسم الدرجة', required: true, defaultValue: g.name },
        { name: 'min_g', label: 'أصغر وزن (جم)', type: 'number', defaultValue: g.minG === null ? '' : String(g.minG) },
        { name: 'max_g', label: 'أكبر وزن (جم)', type: 'number', defaultValue: g.maxG === null ? '' : String(g.maxG) },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await updateGrade(g.id, { name: v.name, min_g: v.min_g || null, max_g: v.max_g || null }); return v },
    })
    if (r) { showToast('اتحفظت الدرجة'); await refresh() }
  }

  const removeGrade = async (g) => {
    if (!(await askConfirm(`هتمسح درجة ${g.name} من القايمة. السطور اللي اتسجلت بيها مش هتتمسح.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteGrade(g.id); showToast('الدرجة اتمسحت'); await refresh() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  return (
    <div className="pb-6">
      <SectionHead title="الطلعة" note={<Counted n={days.length} forms={NOUN.harvest} />} action="طلعة جديدة" onAction={newDay} />

      {!days.length ? (
        <div className="px-5">
          <EmptyState
            icon="truck"
            title="مفيش طلعة مسجّلة"
            line="الطلعة هي يوم الحصاد: العربيات اللي جت، وكل عربية شالت إيه بالدرجة والبوكسة."
            action="سجّل طلعة"
            onAction={newDay}
          />
        </div>
      ) : null}

      {days.length ? (
        <div className="px-5">
          <Card className="p-3.5">
            <div className="flex items-baseline justify-between">
              <p className="text-[0.7778rem] font-extrabold text-ink-2">الأسبوع ده</p>
              <p className="text-[0.7778rem] font-semibold text-ink-3">آخر 7 يوم</p>
            </div>
            {weekBoxes > 0 ? (
              <>
                <p className="mt-1 text-[1rem] font-extrabold">
                  <Num>{plain(weekBoxes)}</Num> <span className="text-[0.75em] font-semibold opacity-70">بوكسة</span>
                  <span className="mx-1.5 text-ink-3">·</span>
                  <Num>{plain(weekKg)}</Num> <span className="text-[0.75em] font-semibold opacity-70">كجم</span>
                </p>
                <div className="mt-2 grid gap-1 border-t border-line-2 pt-2">
                  {Object.entries(weekByGrade).map(([g, b]) => (
                    <div key={g} className="flex items-center justify-between text-[0.7778rem] font-semibold">
                      <span>{g}</span>
                      <span><Num>{plain(b)}</Num> بوكسة</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-1 text-[0.7778rem] font-semibold text-ink-3">مفيش بوكسات في آخر 7 يوم</p>
            )}
          </Card>
        </div>
      ) : null}

      <div className="mt-3 grid gap-2.5 px-5">
        {days.map((h) => {
          const isOpen = open === h.id
          return (
            <Card key={h.id} className="p-3.5">
              <button type="button" onClick={() => setOpen(isOpen ? null : h.id)} className="flex w-full items-start justify-between gap-2 text-start">
                <div className="min-w-0">
                  <p className="text-[0.8333rem] font-extrabold">
                    <Num>{arDate(h.date)}</Num> · {h.pond}
                  </p>
                  <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                    {(h.loadedTrucks || 0) > 0
                      ? <Counted n={h.loadedTrucks} forms={NOUN.truck} />
                      : (h.emptyTrucks ? 'مفيش عربيات محمّلة' : 'مفيش عربيات')}
                    {h.emptyTrucks ? <> · <Num>{h.emptyTrucks}</Num> ما حملش</> : null}
                    {' · '}
                    <Num>{plain(h.boxes)}</Num> بوكسة
                    {' · '}
                    <Num>{plain(h.kg)}</Num> كجم
                    {Number(h.amount) > 0 ? <> {' · '} <Num>{money(h.amount)}</Num> جنيه</> : null}
                  </p>
                  {h.closed ? (
                    <p className="mt-0.5 text-[0.7778rem] font-bold text-green">
                      مقفولة · اتسجلت مبيعاتها على اسم المشترين
                    </p>
                  ) : null}
                </div>
                <span className="shrink-0 text-[0.7778rem] font-bold text-clay">{isOpen ? 'اقفل' : 'افتح'}</span>
              </button>

              {h.byGrade.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {h.byGrade.map((g) => (
                    <Pill key={g.grade}>{g.grade} · {plain(g.boxes)} بوكسة</Pill>
                  ))}
                </div>
              ) : null}

              {isOpen ? (
                <div className="mt-2.5 grid gap-2 border-t border-line-2 pt-2.5">
                  {h.trucks.map((t) => (
                    <div key={t.id} className="rounded-xl border border-line-2 px-2.5 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[0.8333rem] font-extrabold">
                            {t.owner}
                            {t.kind === 'barrel' ? ' · براميل' : ' · تلاجة'}
                            {t.empty ? <span className="ms-2 rounded-md bg-line-2 px-1.5 py-0.5 text-[0.7778rem] font-bold text-ink-3">ما حملش</span> : null}
                          </p>
                          <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                            {t.kind === 'barrel'
                              ? `${plain(t.barrels)} برميل × ${plain(t.boxesPerBarrel)} بوكسة = ${plain(t.boxes)} بوكسة`
                              : t.ice ? 'فيه تلج' : 'مفيش تلج'}
                            {t.ice && t.iceKg ? ` · ${plain(t.iceKg)} كجم تلج` : ''}
                            {' · '}
                            <Num>{plain(t.kg)}</Num> كجم
                          </p>
                          {t.empty ? (
                            <p className="mt-0.5 text-[0.7778rem] font-extrabold text-ink-3">جت وما شالتش حاجة — مش محسوبة في الطلعة</p>
                          ) : null}
                          <p className={`mt-0.5 text-[0.7778rem] font-extrabold ${t.empty ? 'hidden' : ''}`}>
                            {Number(t.amount) > 0 ? <><Num>{money(t.amount)}</Num> جنيه</> : 'من غير سعر لسه'}
                            {Number(t.amount) > 0 ? (t.paid
                              ? <span className="ms-2 rounded-md bg-green-soft px-1.5 py-0.5 text-[0.7778rem] font-bold text-green">مدفوعة</span>
                              : <span className="ms-2 rounded-md bg-clay/10 px-1.5 py-0.5 text-[0.7778rem] font-bold text-clay">عليها حساب{t.left !== null && t.left !== undefined && Number(t.left) < Number(t.amount) ? <> · فاضل <Num>{money(t.left)}</Num></> : null}</span>) : null}
                          </p>
                          {!t.empty && (t.broker || Number(t.commission) > 0) ? (
                            <p className="mt-0.5 text-[0.7778rem] font-bold leading-5 text-ink-3">
                              {t.broker ? <>الحلقة: {t.broker}</> : 'من غير سمسار'}
                              {Number(t.commission) > 0 ? <> · عمولة {t.commissionPct !== null ? `${plain(t.commissionPct)}%` : 'مبلغ ثابت'} = <Num>{money(t.commission)}</Num> جنيه</> : null}
                              {Number(t.commission) > 0 ? <> · صافي في إيدك <b className="text-[0.7778rem] font-extrabold text-ink"><Num>{money(t.net)}</Num> جنيه</b></> : null}
                            </p>
                          ) : null}
                        </div>
                        {t.phone ? (
                          <a href={`tel:${t.phone}`} className="shrink-0 rounded-lg border border-line px-2 py-1 text-[0.7778rem] font-bold text-ink-2">
                            اتصل
                          </a>
                        ) : null}
                      </div>

                      {t.lines.length ? (
                        <div className="mt-1.5 grid gap-1">
                          {t.lines.map((l) => (
                            <div key={l.id} className="flex items-center justify-between gap-2 text-[0.7778rem] font-semibold">
                              <span className="min-w-0">
                                {l.grade}{l.species ? ` · ${l.species}` : ''}
                              </span>
                              <span className="shrink-0">
                                <Num>{plain(l.boxes)}</Num> بوكسة · <Num>{plain(l.kg)}</Num> كجم
                                {l.boxKg && h.boxKg && Number(l.boxKg) !== Number(h.boxKg) ? (
                                  <span className="ms-1 font-extrabold text-ink">(بوكسة {plain(l.boxKg)} كجم)</span>
                                ) : null}
                                <button type="button" onClick={() => lineSheet(t, h, l)} className="ms-2 font-bold text-green">تعديل</button>
                                <button type="button" onClick={() => removeLine(l)} className="ms-2 text-clay" aria-label="امسح السطر">×</button>
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[0.7778rem] font-semibold text-ink-3">مفيش سطور لسه</p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {t.empty ? (
                          <button type="button" onClick={() => toggleEmpty(t, false)} className="min-h-9 flex-1 rounded-xl border border-line text-[0.7778rem] font-bold text-ink-2">
                            رجّعها
                          </button>
                        ) : (
                        <button type="button" onClick={() => newLine(t, h)} className="min-h-9 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">
                          ضيف سطر
                        </button>
                        )}
                        {t.empty ? null : (
                        <button type="button" onClick={() => setInvoice({ day: h, truck: t })} className="min-h-9 rounded-xl border border-line px-2.5 text-[0.7778rem] font-bold text-ink-2">
                          الفاتورة
                        </button>
                        )}
                        {t.empty ? null : (
                        <button type="button" onClick={() => editBroker(t)} className="min-h-9 rounded-xl border border-line px-2.5 text-[0.7778rem] font-bold text-ink-2">
                          الحلقة
                        </button>
                        )}
                        {t.phone ? (
                          <a
                            href={waLink(t.phone, truckMessage(t, h))}
                            target="_blank"
                            rel="noreferrer"
                            className="min-h-9 rounded-xl border border-line px-2.5 text-[0.7778rem] font-bold text-ink-2 leading-9"
                          >
                            كلّمه
                          </a>
                        ) : null}
                        {t.empty ? null : (
                          <button type="button" onClick={() => toggleEmpty(t, true)} className="min-h-9 rounded-xl border border-line px-2.5 text-[0.7778rem] font-bold text-ink-3">
                            ما حملتش
                          </button>
                        )}
                        <button type="button" onClick={() => removeTruck(t)} className="min-h-9 rounded-xl border border-line px-2.5 text-[0.7778rem] font-bold text-clay">
                          امسح
                        </button>
                      </div>
                      {!t.empty && Number(t.amount) > 0 ? (
                        <div className="mt-1.5 flex items-center gap-2">
                          {t.paid ? (
                            <button type="button" onClick={() => togglePaid(t, false)} className="min-h-9 flex-1 rounded-xl border border-line text-[0.7778rem] font-bold text-ink-2">
                              رجّعها عليها حساب
                            </button>
                          ) : (
                            <>
                              <button type="button" onClick={() => togglePaid(t, true)} className="min-h-9 flex-1 rounded-xl bg-green text-[0.7778rem] font-extrabold text-white">
                                اتدفعت النهاردة
                              </button>
                              <button type="button" onClick={() => settle(t)} className="min-h-9 flex-1 rounded-xl border border-line text-[0.7778rem] font-bold text-ink-2">
                                دفعة
                              </button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ))}

                  {h.closed ? null : (Number(h.amount) > 0 ? (
                    <button type="button" onClick={() => closeTrip(h)} className="min-h-10 w-full rounded-xl bg-green text-[0.7778rem] font-extrabold text-white">
                      اقفل الطلعة وسجّل البيعة
                    </button>
                  ) : null)}

                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => newTruck(h)} className="min-h-10 flex-1 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white">
                      ضيف عربية
                    </button>
                    <button type="button" onClick={() => removeDay(h)} className="min-h-10 rounded-xl border border-line px-3 text-[0.7778rem] font-bold text-clay">
                      امسح الطلعة
                    </button>
                  </div>
                </div>
              ) : null}
            </Card>
          )
        })}
      </div>

      {ownerList.length ? (
        <>
          <SectionHead title="اللي بيجيبوا" note={<Counted n={ownerList.length} forms={NOUN.person} />} />
          <div className="grid grid-cols-1 gap-2 px-5">
            {ownerList.map((o) => (
              <Card key={`${o.owner}·${o.phone}`} className="p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[0.8333rem] font-extrabold">{o.owner}</p>
                  <p className="text-[0.7778rem] font-semibold text-ink-3">
                    آخر مرة {arDate(o.last)}{o.lastEmpty ? ' · ما حملش' : ''}
                  </p>
                </div>
                <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                  <Counted n={o.visits} forms={NOUN.truck} />
                  {o.boxes || o.kg
                    ? <> {' · '} <Num>{plain(o.boxes)}</Num> بوكسة · <Num>{plain(o.kg)}</Num> كجم</>
                    : ' · ما شالتش حاجة'}
                </p>
              </Card>
            ))}
          </div>
        </>
      ) : null}

      {invoice ? <InvoiceOverlay day={invoice.day} truck={invoice.truck} farm={d.farm} onClose={() => setInvoice(null)} /> : null}

      <SectionHead title="الدرجات" note={grades.length ? <Counted n={grades.length} forms={NOUN.grade} /> : 'مفيش درجات'} action="ضيف درجة" onAction={newGrade} />
      <div className="px-5">
        <Card className="p-3">
          {grades.length ? (
            <div className="grid gap-1.5">
              {grades.map((g) => (
                <div key={g.id} className="flex items-center justify-between gap-2 rounded-xl bg-paper-2 px-2.5 py-2">
                  <button type="button" onClick={() => editGrade(g)} className="min-w-0 text-start">
                    <p className="text-[0.7778rem] font-extrabold">{g.name}</p>
                    <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">{g.band || 'من غير وزن محدد'}</p>
                  </button>
                  <button type="button" onClick={() => removeGrade(g)} className="shrink-0 text-[0.7778rem] font-bold text-clay">
                    امسح
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[0.7778rem] font-semibold leading-6 text-ink-3">
              الدرجات اللي بتتعبى بيها من الأكبر للأصغر، والوزن لو عارفه.
            </p>
          )}
        </Card>
      </div>
    </div>
  )
}
