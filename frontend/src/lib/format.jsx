// Arabic text with Latin digits: every number is isolated so signs, separators and
// units never flip. Same rule the workshop app uses.
export function Num({ children, className = '' }) {
  return <bdi dir="ltr" className={`money ${className}`}>{children}</bdi>
}

// لون الأرقام في النظام كله: رقم واحد بس أخضر في الشاشة (الرقم اللي الشاشة معمولة
// عشانه)، وكل الأرقام التانية حبر أسود، والأصفار رمادي، والبنّي للتحذير بس.
export const numTone = (hero, value) => (Number(value) === 0 ? 'text-ink-3' : hero ? 'text-green' : 'text-ink')

export function Money({ value, currency = 'جنيه', className = '', unitClass = '' }) {
  return (
    <span className={`inline-flex items-baseline gap-1 ${className}`}>
      <Num>{money(value)}</Num>
      {currency ? <span className={unitClass || 'text-[0.62em] font-semibold opacity-70'}>{currency}</span> : null}
    </span>
  )
}

// 46620 -> "46,620"   |   57.142 -> "57.14"   |   57.1 -> "57.1"
// نسبة من إجمالي: لو الإجمالي صفر مفيش نسبة، بنكتب شرطة بدل ما نكتب 0%
export const pct = (part, total) => (total > 0 ? `${Math.round((part / total) * 100)}%` : '—')

export function money(value) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  const rounded = Math.round(n * 100) / 100
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

// one decimal, for cost per kilo and averages
export function one(value) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return (Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 })
}

// تكلفة الكيلو: رقم حقيقي لو فيه مصروف وكيلو، ولو مفيش مصروف مسجّل بنقول كده
// بالكلام — الصفر بيقرا «الكيلو ببلاش»، واللي مش مسجّل مش صفر.
export function costPerKgText(value, why) {
  if (value === null || value === undefined || value === '') {
    return why === 'no_cost' ? 'لسه مفيش مصروف' : 'مش معروف'
  }
  return one(value)
}

// متوسط: لو المقام صفر مفيش متوسط — بنرجع null عشان يتكتب «—» مش NaN
export const avg = (num, den, digits = 1) => {
  const n = Number(num), d = Number(den)
  if (!Number.isFinite(n) || !Number.isFinite(d) || d <= 0) return null
  const f = 10 ** digits
  return Math.round((n / d) * f) / f
}

// two decimals, for invoice-style documents
export function money2(value) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  return (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

// A date in Arabic reads day first, so it must not sit inside the LTR number run.
export function DateText({ children, className = '' }) {
  return <bdi dir="rtl" className={className}>{children}</bdi>
}

export function arDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

export function arDateFull(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// الساعة بالعامية زي ما بتتقال: 6 الصبح، 12 الضهر، 6 المغرب، 11 بالليل
export function timeAr(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''))
  if (!m) return ''
  const h = Number(m[1])
  const h12 = h % 12 === 0 ? 12 : h % 12
  const part = h >= 5 && h < 12 ? 'الصبح' : h === 12 ? 'الضهر' : h > 12 && h < 17 ? 'بعد الضهر' : h >= 17 && h < 20 ? 'المغرب' : 'بالليل'
  return `${h12}${m[2] === '00' ? '' : ':' + m[2]} ${part}`
}

