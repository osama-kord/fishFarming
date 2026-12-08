import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm } from '../components/ui'
import { getUsers, addUser, deleteUser } from '../lib/api'
import { Counted, NOUN } from '../lib/format'
import { FONT_LEVELS, applyFontLevel, savedFontLevel } from '../lib/fontScale'

export default function Users() {
  const [state, setState] = useState({ loading: true, users: [], me: null, error: null })
  const [fontLevel, setFontLevel] = useState(savedFontLevel())

  const load = async () => {
    try {
      const r = await getUsers()
      setState({ loading: false, users: r.users || [], me: r.me || null, error: null })
    } catch (e) {
      setState({ loading: false, users: [], me: null, error: e?.message || 'مش قادر أجيب الحسابات' })
    }
  }
  useEffect(() => { load() }, [])

  const isOwner = state.me?.role === 'owner'

  const addSheet = async () => {
    const r = await openSheet({
      title: 'حساب جديد',
      description: 'كل واحد بحسابه، وكل حركة بتتكتب باسم اللي سجلها.',
      submitLabel: 'احفظ',
      fields: [
        { name: 'name', label: 'اسم صاحب الحساب', type: 'text', required: true },
        { name: 'username', label: 'اسم المستخدم', type: 'text', required: true, ltr: true, hint: 'حروف إنجليزي وأرقام، 3 على الأقل' },
        { name: 'password', label: 'كلمة السر', type: 'password', required: true, hint: '8 حروف على الأقل' },
        { name: 'role', label: 'الصلاحية', type: 'select', options: [{ value: 'member', label: 'يسجّل ويشوف' }, { value: 'owner', label: 'صاحب المزرعة — كل حاجة' }], defaultValue: 'member' },
      ],
      onSubmit: async (v) => {
        await addUser({ name: v.name, username: v.username, password: v.password, role: v.role })
        return v
      },
    })
    if (r) { showToast('اتعمل الحساب'); load() }
  }

  const remove = async (u) => {
    if (!(await askConfirm(`هنمسح حساب ${u.name || u.username}. مش هيقدر يدخل تاني.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteUser(u.id); showToast('اتمسح الحساب'); load() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  if (state.loading) return <div className="px-5 pt-6 text-[0.7778rem] font-semibold text-ink-3">بجيب الحسابات…</div>
  if (state.error) return <div className="px-5 pt-6"><EmptyState title="مش قادر أجيب الحسابات" line={state.error} action="جرّب تاني" onAction={load} /></div>

  return (
    <div className="pb-6">
      <SectionHead title="حجم الخط" note="بيتحفظ على جهازك" />
      <div className="px-5">
        <Card className="p-3.5">
          <p className="text-[0.7778rem] font-semibold leading-6 text-ink-2">بيغيّر كل الشاشات. «كبير» هو الافتراضي، و«كبير جدًا» لما تكون بعيد عن التليفون.</p>
          <div className="mt-2.5 flex gap-1.5">
            {FONT_LEVELS.map((l) => (
              <button key={l.key} type="button"
                onClick={() => { setFontLevel(applyFontLevel(l.key)); showToast('اتغيّر حجم الخط') }}
                className={`flex h-11 flex-1 items-center justify-center rounded-lg border text-[0.8333rem] font-extrabold ${fontLevel === l.key ? 'border-green/40 bg-green-soft text-deep' : 'border-line text-ink-2'}`}>
                {l.label}
              </button>
            ))}
          </div>
        </Card>
      </div>

      <SectionHead title="المستخدمين والحسابات" note={<Counted n={state.users.length} forms={NOUN.account} />} />
      <div className="grid gap-2 px-5">
        {state.users.map((u) => (
          <Card key={u.id} className="flex items-center gap-2.5 p-3.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold-soft text-deep"><Icon name="user" size={17} /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[1rem] font-extrabold">{u.name || u.username}</p>
              <p className="mt-0.5 truncate text-[0.7778rem] font-semibold text-ink-3" dir="ltr">{u.username}</p>
            </div>
            {u.role === 'owner' ? <Pill tone="gold">صاحب المزرعة</Pill> : <Pill>يسجّل ويشوف</Pill>}
            {isOwner && state.me?.id !== u.id ? (
              <button type="button" aria-label={`امسح حساب ${u.username}`} onClick={() => remove(u)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-3 active:bg-paper-2">
                <Icon name="x" size={15} />
              </button>
            ) : null}
          </Card>
        ))}
      </div>

      {isOwner ? (
        <div className="mt-3 px-5">
          <button type="button" onClick={addSheet}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
            <Icon name="plus" size={16} className="text-gold" /> حساب جديد
          </button>
          <p className="mt-2 text-[0.7778rem] font-semibold leading-5 text-ink-3">
            كل حركة بتتكتب باسم اللي سجلها، فالسجل بيقول مين عمل إيه.
          </p>
        </div>
      ) : (
        <p className="mt-3 px-5 text-[0.7778rem] font-semibold leading-5 text-ink-3">
          الحسابات بتتضاف من حساب صاحب المزرعة.
        </p>
      )}
    </div>
  )
}
