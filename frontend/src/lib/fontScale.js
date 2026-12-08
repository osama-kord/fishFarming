// مقياس الخط: متغير واحد على جذر الصفحة بيغيّر كل الشاشات، والاختيار محفوظ على جهاز المستخدم.
// الأساس 20px: صغير 16px، عادي 19px (الافتراضي)، كبير 22px.
export const FONT_LEVELS = [
  { key: 'small', label: 'صغير', scale: 0.8 },
  { key: 'normal', label: 'عادي', scale: 0.95 },
  { key: 'large', label: 'كبير', scale: 1.1 },
]

const KEY = 'ff_scale'

export function savedFontLevel() {
  try {
    const v = localStorage.getItem(KEY)
    return FONT_LEVELS.some((l) => l.key === v) ? v : 'normal'
  } catch { return 'normal' }
}

export function applyFontLevel(level) {
  const found = FONT_LEVELS.find((l) => l.key === level) || FONT_LEVELS[1]
  document.documentElement.style.setProperty('--ff-scale', String(found.scale))
  // كلاس على الجذر بيتغير مع المستوى: عليه بتتقلل الخانات لما الخط يكبر
  try { document.documentElement.setAttribute('data-fs', found.key) } catch { /* ignore */ }
  try { localStorage.setItem(KEY, found.key) } catch { /* المتصفح قافل التخزين */ }
  return found.key
}
