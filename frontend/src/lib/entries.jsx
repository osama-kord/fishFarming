// The one entry form. Every screen opens it with a kind and gets the same fields,
// the same "تقريبي" freedom, and the same API call.
import { openSheet, showToast } from '../components/ui'
import { addEntry, updateEntry, deleteEntry, addFishType, addLot, uploadPhoto, addIncident, listField } from './api'
import { makeThumb } from './photo'
import { today, arDate, money, NOUN, countedText } from './format'


// أوزان البوكسات: اللي بيتكتب في الخانة هو وزن كل بوكسة مليانة، بينهم مسافة أو فاصلة.
// الطرح (وزن البوكسة الفاضية) بيتخصم من كل واحدة، والصافي هو اللي بيتحاسب عليه.
function weighedBoxes(v) {
  if (v.unit !== 'بوكسة') return null
  const tare = Math.max(0, Number(v.tare) || 0)
  const nums = String(v.boxes || '').split(/[\s,،]+/).map((x) => Number(x)).filter((n) => n > 0)
  if (!nums.length) return null
  const list = nums.filter((g) => g > tare).map((g) => ({ gross: g, tare, net: Math.round((g - tare) * 100) / 100 }))
  if (!list.length) return null
  return { list, net: Math.round(list.reduce((s, b) => s + b.net, 0) * 100) / 100, count: list.length }
}

