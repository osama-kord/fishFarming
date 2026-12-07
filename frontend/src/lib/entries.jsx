// The one entry form. Every screen opens it with a kind and gets the same fields,
// the same "تقريبي" freedom, and the same API call.
import { openSheet, showToast } from '../components/ui'
import { addEntry } from './api'
import { today } from './format'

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
