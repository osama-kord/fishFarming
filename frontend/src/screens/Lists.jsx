import { Card, SectionHead, showToast, openSheet, LoadState, Pill } from '../components/ui'
import { addListItem, updateListItem, deleteListItem } from '../lib/api'
import { useData } from '../lib/useData'

// القوايم: بنود المصاريف وأسباب النفوق وأنواع الالتزامات وغيرها، كل مزرعة لوحدها
const KINDS = [
  { key: 'expense', title: 'بنود المصاريف', line: 'اللي بتختار منه لما تسجل مصروف' },
  { key: 'loss', title: 'أسباب النفوق والخسارة', line: 'اللي بتختار منه لما تسجل نافق أو كارثة' },
  { key: 'obligation', title: 'أنواع الالتزامات', line: 'اللي بتختار منه لما تضيف استحقاق' },
  { key: 'worker_role', title: 'وظايف العمال', line: 'عامل، غفير، فني' },
  { key: 'pay_kind', title: 'طريقة أجر العامل', line: 'شهري، باليوم، نسبة' },
  { key: 'feed_type', title: 'نوع العلف', line: 'علف، سبلة' },
  { key: 'truck', title: 'نوع عربية الحصاد', line: 'تلاجة، براميل' },
  { key: 'water', title: 'مصدر مية الري', line: 'الترعة، ماكينة، تاني' },
]

export default function Lists() {
  const { d, error, reload } = useData()
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const lists = d.lists || {}

  const edit = (kind, item) => openSheet({
    title: item ? 'عدّل البند' : 'ضيف بند',
    description: 'التعديل بيأثر على الاختيار الجاي بس. الحركات القديمة بتفضل باسمها زي ما هي.',
    fields: [{ name: 'name', label: 'الاسم', required: true, defaultValue: item ? item.name : '' }],
    submitLabel: 'احفظ',
    onSubmit: async (v) => {
      if (item) await updateListItem(item.id, { name: v.name })
      else await addListItem(kind, v.name)
      await reload()
      showToast('اتحفظ')
    },
  })

  const remove = async (item) => {
    await deleteListItem(item.id)
    await reload()
    showToast('اتشال من الاختيار — الحركات القديمة زي ما هي')
  }

  const restore = async (item) => {
    await updateListItem(item.id, { active: true })
    await reload()
    showToast('رجع للاختيار')
  }

  return (
    <div className="pb-24">
      <SectionHead title="القوايم" note="كل مزرعة ليها بنودها" />
      <div className="space-y-3 px-5">
        {KINDS.map((k) => {
          const rows = lists[k.key] || []
          return (
            <Card key={k.key} className="p-3">
              <div className="flex items-center gap-2">
                <div className="min-w-0">
                  <p className="text-[1rem] font-extrabold">{k.title}</p>
                  <p className="text-[0.7778rem] font-semibold text-ink-3">{k.line}</p>
                </div>
                <button className="ms-auto shrink-0 rounded-xl bg-green px-3 py-1.5 text-[0.7778rem] font-extrabold text-white" onClick={() => edit(k.key, null)}>ضيف</button>
              </div>
              <div className="mt-2 divide-y divide-line-2 border-t border-line-2">
                {rows.length ? rows.map((it) => (
                  <div key={it.id} className="flex items-center gap-2 py-2">
                    <span className={`text-[0.8333rem] font-bold ${it.active ? '' : 'text-ink-3 line-through'}`}>{it.name}</span>
                    {it.active ? null : <Pill tone="line">مش في الاختيار</Pill>}
                    <span className="ms-auto flex shrink-0 items-center gap-1">
                      <button className="rounded-lg bg-paper-2 px-2 py-1 text-[0.7778rem] font-bold" onClick={() => edit(k.key, it)}>عدّل</button>
                      {it.active
                        ? <button className="rounded-lg bg-clay-soft px-2 py-1 text-[0.7778rem] font-bold text-clay" onClick={() => remove(it)}>امسح</button>
                        : <button className="rounded-lg bg-green-soft px-2 py-1 text-[0.7778rem] font-bold text-green" onClick={() => restore(it)}>رجّعه</button>}
                    </span>
                  </div>
                )) : <p className="py-2 text-[0.7778rem] font-semibold text-ink-3">مفيش بنود</p>}
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