const SPECS = {
  feed: {
    title: 'سجّل علف النهاردة',
    description: 'كمية العلف بس. فلوس العلف بتتسجل مرة واحدة في النقلة، عشان ما تتعدّش مرتين.',
    fields: () => [
      { name: 'feed_kind', label: 'نوع العلف', type: 'select', options: [{ value: 'feed', label: 'علف مصنّع' }, { value: 'sabla', label: 'سبلة' }], defaultValue: 'feed', hint: 'السبلة ليها رصيد لوحدها في المخزن' },
      listField('feed_type', 'feed_type', 'اسم العلف'),
      { name: 'qty', label: 'الكمية', type: 'number', required: true, hint: 'عدد الشكاير لو الوحدة شكارة، أو كجم' },
      { name: 'unit', label: 'الوحدة', type: 'select', options: ['كجم', 'شكارة'], defaultValue: 'كجم' },
      { name: 'sack_kg', label: 'وزن الشكارة (كجم)', type: 'select', options: [{ value: '25', label: '25 كجم' }, { value: '12.5', label: '12.5 كجم' }, { value: 'custom', label: 'مقاس تاني' }], defaultValue: '25', hint: 'بيتستخدم لما الوحدة شكارة' },
      { name: 'sack_kg_custom', label: 'لو مقاس تاني، اكتب الوزن', type: 'number', placeholder: 'مثال 20' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    liveTotal: (v) => {
      if (!v.qty) return null
      if (v.unit !== 'شكارة') return `${v.qty} كجم`
      const w = v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)
      if (!w) return null
      return `${v.qty} شكارة × ${w} كجم = ${Math.round(Number(v.qty) * w * 100) / 100} كجم`
    },
    build: (v) => {
      const w = v.unit === 'شكارة' ? (v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)) : null
      const kg = v.unit === 'شكارة' ? Math.round(Number(v.qty) * (w || 0) * 100) / 100 : Number(v.qty)
      const fk = v.feed_kind === 'sabla' ? 'sabla' : 'feed'
      return {
        kind: 'feed', feed_kind: fk, category: v.feed_type,
        title: `${v.feed_type} ${v.unit === 'شكارة' ? v.qty + ' شكارة' : kg + ' كجم'}`,
        amount: 0, kg, qty: Number(v.qty), unit: v.unit, sack_kg: w,
        entry_date: v.entry_date,
      }
    },
  },
  delivery: {
    title: 'سجّل نقلة',
    fields: () => [
      { name: 'what', label: 'جبت إيه؟', required: true, placeholder: 'سبلة، علف، إصبعية' },
      { name: 'qty', label: 'الكمية', type: 'number', required: true, placeholder: 'مثال 1000' },
      { name: 'unit', label: 'الوحدة', type: 'select', options: ['كجم', 'شكارة', 'طن', 'عدد'], defaultValue: 'كجم' },
      { name: 'sack_kg', label: 'وزن الشكارة (كجم)', type: 'select', options: [{ value: '25', label: '25 كجم' }, { value: '12.5', label: '12.5 كجم' }, { value: 'custom', label: 'مقاس تاني' }], defaultValue: '25', hint: 'بيتستخدم لما الوحدة شكارة' },
      { name: 'sack_kg_custom', label: 'لو مقاس تاني، اكتب الوزن', type: 'number', placeholder: 'مثال 20' },
      { name: 'amount', label: 'سعر البضاعة (جنيه)', type: 'number', required: true },
      { name: 'transport', label: 'تكلفة النقلة (جنيه)', type: 'number', hint: 'المواصلات لوحدها، غير سعر البضاعة' },
      { name: 'party', label: 'من عند مين', placeholder: 'اسم التاجر أو المورد', required: (v) => v.paid === 'credit', hint: 'مطلوب لو الحساب آجل' },
      { name: 'due_date', label: 'الحساب مستحق امتى', type: 'date', allowFuture: true, showIf: (v) => v.paid === 'credit', hint: 'لو متفقين على ميعاد، وإلا سيبه فاضي' },
      { name: 'paid', label: 'الدفع', type: 'select', options: [{ value: 'cash', label: 'مدفوع' }, { value: 'credit', label: 'عليه' }], defaultValue: 'cash' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    liveTotal: (v) => {
      if (v.unit !== 'شكارة' || !v.qty) return null
      const w = v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)
      if (!w) return null
      return `${v.qty} شكارة × ${w} كجم = ${Math.round(Number(v.qty) * w * 100) / 100} كجم`
    },
    build: (v) => {
      const w = v.unit === 'شكارة' ? (v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)) : null
      const kg = v.unit === 'شكارة' ? Math.round(Number(v.qty) * (w || 0) * 100) / 100 : (v.unit === 'كجم' ? Number(v.qty) : null)
      return {
        kind: 'delivery', category: v.what,
        title: `${v.what} ${v.qty} ${v.unit}`,
        amount: +v.amount, kg,
        transport: v.transport ? +v.transport : 0,
        unit: v.unit, qty: Number(v.qty), sack_kg: w,
        party: v.party || null, credit: v.paid === 'credit',
        due_date: v.paid === 'credit' ? (v.due_date || null) : null,
        entry_date: v.entry_date,
      }
    },
  },
  expense: {
    title: 'سجّل مصروف',
    fields: () => [
      listField('expense', 'category', 'البند'),
      { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true },
      { name: 'title', label: 'البيان (اختياري)', placeholder: 'سولار 300 لتر' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({ kind: 'expense', category: v.category, title: v.title || v.category, amount: +v.amount, entry_date: v.entry_date }),
  },
  sale: {
    title: 'سجّل بيع',
    fields: (o = {}) => {
      const types = o.fishTypes && o.fishTypes.length ? o.fishTypes : ['بلطي']
      const workers = o.workers || []
      return [
        { name: 'fish_type', label: 'نوع السمك', type: 'select', options: types, defaultValue: types[0] },
        { name: 'new_type', label: 'نوع تاني مش في القايمة؟ اكتبه هنا', placeholder: 'مثال: خناين' },
        { name: 'unit', label: 'الوحدة', type: 'select', options: [{ value: 'كجم', label: 'كيلو' }, { value: 'بوكسة', label: 'بوكسة' }], defaultValue: 'كجم' },
        { name: 'qty', label: 'الكمية', type: 'number', required: (v) => !String(v.boxes || '').trim(), hint: 'كيلو، أو عدد بوكسات لو الوحدة بوكسة' },
        { name: 'box_kg', label: 'وزن البوكسة (كجم)', type: 'select', options: [{ value: '25', label: '25 كجم' }, { value: '12', label: '12 كجم' }, { value: '10', label: '10 كجم' }, { value: 'custom', label: 'مقاس تاني' }], defaultValue: '25', hint: 'بيتستخدم لما الوحدة بوكسة' },
        { name: 'box_kg_custom', label: 'لو مقاس تاني، اكتب الوزن', type: 'number', placeholder: 'مثال 20' },
        { name: 'fish_per_box', label: 'عدد السمك في البوكسة (اختياري)', type: 'number', hint: 'لو السمك مقاس واحد، البوكسة بتديك العدد والمتوسط' },
        { name: 'avg_g', label: 'متوسط وزن السمكة (جرام) — لو مفيش عينة وزن', type: 'number', hint: 'البيعة بتشيل سمك من الحوض: الوزن ده بيقول كام سمكة خرجت، وبيتسجل عينة على الدورة' },
        { name: 'boxes', label: 'أوزان البوكسات (كجم)', type: 'text', placeholder: '25.4 24.8 26.1', hint: 'وزن كل بوكسة مليانة، بينهم مسافة. لو كتبتها، الكيلو والعدد بيتحسبوا منها', showIf: (v) => v.unit === 'بوكسة' },
        { name: 'tare', label: 'الطرح — وزن البوكسة الفاضية (كجم)', type: 'number', placeholder: '0.7', hint: 'بيتخصم من كل بوكسة', showIf: (v) => v.unit === 'بوكسة' },
        { name: 'unit_price', label: 'سعر الكيلو (جنيه)', type: 'number', required: true },
        { name: 'paid', label: 'الدفع', type: 'select', options: [{ value: 'cash', label: 'نقدي' }, { value: 'credit', label: 'آجل' }], defaultValue: 'cash' },
        { name: 'who', label: 'اسم المشتري', placeholder: 'تاجر السوق', required: (v) => v.paid === 'credit', hint: 'مطلوب في الآجل، عشان الدين يبقى على اسم حد' },
        { name: 'due_date', label: 'الحساب مستحق امتى', type: 'date', allowFuture: true, showIf: (v) => v.paid === 'credit', hint: 'لو متفقين على ميعاد، وإلا سيبه فاضي' },
        { name: 'worker_id', label: 'مين اللي باع؟', type: 'select', options: [{ value: '', label: 'من غير عامل' }, ...workers.map((w) => ({ value: String(w.id), label: w.name }))], defaultValue: '' },
        { name: 'worker_pct', label: 'نصيب العامل من البيعة (%)', type: 'number', placeholder: 'مثال 10', hint: 'نصيب العامل بيتحسب مصروف على الدورة، والباقي ليك' },
        { name: 'commission', label: 'عمولة على البيعة (جنيه)', type: 'number', placeholder: 'مثال 2000', hint: 'بتتسجل في سطر لوحدها، مش مدفونة في سعر الكيلو' },
        { name: 'commission_taker', label: 'مين واخد العمولة؟', type: 'select', options: [{ value: 'me', label: 'أنا' }, { value: 'other', label: 'حد تاني' }], defaultValue: 'me', showIf: (v) => +v.commission > 0, hint: 'فوق سعر البيع، المشتري بيدفعها — مش مصروف على الدورة' },
        { name: 'commission_name', label: 'اسم اللي خد العمولة', placeholder: 'مثال: الحاج سيد', showIf: (v) => +v.commission > 0 && v.commission_taker === 'other' },
        // البيعة اللي جاية من طلعة: بتتسجل من الطلعة نفسها لما تتقفل، والخانة دي
        // بتوقف التكرار بدل ما نفس الفلوس تدخل مرتين
        { name: 'harvest_id', label: 'الطلعة', type: 'select', options: [{ value: '', label: 'مش من طلعة' }, ...((o.harvests || []).map((h) => ({ value: String(h.id), label: `${arDate(h.date)} · ${h.pond} · ${money(h.amount)} جنيه` })))], defaultValue: '', showIf: () => (o.harvests || []).length > 0, hint: 'لو البيعة دي من طلعة، اختارها — الطلعة بتكتب بيعتها لوحدها لما تتقفل' },
        { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ]
    },
    build: (v) => {
      const boxW = v.unit === 'بوكسة' ? (v.box_kg === 'custom' ? Number(v.box_kg_custom) : Number(v.box_kg)) : null
      const wb = weighedBoxes(v)
      const qty = wb ? wb.count : Number(v.qty)
      const kg = wb ? wb.net : (v.unit === 'بوكسة' ? Math.round(Number(v.qty) * (boxW || 0) * 100) / 100 : Number(v.qty))
      const perBox = v.unit === 'بوكسة' && +v.fish_per_box > 0 ? +v.fish_per_box : null
      const count = perBox ? Math.round(qty * perBox) : null
      const type = (v.new_type || '').trim() || v.fish_type
      return {
        kind: 'sale', category: type, title: `بيع ${type}`,
        species: type,
        amount: Math.round(kg * Number(v.unit_price) * 100) / 100,
        kg, unit_price: +v.unit_price,
        unit: v.unit, qty, box_kg: wb ? null : boxW, fish_per_box: perBox,
        boxes: wb ? wb.list : [],
        fish_count: count,
        avg_g: +v.avg_g > 0 ? +v.avg_g : null,
        credit: v.paid === 'credit' ? 1 : 0, party: v.who || null,
        due_date: v.paid === 'credit' ? (v.due_date || null) : null,
        worker_id: v.worker_id ? Number(v.worker_id) : null,
        worker_pct: v.worker_id && +v.worker_pct > 0 ? Math.min(100, +v.worker_pct) : null,
        commission: +v.commission > 0 ? Math.round(+v.commission * 100) / 100 : null,
        commission_to: +v.commission > 0 && v.commission_taker === 'other' ? ((v.commission_name || '').trim() || 'حد تاني') : null,
        harvest_id: v.harvest_id ? Number(v.harvest_id) : null,
        entry_date: v.entry_date,
      }
    },
    confirm: (v) => {
      const wb = weighedBoxes(v)
      const boxW = v.unit === 'بوكسة' ? (v.box_kg === 'custom' ? Number(v.box_kg_custom) : Number(v.box_kg)) : 0
      const kg = wb ? wb.net : (v.unit === 'بوكسة' ? Number(v.qty) * (boxW || 0) : Number(v.qty))
      return `البيع بـ ${Math.round(kg * Number(v.unit_price)).toLocaleString('en-US')} جنيه`
    },
    liveTotal: (v) => {
      const wb = weighedBoxes(v)
      if (!(wb ? wb.net > 0 : +v.qty > 0) || !(+v.unit_price > 0)) return ''
      const boxW = v.unit === 'بوكسة' ? (v.box_kg === 'custom' ? Number(v.box_kg_custom) : Number(v.box_kg)) : 0
      const kg = wb ? wb.net : (v.unit === 'بوكسة' ? Number(v.qty) * (boxW || 0) : Number(v.qty))
      if (!kg) return ''
      const perBox = v.unit === 'بوكسة' && +v.fish_per_box > 0 ? Math.round((wb ? wb.count : Number(v.qty)) * Number(v.fish_per_box)) : null
      const total = Math.round(kg * Number(v.unit_price))
      const head = wb
        ? `${wb.count} بوكسة · صافي ${Math.round(wb.net * 100) / 100} كجم بعد الطرح${perBox ? ` · ${perBox} سمكة` : ''}`
        : (v.unit === 'بوكسة'
          ? `${v.qty} بوكسة × ${boxW} كجم = ${Math.round(kg * 100) / 100} كجم${perBox ? ` · ${perBox} سمكة (متوسط ${Math.round((boxW * 1000) / Number(v.fish_per_box))} جم)` : ''}`
          : `${(+v.qty).toLocaleString('en-US')} كجم`)
      const pct = v.worker_id && +v.worker_pct > 0 ? Math.min(100, +v.worker_pct) : 0
      const share = pct ? Math.round(total * pct / 100) : 0
      return `${head} · ${total.toLocaleString('en-US')} جنيه${share ? ` · العامل ${share.toLocaleString('en-US')} · يفضّل لك ${(total - share).toLocaleString('en-US')}` : ''}`
    },
  },
  death: {
    title: 'سجّل نافق',
    description: 'عدد بس، من غير فلوس. الخسارة الكبيرة تتسجل في الكوارث.',
    fields: (o = {}) => [
      { name: 'species', label: 'نوع السمك', type: 'select', options: (o.fishTypes && o.fishTypes.length ? o.fishTypes : ['بلطي']).map((t) => ({ value: t, label: t })), defaultValue: (o.fishTypes && o.fishTypes[0]) || 'بلطي' },
      { name: 'unit', label: 'الوحدة', type: 'select', options: [{ value: 'سمكة', label: 'سمكة' }, { value: 'بوكسة', label: 'بوكسة' }], defaultValue: 'سمكة' },
      { name: 'qty', label: 'عدد النافق', type: 'number', required: true, hint: 'بالسمكة أو بالبوكسة، حسب الوحدة فوق' },
      { name: 'box_kg', label: 'وزن البوكسة (كجم)', type: 'select', options: [{ value: '25', label: '25 كجم' }, { value: '12', label: '12 كجم' }, { value: '10', label: '10 كجم' }, { value: 'custom', label: 'مقاس تاني' }], defaultValue: '25', hint: 'بيتستخدم لما الوحدة بوكسة' },
      { name: 'box_kg_custom', label: 'لو مقاس تاني، اكتب الوزن', type: 'number' },
      { name: 'fish_per_box', label: 'عدد السمك في البوكسة (اختياري)', type: 'number' },
      { name: 'note', label: 'ملاحظة (اختياري)', placeholder: 'الصبح في حوض 2' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    liveTotal: (v) => {
      if (!(+v.qty > 0)) return ''
      if (v.unit !== 'بوكسة') return `${(+v.qty).toLocaleString('en-US')} سمكة نافقة`
      const boxW = v.box_kg === 'custom' ? Number(v.box_kg_custom) : Number(v.box_kg)
      if (!boxW) return ''
      const perBox = +v.fish_per_box > 0 ? Math.round(Number(v.qty) * Number(v.fish_per_box)) : null
      return `${v.qty} بوكسة × ${boxW} كجم = ${Math.round(Number(v.qty) * boxW * 100) / 100} كجم${perBox ? ` · ${perBox} سمكة` : ''}`
    },
    build: (v) => {
      const boxW = v.unit === 'بوكسة' ? (v.box_kg === 'custom' ? Number(v.box_kg_custom) : Number(v.box_kg)) : null
      const perBox = v.unit === 'بوكسة' && +v.fish_per_box > 0 ? +v.fish_per_box : null
      const count = v.unit === 'بوكسة' ? (perBox ? Math.round(Number(v.qty) * perBox) : null) : Number(v.qty)
      return {
        kind: 'death', category: 'نافق',
        species: v.species || null,
        title: `نافق ${v.qty} ${v.unit}`,
        amount: 0, unit: v.unit, qty: Number(v.qty), box_kg: boxW, fish_per_box: perBox,
        fish_count: count, kg: boxW ? Math.round(Number(v.qty) * boxW * 100) / 100 : null,
        note: v.note || null, entry_date: v.entry_date,
      }
    },
  },
  custom: {
    title: 'سجّل أي حاجة',
    description: 'اكتب اللي حصل بكلامك، والمبلغ لو فيه فلوس بتتحسب على الدورة.',
    fields: () => [
      { name: 'title', label: 'اسم الحاجة', required: true, placeholder: 'مثال: تصليح سور الحوض' },
      { name: 'note', label: 'اللي حصل', placeholder: 'اكتب التفاصيل اللي تحب تفتكرها بعدين' },
      { name: 'amount', label: 'المبلغ (جنيه) لو فيه', type: 'number', hint: 'سيبه فاضي لو الحكاية مفيهاش فلوس' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({
      kind: 'custom', category: (v.title || '').trim(), title: (v.title || '').trim(),
      amount: v.amount ? +v.amount : 0, note: v.note || null, entry_date: v.entry_date,
    }),
    confirm: (v) => (v.amount ? `${v.title} بـ ${(+v.amount).toLocaleString('en-US')} جنيه` : v.title),
  },
  loss: {
    title: 'سجّل كارثة',
    // الحادثة لازم تكون على اسم عامل: السؤال الأول هو مين، مش المبلغ
    fields: ({ workers }) => [
      { name: 'worker_id', label: 'الحادثة على اسم مين؟', type: 'select', required: true,
        options: [{ value: '', label: 'اختار العامل' },
          ...(workers || []).filter((w) => w.active !== 0).map((w) => ({ value: String(w.id), label: w.role ? `${w.name} · ${w.role}` : w.name }))] },
      listField('loss', 'cause', 'السبب'),
      { name: 'amount', label: 'قيمة الخسارة (جنيه)', type: 'number', required: true },
      { name: 'fish_count', label: 'عدد السمك (تقريبي)', type: 'number' },
      { name: 'note', label: 'تفاصيل', placeholder: '900 سمكة وزن 300 جم' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({ kind: 'loss', category: 'كارثة', title: `خسارة: ${v.cause}`, amount: +v.amount, fish_count: v.fish_count ? +v.fish_count : null, note: v.note, entry_date: v.entry_date }),
  },
  stock: {
    title: 'سجّل إصبعية',
    fields: () => [
      { name: 'fish_count', label: 'عدد الإصبعية', type: 'number', required: true },
      { name: 'per_thousand', label: 'السعر للألف (جنيه)', type: 'number', required: true },
      { name: 'stocked_avg_g', label: 'وزن الإصبعية (جرام للسمكة)', type: 'number', hint: 'لو كتبته، النمو ومعامل التحويل بيتحسبوا منه' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({
      kind: 'stock', category: 'إصبعية', title: `إصبعية ${(+v.fish_count).toLocaleString('en-US')}`,
      amount: Math.round((+v.fish_count / 1000) * +v.per_thousand * 100) / 100,
      fish_count: +v.fish_count, stocked_avg_g: v.stocked_avg_g ? +v.stocked_avg_g : null,
      entry_date: v.entry_date,
    }),
    // سعر الألف جنب العدد، عشان الغلطة تبان قبل الحفظ
    liveTotal: (v) => {
      const n = +v.fish_count, p = +v.per_thousand
      if (!(n > 0) || !(p > 0)) return ''
      const total = Math.round((n / 1000) * p * 100) / 100
      return `${n.toLocaleString('en-US')} إصبعية × ${p.toLocaleString('en-US')} جنيه للألف = ${total.toLocaleString('en-US')} جنيه`
    },
  },
}

export async function openEntrySheet({ kind, cycleId, onSaved, initial, workers, fishTypes, harvests }) {
  const spec = SPECS[kind]
  if (!spec || !cycleId) { showToast('اختار الدورة الأول', 'error'); return null }
  const res = await openSheet({
    title: spec.title,
    description: spec.description || 'الأرقام تقريبية مقبولة، تقدر تعدّلها بعدين.',
    fields: [...spec.fields({ workers, fishTypes, harvests }).map((f) => (initial && initial[f.name] !== undefined ? { ...f, defaultValue: initial[f.name] } : f)),
      // الكارثة بتتسجل في سجل الحوادث نفسه، فمفيش صورة تتعلّق بحركة في السجل
      ...(kind === 'loss' ? [] : [{ name: 'photo', label: 'صورة (اختياري)', type: 'photo', hint: 'صور من الموبايل، بتتصغّر لوحدها قبل الرفع' }])],
    submitLabel: 'احفظ',
    liveTotal: spec.liveTotal,
    onSubmit: async (values) => {
      const payload = { ...spec.build(values), cycle_id: cycleId }
      // السجل الحر ممكن يكون حكاية من غير فلوس، وغيره لازم يكون فيه مبلغ
      // يوم العلف كمية بس: فلوسه بتتسجل على النقلة، فما ينفعش نطلب مبلغ في شيت العلف
      const moneyFree = payload.kind === 'custom' || payload.kind === 'death'
        || (payload.kind === 'feed' && Number(payload.kg) > 0)
      if (!moneyFree && !(payload.amount > 0)) throw Object.assign(new Error('المبلغ لازم يكون أكبر من صفر'), { fieldErrors: { amount: 'اكتب مبلغ أكبر من صفر' } })
      // حماية سعر الوحدة: رقم خرافي في خانة السعر بيطلع تكلفة غلط على الدورة كلها
      if (payload.kind === 'stock') {
        const perThousand = Number(values.per_thousand)
        if (perThousand > 10000) {
          throw Object.assign(new Error('السعر مش منطقي'), {
            fieldErrors: { per_thousand: `الخانة دي سعر الألف إصبعية، مش سعر السمكة. ${perThousand.toLocaleString('en-US')} جنيه للألف يعني ${Math.round(perThousand / 10) / 100} جنيه للسمكة.` },
          })
        }
      }
      if (payload.kind === 'sale' && Number(payload.unit_price) > 500) {
        throw Object.assign(new Error('السعر مش منطقي'), {
          fieldErrors: { unit_price: `سعر الكيلو ${Number(payload.unit_price).toLocaleString('en-US')} جنيه — ده مش سعر سمك. الخانة دي سعر الكيلو الواحد.` },
        })
      }
      // الكارثة بتتكتب في جدول الحوادث (وعليها اسم العامل)، والحركة المالية بتتولد منه،
      // فالسجل والحوادث بيقروا من نفس الحقيقة.
      if (payload.kind === 'loss') {
        if (!values.worker_id) throw Object.assign(new Error('اختار العامل اللي الحادثة على اسمه'), { fieldErrors: { worker_id: 'اختار العامل' } })
        const inc = await addIncident({
          title: payload.title,
          kind: values.cause,
          value: payload.amount,
          detail: payload.note || null,
          entry_date: payload.entry_date,
          worker_id: Number(values.worker_id),
          cycle_id: cycleId,
        })
        return { ...payload, incidents: inc?.incidents ?? null }
      }
      if (payload.kind === 'sale' && values.new_type && values.new_type.trim()) {
        try { await addFishType(values.new_type.trim()) } catch { /* النوع هيتسجل مع البيعة على أي حال */ }
      }
      const saved = await addEntry(payload)
      return { ...payload, entry_id: saved?.entry_id ?? null }
    },
    afterSave: async (values, out) => {
      if (!values.photo || !out?.entry_id) return
      const thumb = await makeThumb(values.photo)
      await uploadPhoto(out.entry_id, values.photo, thumb)
    },
  })
  if (res) {
    showToast(spec.confirm ? `${spec.confirm(res)} — اتسجّل` : 'اتسجّل')
    if (onSaved) onSaved(res)
  }
  return res
}


// أكتر من جسم مية شغال؟ الحركة لازم تتحط على واحد بعينه، مش على أول دورة في القايمة.
// واحد بس شغال: هو. مفيش: بنقول. أكتر: بنسأل على أنهي واحد.
export async function pickRunningCycle(d) {
  const running = (d?.cycles || []).filter((c) => c?.status === 'running')
  if (!running.length) { showToast('مفيش دورة شغالة تسجل عليها', 'error'); return null }
  if (running.length === 1) return running[0].id
  const opts = running.map((c) => ({ value: String(c.id), label: c.unitLabel || c.name }))
  const r = await openSheet({
    title: 'على أنهي دورة؟',
    description: 'فيه أكتر من جسم مية شغال. اختار الحركة بتتسجل على أنهي واحد.',
    fields: [{ name: 'cycle_id', label: 'الدورة', type: 'select', options: opts, defaultValue: opts[0].value }],
    submitLabel: 'كمّل',
    onSubmit: async (v) => v,
  })
  return r ? Number(r.cycle_id) : null
}

// لوط التسكين: نوع + عدد + وزن وقت التسكين + سعر الألف + المفرخ.
// اللوط بيكتب حركة إصبعية في السجل، فالفلوس تفضل في مكان واحد والحسابات ما تفرقش.
export async function openLotSheet({ pondId, cycleId, fishTypes, dryings, onSaved }) {
  const types = (fishTypes || []).map((t) => (typeof t === 'string' ? t : t.name)).filter(Boolean)
  const opts = (types.length ? types : ['بلطي', 'بوري', 'قراميط']).map((t) => ({ value: t, label: t }))
  // لو الحوض كان قافل قبل التسكينة، التسكينة بتتعلّم على القفلة عشان بداية الدورة تبان
  const dryOpts = [{ value: '', label: 'مفيش' }].concat((dryings || []).map((x) => ({
    value: String(x.id),
    label: `قافل من ${arDate(x.from)}${x.ready ? ` لـ${arDate(x.ready)}` : ' (لسه)'} · ${countedText(x.days, NOUN.day)}`,
  })))
  const res = await openSheet({
    title: 'سجّل تسكينة',
    description: 'كل نوع لوحده: عدده ووزنه وسعره. المجموع والوزن المتوسط بيتحسبوا لوحدهم.',
    submitLabel: 'احفظ',
    fields: [
      // نوع التسكين: الفلاح بيفرّق بين هبوش وزريعة وزريعة محضنة، والكلمة مش في النظام
      { name: 'stock_kind', label: 'نوع التسكين', type: 'select', options: [{ value: 'زريعة', label: 'زريعة' }, { value: 'هبوش', label: 'هبوش' }, { value: 'زريعة محضنة', label: 'زريعة محضنة' }], defaultValue: 'زريعة' },
      { name: 'species', label: 'نوع السمك', type: 'select', options: opts, defaultValue: opts[0]?.value || 'بلطي' },
      { name: 'fish_count', label: 'عدد الإصبعية', type: 'number', required: true },
      { name: 'avg_g', label: 'وزن الإصبعية (جرام للسمكة)', type: 'number', hint: 'الوزن وقت التسكين، بيدخل في حساب النمو' },
      { name: 'unit_price', label: 'السعر للألف (جنيه)', type: 'number', hint: 'من غيره تكلفة الدورة تفضل ناقصة' },
      { name: 'supplier', label: 'المفرخ (اختياري)', type: 'text' },
      { name: 'lot_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
      ...(dryings && dryings.length ? [{ name: 'drying_id', label: 'الحوض كان قافل قبله؟', type: 'select', options: dryOpts, defaultValue: '', hint: 'لو التسكينة بعد تجفيف، الدورة تبدأ من هنا' }] : []),
    ],
    liveTotal: (v) => {
      const n = +v.fish_count, p = +v.unit_price
      if (!(n > 0) || !(p > 0)) return ''
      const total = Math.round((n / 1000) * p * 100) / 100
      return `${n.toLocaleString('en-US')} إصبعية × ${p.toLocaleString('en-US')} جنيه للألف = ${total.toLocaleString('en-US')} جنيه`
    },
    onSubmit: async (v) => {
      // حماية: الخانة دي سعر الألف، مش إجمالي التسكينة
      if (+v.unit_price > 10000) {
        throw Object.assign(new Error('السعر مش منطقي'), {
          fieldErrors: { unit_price: `الخانة دي سعر الألف إصبعية، مش إجمالي التسكينة. ${(+v.unit_price).toLocaleString('en-US')} جنيه للألف يعني ${Math.round(+v.unit_price / 10) / 100} جنيه للسمكة.` },
        })
      }
      await addLot({
        stock_kind: v.stock_kind || 'زريعة',
        pond_id: pondId, cycle_id: cycleId, species: v.species, fish_count: +v.fish_count,
        avg_g: v.avg_g ? +v.avg_g : null, unit_price: v.unit_price ? +v.unit_price : null,
        supplier: v.supplier || null, lot_date: v.lot_date || today(),
        drying_id: v.drying_id ? +v.drying_id : null,
      })
      return v
    },
  })
  if (res) { showToast('اتسجلت التسكينة'); if (onSaved) onSaved(res) }
  return res
}

// تعديل حركة مسجّلة: نفس فكرة الشيت، بس بيمشي على PUT بدل POST.
export async function openEntryEdit(entry, onSaved) {
  const isFuel = /سولار|ديزل|وقود|بنزين/.test(`${entry.title || ''} ${entry.category || ''}`)
  const fields = [
    { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true, defaultValue: String(entry.amount ?? '') },
  ]
  if (entry.kg != null) fields.push({ name: 'kg', label: `الكمية (${isFuel ? 'لتر' : 'كجم'})`, type: 'number', defaultValue: String(entry.kg) })
  if (entry.unit_price != null) fields.push({ name: 'unit_price', label: 'سعر الوحدة (جنيه)', type: 'number', defaultValue: String(entry.unit_price) })
  fields.push({ name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: entry.date || today() })

  return openSheet({
    title: 'عدّل الحركة',
    description: `${entry.title} · ${arDate(entry.date)}`,
    fields,
    submitLabel: 'احفظ التعديل',
    deleteLabel: 'امسح الحركة',
    onDelete: async () => {
      await deleteEntry(entry.id)
      showToast('اتشالت الحركة')
      if (onSaved) onSaved()
    },
    onSubmit: async (v) => {
      await updateEntry(entry.id, {
        amount: +v.amount,
        ...(entry.kg != null ? { kg: v.kg === '' ? null : +v.kg } : {}),
        ...(entry.unit_price != null ? { unit_price: v.unit_price === '' ? null : +v.unit_price } : {}),
        entry_date: v.entry_date || entry.date,
      })
      showToast('اتحفظ التعديل')
      if (onSaved) onSaved()
      return true
    },
  })
}
