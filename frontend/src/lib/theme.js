// الوضع الليلي: فاتح / غامق / تلقائي. «تلقائي» بيتبع إعداد التليفون نفسه.
// الاختيار بيتحفظ على الجهاز زي حجم الخط، والكلاس بيتحط على جذر الصفحة.
export const THEME_LEVELS = [
  { key: 'light', label: 'فاتح' },
  { key: 'dark', label: 'غامق' },
  { key: 'auto', label: 'تلقائي' },
]

const KEY = 'ff_theme'

export function savedTheme() {
  try {
    const v = localStorage.getItem(KEY)
    return THEME_LEVELS.some((t) => t.key === v) ? v : 'light'
  } catch { return 'light' }
}

function prefersDark() {
  try { return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) } catch { return false }
}

export function applyTheme(level, { save = true } = {}) {
  const key = THEME_LEVELS.some((t) => t.key === level) ? level : 'light'
  const dark = key === 'dark' || (key === 'auto' && prefersDark())
  try { document.documentElement.classList.toggle('dark', dark) } catch { /* ignore */ }
  try { document.documentElement.setAttribute('data-theme', key) } catch { /* ignore */ }
  if (save) { try { localStorage.setItem(KEY, key) } catch { /* المتصفح قافل التخزين */ } }
  return key
}

// لما يختار «تلقائي» وبيغيّر إعداد التليفون، الشاشة بتتقلب لوحدها
export function watchSystemTheme() {
  let mq = null
  try { mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null } catch { mq = null }
  if (!mq) return () => {}
  const fn = () => { if (savedTheme() === 'auto') applyTheme('auto', { save: false }) }
  try { mq.addEventListener('change', fn) } catch { try { mq.addListener(fn) } catch { /* ignore */ } }
  return () => { try { mq.removeEventListener('change', fn) } catch { /* ignore */ } }
}
