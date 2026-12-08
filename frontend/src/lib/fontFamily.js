// اختيار الخط العربي: خمس خطوط، كل واحد بيتحمّل لوحده أول ما تختاره، والـ subset العربي بس.
// Cairo متسجل أصلاً في index.css من على السيرفر، فما بيلزمهش تحميل زيادة.
export const FONT_FAMILIES = [
  { key: 'cairo', label: 'Cairo', family: '"Cairo"', css: 'fonts/Cairo.css' },
  { key: 'tajawal', label: 'Tajawal', family: '"Tajawal"', css: 'fonts/Tajawal.css' },
  { key: 'almarai', label: 'Almarai', family: '"Almarai"', css: 'fonts/Almarai.css' },
  { key: 'plex', label: 'IBM Plex Sans Arabic', family: '"IBM Plex Sans Arabic"', css: 'fonts/IBMPlexSansArabic.css' },
  { key: 'kufi', label: 'Noto Kufi Arabic', family: '"Noto Kufi Arabic"', css: 'fonts/NotoKufiArabic.css' },
]

const KEY = 'ff_font'

export function savedFontFamily() {
  try {
    const v = localStorage.getItem(KEY)
    return FONT_FAMILIES.some((f) => f.key === v) ? v : 'cairo'
  } catch { return 'cairo' }
}

// المسار بيتحسب من قاعدة الموقع (BASE_URL): الحي على /، والبريفيو على /preview/،
// فملف الخط ما يدوّرش على /fonts اللي مش موجود في البريفيو ويفضل ساكت على خط تاني.
function fontUrl(href) {
  const base = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/'
  return base.replace(/\/*$/, '/') + href
}

function loadCss(href) {
  if (!href) return
  const url = fontUrl(href)
  try {
    if (document.querySelector(`link[data-ff-font="${url}"]`)) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = url
    link.setAttribute('data-ff-font', url)
    document.head.appendChild(link)
  } catch { /* ignore */ }
}

export function applyFontFamily(key) {
  const found = FONT_FAMILIES.find((f) => f.key === key) || FONT_FAMILIES[0]
  loadCss(found.css)
  try {
    document.documentElement.style.setProperty('--font-sans', `${found.family}, ui-sans-serif, system-ui, sans-serif`)
    document.documentElement.setAttribute('data-font', found.key)
  } catch { /* ignore */ }
  try { localStorage.setItem(KEY, found.key) } catch { /* المتصفح قافل التخزين */ }
  return found.key
}