export function daysUntil(iso) {
  if (!iso) return 0
  const d = new Date(iso)
  const today = new Date()
  return Math.round((d - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000)
}

export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Arabic counted nouns: 1 singular, 2 dual, 3-10 plural, 11+ singular again.
export function count(n, forms) {
  const v = Number(n) || 0
  if (v === 1) return forms.one
  if (v === 2) return forms.two
  if (v >= 3 && v <= 10) return forms.few
  return forms.many
}

// واحد في العربي مبيتكتبش «1 دورة»: الواحد ليه صيغة لوحده («دورة واحدة»)،
// والتنين «دورتين»، ومن 3 لـ10 جمع، ومن 11 لفوق مفرد تاني.
const femWord = (w) => /(ة|ه)$/.test(String(w).trim())

export function countedText(n, forms) {
  const v = Number(n) || 0
  if (v === 0) return `مفيش ${forms.few}`
  if (v === 1) return `${forms.one} ${femWord(forms.one) ? 'واحدة' : 'واحد'}`
  if (v === 2) return forms.two
  return `${v} ${count(v, forms)}`
}

// A counted noun as Arabic writes it: the dual carries the number ("حوضين"),
// 3-10 take the plural, 11+ go back to the singular.
export function Counted({ n, forms, className = '' }) {
  const v = Number(n) || 0
  // صفر مش عدد بيتعدّ: "مفيش عمال" أطلع من "0 عامل"
  if (v === 0) return <span className={className}>مفيش {forms.few}</span>
  if (v === 1) return <span className={className}>{countedText(1, forms)}</span>
  if (v === 2) return <span className={className}>{forms.two}</span>
  return (
    <span className={className}>
      <Num>{v}</Num> {count(v, forms)}
    </span>
  )
}

export const NOUN = {
  pond: { one: 'حوض', two: 'حوضين', few: 'أحواض', many: 'حوض' },
  feddan: { one: 'فدان', two: 'فدانين', few: 'أفدنة', many: 'فدان' },
  due: { one: 'استحقاق', two: 'استحقاقين', few: 'استحقاقات', many: 'استحقاق' },
  entry: { one: 'حركة', two: 'حركتين', few: 'حركات', many: 'حركة' },
  item: { one: 'بند', two: 'بندين', few: 'بنود', many: 'بند' },
  motor: { one: 'موتور', two: 'موتورين', few: 'موتيرات', many: 'موتور' },
  cycle: { one: 'دورة', two: 'دورتين', few: 'دورات', many: 'دورة' },
  incident: { one: 'حادثة', two: 'حادثتين', few: 'حوادث', many: 'حادثة' },
  worker: { one: 'عامل', two: 'عاملين', few: 'عمال', many: 'عامل' },
  person: { one: 'شخص', two: 'اتنين', few: 'أشخاص', many: 'شخص' },
  lot: { one: 'تسكينة', two: 'تسكينتين', few: 'تسكينات', many: 'تسكينة' },
  account: { one: 'حساب', two: 'حسابين', few: 'حسابات', many: 'حساب' },
  payment: { one: 'دفعة', two: 'دفعتين', few: 'دفعات', many: 'دفعة' },
  handover: { one: 'تسليم', two: 'تسليمين', few: 'تسليمات', many: 'تسليم' },
  minute: { one: 'دقيقة', two: 'دقيقتين', few: 'دقايق', many: 'دقيقة' },
  sack: { one: 'شوال', two: 'شوالين', few: 'شوالات', many: 'شوال' },
  photo: { one: 'صورة', two: 'صورتين', few: 'صور', many: 'صورة' },
  period: { one: 'فترة موقّعة', two: 'فترتين موقّعتين', few: 'فترات موقّعة', many: 'فترة موقّعة' },
  sale: { one: 'بيعة', two: 'بيعتين', few: 'بيعات', many: 'بيعة' },
  feedMove: { one: 'نقلة علف', two: 'نقلتين علف', few: 'نقلات علف', many: 'نقلة علف' },
  sample: { one: 'عينة وزن', two: 'عينتي وزن', few: 'عينات وزن', many: 'عينة وزن' },
  treatment: { one: 'علاج', two: 'علاجين', few: 'علاجات', many: 'علاج' },
  reading: { one: 'قراية ميه', two: 'قرايتين ميه', few: 'قرايات ميه', many: 'قراية ميه' },
  waterTurn: { one: 'مناوبة ميه', two: 'مناوبتين ميه', few: 'مناوبات ميه', many: 'مناوبة ميه' },
  drying: { one: 'تجفيف', two: 'تجفيفين', few: 'تجفيفات', many: 'تجفيف' },
  day: { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' },
  buyer: { one: 'مشتري', two: 'مشترين', few: 'مشترين', many: 'مشتري' },
  broker: { one: 'سمسار', two: 'سمسارين', few: 'سماسرة', many: 'سمسار' },
  fuelLog: { one: 'تسجيل سولار', two: 'تسجيلين سولار', few: 'تسجيلات سولار', many: 'تسجيل سولار' },
  service: { one: 'صيانة موتور', two: 'صيانتين موتور', few: 'صيانات موتور', many: 'صيانة موتور' },
  powerCut: { one: 'قطعة كهربا', two: 'قطعتين كهربا', few: 'قطع كهربا', many: 'قطعة كهربا' },
  settlement: { one: 'تسوية قديمة', two: 'تسويتين قديمة', few: 'تسويات قديمة', many: 'تسوية قديمة' },
  duesAccount: { one: 'حساب مفتوح', two: 'حسابين مفتوحين', few: 'حسابات مفتوحة', many: 'حساب مفتوح' },
  harvest: { one: 'طلعة', two: 'طلعتين', few: 'طلعات', many: 'طلعة' },
  truck: { one: 'عربية', two: 'عربيتين', few: 'عربيات', many: 'عربية' },
  box: { one: 'بوكسة', two: 'بوكستين', few: 'بوكسات', many: 'بوكسة' },
  barrel: { one: 'برميل', two: 'برميلين', few: 'براميل', many: 'برميل' },
  grade: { one: 'درجة', two: 'درجتين', few: 'درجات', many: 'درجة' },
}

// One rule for every due date in the app. Negative days = late, 0-14 = soon, else on time.
export function dueStatus(days) {
  if (days === null || days === undefined || Number.isNaN(days)) return 'ok'
  if (days < 0) return 'late'
  if (days <= 14) return 'soon'
  return 'ok'
}

export const DUE_LABEL = { late: 'متأخر', soon: 'قريب', ok: 'في الميعاد' }

// Guard: a due date in the future can never be late.
export function assertDues(list, where) {
  for (const r of list || []) {
    if (r.days === null || r.days === undefined) continue
    if (r.days >= 0 && r.status === 'late') {
      throw new Error(`due status contradicts the date in ${where}: ${r.who || r.title} due ${r.due} in ${r.days} days but marked late`)
    }
    if (r.days < 0 && r.status !== 'late') {
      throw new Error(`overdue row not marked late in ${where}: ${r.who || r.title} due ${r.due}`)
    }
  }
}
