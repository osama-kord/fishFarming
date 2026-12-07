// The one entry form. Every screen opens it with a kind and gets the same fields,
// the same "تقريبي" freedom, and the same API call.
import { openSheet, showToast } from '../components/ui'
import { addEntry, updateEntry } from './api'
import { today, arDate } from './format'

const EXPENSE_CATS = ['سولار', 'عمالة', 'أدوية', 'صيانة', 'إيجار', 'حصاد ونقل', 'أخرى']
const LOSS_CAUSES = ['نفوق', 'سرقة', 'مرض', 'كهرباء', 'أخرى']

const SPECS = {
  feed: {
    title: 'سجّل علف',
    fields: () => [
      { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true, placeholder: 'مثال 28000', hint: 'بالجنيه، تقديري مقبول' },
      { name: 'kg', label: 'الكمية (كجم)', type: 'number', hint: 'لو مش متأكد، اكتب أقرب رقم' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({ kind: 'feed', category: 'علف', title: `علف ${v.kg ? v.kg + ' كجم' : ''}`.trim(), amount: +v.amount, kg: v.kg ? +v.kg : null, entry_date: v.entry_date }),
  },
  delivery: {
    title: 'سجّل نقلة',
    fields: () => [
      { name: 'what', label: 'جبت إيه؟', required: true, placeholder: 'سبلة، علف، إصبعية' },
      { name: 'qty', label: 'الكمية', type: 'number', required: true, placeholder: 'مثال 1000' },
      { name: 'unit', label: 'الوحدة', type: 'select', options: ['كجم', 'شكارة', 'طن', 'عدد'], defaultValue: 'كجم' },
      { name: 'amount', label: 'سعر البضاعة (جنيه)', type: 'number', required: true },
      { name: 'transport', label: 'تكلفة النقلة (جنيه)', type: 'number', hint: 'المواصلات لوحدها، غير سعر البضاعة' },
      { name: 'party', label: 'من عند مين (اختياري)', placeholder: 'اسم التاجر أو المورد' },
      { name: 'paid', label: 'الدفع', type: 'select', options: [{ value: 'cash', label: 'مدفوع' }, { value: 'credit', label: 'عليه' }], defaultValue: 'cash' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({
      kind: 'delivery',
      category: v.what,
      title: `${v.what} ${v.qty} ${v.unit}`,
      amount: +v.amount,
      kg: v.unit === 'كجم' ? +v.qty : null,
      transport: v.transport ? +v.transport : 0,
      unit: v.unit,
      party: v.party || null,
      credit: v.paid === 'credit',
      entry_date: v.entry_date,
    }),
  },
  expense: {
    title: 'سجّل مصروف',
    fields: () => [
      { name: 'category', label: 'البند', type: 'select', options: EXPENSE_CATS, defaultValue: EXPENSE_CATS[0] },
      { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true },
      { name: 'title', label: 'البيان (اختياري)', placeholder: 'سولار 300 لتر' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({ kind: 'expense', category: v.category, title: v.title || v.category, amount: +v.amount, entry_date: v.entry_date }),
  },
  sale: {
    title: 'سجّل بيع',
    fields: () => [
      { name: 'kg', label: 'الكمية (كجم)', type: 'number', required: true },
      { name: 'unit_price', label: 'سعر الكيلو (جنيه)', type: 'number', required: true },
      { name: 'paid', label: 'الدفع', type: 'select', options: [{ value: 'cash', label: 'نقدي' }, { value: 'credit', label: 'آجل' }], defaultValue: 'cash' },
      { name: 'who', label: 'اسم المشتري (لو آجل)', placeholder: 'تاجر السوق' },
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({
      kind: 'sale', category: 'بيع', title: 'بيع',
      amount: Math.round(+v.kg * +v.unit_price * 100) / 100,
      kg: +v.kg, unit_price: +v.unit_price,
      credit: v.paid === 'credit' ? 1 : 0, who: v.who, entry_date: v.entry_date,
    }),
    confirm: (v) => `البيع بـ ${Math.round(+v.kg * +v.unit_price).toLocaleString('en-US')} جنيه`,
    liveTotal: (v) => (+v.kg > 0 && +v.unit_price > 0)
      ? `${(+v.kg).toLocaleString('en-US')} كجم × ${(+v.unit_price).toLocaleString('en-US')} = ${Math.round(+v.kg * +v.unit_price).toLocaleString('en-US')} جنيه`
      : '',
  },
  loss: {
    title: 'سجّل كارثة',
    fields: () => [
      { name: 'cause', label: 'السبب', type: 'select', options: LOSS_CAUSES, defaultValue: LOSS_CAUSES[0] },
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
      { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today(), hint: 'يوم / شهر / سنة' },
    ],
    build: (v) => ({
      kind: 'stock', category: 'إصبعية', title: `إصبعية ${(+v.fish_count).toLocaleString('en-US')}`,
      amount: Math.round((+v.fish_count / 1000) * +v.per_thousand * 100) / 100,
      fish_count: +v.fish_count, entry_date: v.entry_date,
    }),
  },
}

export async function openEntrySheet({ kind, cycleId, onSaved, initial }) {
  const spec = SPECS[kind]
  if (!spec || !cycleId) { showToast('اختار الدورة الأول', 'error'); return null }
  const res = await openSheet({
    title: spec.title,
    description: 'الأرقام تقديرية مقبولة، تقدر تعدّلها بعدين.',
    fields: spec.fields().map((f) => (initial && initial[f.name] !== undefined ? { ...f, defaultValue: initial[f.name] } : f)),
    submitLabel: 'احفظ',
    liveTotal: spec.liveTotal,
    onSubmit: async (values) => {
      const payload = { ...spec.build(values), cycle_id: cycleId }
      if (!(payload.amount > 0)) throw Object.assign(new Error('المبلغ لازم يكون أكبر من صفر'), { fieldErrors: { amount: 'اكتب مبلغ أكبر من صفر' } })
      await addEntry(payload)
      return payload
    },
  })
  if (res) {
    showToast(spec.confirm ? `${spec.confirm(res)} — اتسجّل` : 'اتسجّل')
    if (onSaved) onSaved(res)
  }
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
