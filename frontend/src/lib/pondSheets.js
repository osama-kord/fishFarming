import { askConfirm, openSheet, showToast } from '../components/ui'
import { addPond, updatePond, deletePond, bootstrap } from './api'

// إضافة حوض أو تعديله: نفس التحقق في الاتنين، والمساحة لازم أكبر من صفر
export async function openPondSheet({ pond = null } = {}) {
  const editing = Boolean(pond)
  const r = await openSheet({
    title: editing ? 'تعديل الحوض' : 'ضيف حوض',
    description: editing ? 'الاسم والمساحة والنوع.' : 'المساحة لازم تكون أكبر من صفر فدان.',
    fields: [
      { name: 'name', label: 'اسم الحوض', required: true, placeholder: 'حوض 3', defaultValue: editing ? pond.name : '' },
      { name: 'feddan', label: 'المساحة (فدان)', type: 'number', required: true, defaultValue: editing ? String(pond.feddan) : '' },
      { name: 'species', label: 'النوع', placeholder: 'بلطي + بوري', defaultValue: editing ? (pond.species || '') : '' },
      // وصل الحوض بالحوض اللي بعده: المتوصلين مع بعض جسم مية واحد
      {
        name: 'open_next', label: 'مفتوح مع اللي بعده؟', type: 'select',
        options: [{ value: '1', label: 'نعم' }, { value: '0', label: 'لأ' }],
        defaultValue: editing ? (pond.openNext ? '1' : '0') : '0',
        hint: 'نعم: الحوض ده والحوض اللي بعده جسم مية واحد — العدد والوزن والعلف والفلوس بيتحسبوا عليهم مع بعض. لأ: الحوض لوحده. المية والعلاج بيتسجلوا على كل حوض لوحده في الحالتين.',
      },
    ],
    submitLabel: editing ? 'احفظ' : 'ضيف',
    onSubmit: async (v) => {
      const name = String(v.name || '').trim()
      const feddan = Number(v.feddan)
      if (!name) throw Object.assign(new Error('اسم الحوض مطلوب'), { fieldErrors: { name: 'اكتب اسم الحوض' } })
      if (!Number.isFinite(feddan) || feddan <= 0) throw Object.assign(new Error('المساحة لازم تكون أكبر من صفر'), { fieldErrors: { feddan: 'اكتب مساحة أكبر من صفر' } })
      const openNext = String(v.open_next) === '1'
      if (editing) await updatePond(pond.id, { name, feddan, species: String(v.species || '').trim(), open_next: openNext })
      else await addPond({ name, feddan, species: String(v.species || '').trim(), open_next: openNext })
      return v
    },
  })
  if (r) showToast(editing ? 'اتحفظت بيانات الحوض' : 'اتضاف الحوض')
  return r
}

// مسح حوض: بيسأل الأول، ولو الحوض عليه دورات أو حركات السيرفر بيرفض ويقول السبب
export async function removePond(pond) {
  const ok = await askConfirm(`هيتمسح ${pond.name} نهائي. الحوض اللي عليه دورات أو حركات ما بيتمسحش.`, { title: 'مسح الحوض', danger: true, confirmLabel: 'امسح' })
  if (!ok) return false
  try {
    await deletePond(pond.id)
    showToast('اتمسح الحوض')
    return true
  } catch (e) {
    showToast(e?.message || 'الحوض ما اتمسحش', 'error')
    return false
  }
}

export async function reloadAfterPond() {
  try { return await bootstrap({ force: true }) } catch { return null }
}
