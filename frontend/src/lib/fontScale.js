// مقياس الخط: متغير واحد على جذر الصفحة بيغيّر كل الشاشات، والاختيار محفوظ على جهاز المستخدم.
// الأساس 18px، والثلاث مستويات بتضرب فيه. الافتراضي «كبير».
export const FONT_LEVELS = [
  { key: 'normal', label: 'عادي', scale: 0.9 },
  { key: 'large', label: 'كبير', scale: 1 },
  { key: 'xlarge', label: 'كبير جدًا', scale: 1.12 },
]

const KEY = 'ff_scale'

export function savedFontLevel() {
  try {
    const v = localStorage.getItem(KEY)
    return FONT_LEVELS.some((l) => l.key === v) ? v : 'large'
  } catch { return 'large' }
}

export function applyFontLevel(level) {
  const found = FONT_LEVELS.find((l) => l.key === level) || FONT_LEVELS[1]
  document.documentElement.style.setProperty('--ff-scale', String(found.scale))
  try { localStorage.setItem(KEY, found.key) } catch { /* المتصفح قافل التخزين */ }
  return found.key
}
