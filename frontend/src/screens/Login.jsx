import { useState } from 'react'
import Icon from '../components/Icon'
import { showToast } from '../components/ui'
import { login } from '../lib/api'

export default function Login({ onDone }) {
  // اسم المستخدم بيفضل مكتوب لو الصفحة اتعملها تحديث (تحقق الهوست). كلمة السر لا،
  // لأنها مش بتتخزن في المتصفح خالص.
  const [username, setUsername] = useState(() => { try { return sessionStorage.getItem('ff_login_user') || '' } catch { return '' } })
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await login(username.trim(), password)
      onDone()
    } catch (err) {
      showToast(err?.message || 'اسم المستخدم أو كلمة السر غلط', 'error')
    }
    setBusy(false)
  }

  const field = 'w-full rounded-xl border border-line bg-paper px-3 py-3 text-[1rem] font-semibold text-ink outline-none focus:border-gold'

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col justify-center bg-paper px-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-deep text-gold"><Icon name="fish" size={24} /></div>
        <div>
          <p className="text-[1.2222rem] font-extrabold">إدارة المزرعة</p>
          <p className="text-[0.7778rem] font-semibold text-ink-3">دخول المزرعة بتاعتك</p>
        </div>
      </div>
      <form onSubmit={submit} className="grid gap-3">
        <div>
          <label htmlFor="u" className="mb-1 block text-[0.8333rem] font-bold text-ink-2">اسم المستخدم</label>
          <input id="u" value={username} onChange={(e) => { setUsername(e.target.value); try { sessionStorage.setItem('ff_login_user', e.target.value) } catch { /* ignore */ } }} autoComplete="username" dir="ltr" className={field} />
        </div>
        <div>
          <label htmlFor="p" className="mb-1 block text-[0.8333rem] font-bold text-ink-2">كلمة السر</label>
          <input id="p" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" className={field} />
        </div>
        <button type="submit" disabled={busy}
          className="mt-1 min-h-12 rounded-xl bg-deep text-[1rem] font-extrabold text-white disabled:opacity-60">
          {busy ? '…' : 'ادخل'}
        </button>
      </form>
      <p className="mt-6 text-[0.7778rem] font-semibold leading-5 text-ink-3">
        كلمة السر بتتظبط مرة واحدة وقت التركيب. لو عايز تغيّرها، بتتغيّر من إعدادات السيرفر مش من الشاشة دي.
      </p>
    </div>
  )
}
