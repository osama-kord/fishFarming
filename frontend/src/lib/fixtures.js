// Demo farm — the same finished cycle whose arithmetic was verified against the farmer's own numbers.
export const farm = { id: 1, name: 'مزرعة أبو عمر', place: 'طنطا', feddan: 8, ponds: 2 }

export const ponds = [
  { id: 1, name: 'حوض ١', feddan: 5, species: 'بلطي', status: 'closed', cycle: 'دورة بلطي مارس' },
  { id: 2, name: 'حوض ٢', feddan: 3, species: 'بلطي + بوري', status: 'running', cycle: 'دورة سبتمبر' },
]

export const closedTotals = {
  cost: 411380, revenue: 458000, profit: 46620, kgSold: 7200, costPerKg: 57.14,
  avgPrice: 63.61, fcr: 1.5, diedCount: 900, diedValue: 16080, inPondKg: 0, owedToYou: 105600,
}

export const runningTotals = { cost: 131425, inPondKg: 2250, costPerKg: 58.4, avgWeightG: 250, day: 86 }

export const costBreakdown = [
  { key: 'feed', label: 'علف', amount: 295400, color: 'var(--color-green)' },
  { key: 'rent', label: 'إيجار', amount: 25000, color: 'var(--color-ink-3)' },
  { key: 'fuel', label: 'سولار', amount: 18450, color: 'var(--color-gold)' },
  { key: 'fry', label: 'إصبعية', amount: 18250, color: 'var(--color-sky)' },
  { key: 'labor', label: 'عمالة', amount: 18000, color: 'var(--color-deep)' },
  { key: 'loss', label: 'كارثة', amount: 16080, color: 'var(--color-clay)' },
  { key: 'harvest', label: 'حصاد ونقل', amount: 9500, color: 'var(--color-line)' },
  { key: 'meds', label: 'أدوية', amount: 6500, color: 'var(--color-line)' },
  { key: 'maint', label: 'صيانة', amount: 4200, color: 'var(--color-line)' },
]

export const obligations = [
  { id: 1, title: 'قسط الموتور', amount: 12500, due: '2027-02-15', warn: 30, kind: 'machine' },
  { id: 2, title: 'إيجار الأرض (8 أفدنة)', amount: 60000, due: '2027-03-01', warn: 60, kind: 'land' },
  { id: 3, title: 'رخصة المزرعة', amount: 16000, due: '2027-04-30', warn: 60, kind: 'license' },
]

export const entries = [
  { id: 1, kind: 'sale', title: 'البيع الثالث', date: '2026-07-12', kg: 1600, unit_price: 66, amount: 105600, credit: true },
  { id: 2, kind: 'sale', title: 'البيع الثاني', date: '2026-07-05', kg: 2600, unit_price: 64, amount: 166400 },
  { id: 3, kind: 'expense', title: 'حصاد ونقل وتلج', date: '2026-07-02', amount: 9500 },
  { id: 4, kind: 'expense', title: 'عمالة يونيو', date: '2026-06-30', amount: 9000 },
  { id: 5, kind: 'sale', title: 'البيع الأول', date: '2026-06-28', kg: 3000, unit_price: 62, amount: 186000 },
  { id: 6, kind: 'feed', title: 'علف 500 كجم', date: '2026-06-28', kg: 500, unit_price: 28, amount: 14000 },
  { id: 7, kind: 'expense', title: 'سولار 200 لتر', date: '2026-06-20', kg: 200, unit_price: 20.5, amount: 4100 },
  { id: 8, kind: 'loss', title: 'سرقة سولار', date: '2026-06-12', kg: 60, unit_price: 20.5, amount: 1230 },
  { id: 9, kind: 'feed', title: 'علف طن ونص', date: '2026-06-01', kg: 1500, unit_price: 28, amount: 42000 },
]

export const machines = [
  { id: 1, name: 'موتور 12 حصان', pond: 'حوض ١', hours: 1240, liters: 2980, cost: 61100, service: '2026-11-20', next: '2027-02-20' },
  { id: 2, name: 'موتور 8 حصان', pond: 'حوض ٢', hours: 860, liters: 1640, cost: 33600, service: '2026-10-02', next: '2027-01-02' },
  { id: 3, name: 'مولد كهربا', pond: 'المزرعة', hours: 210, liters: 520, cost: 10660, service: '2026-09-15', next: '2026-12-15' },
]

export const incidents = [
  { id: 1, date: '2026-06-12', title: 'سرقة سولار', cause: 'سرقة', value: 1230, detail: '60 لتر من تنك الموتور' },
  { id: 2, date: '2026-05-24', title: 'نافق بعد موجة حر', cause: 'نفوق', value: 5250, detail: '22 سمكة وزن 380 جم' },
  { id: 3, date: '2026-04-02', title: 'نفوق بعد تعقيم', cause: 'نفوق', value: 9600, detail: '40 سمكة وزن 400 جم' },
]

export const receivables = [
  { id: 1, who: 'تاجر السوق — الحاج سيد', amount: 105600, due: '2026-12-20' },
  { id: 2, who: 'مطعم البحيرة', amount: 18400, due: '2026-12-28' },
]

export const payables = [
  { id: 1, who: 'مورد العلف — الأمل', amount: 42000, due: '2026-12-18' },
  { id: 2, who: 'ورشة الموتور', amount: 6500, due: '2026-12-30' },
]

export const breakEven = {
  costPerKg: 57.14, price: 63.61, kgSold: 7200, cost: 411380,
  breakEvenKg: 6467, marginPerKg: 6.47, fixed: 137500, variable: 273880,
  scenarios: [
    { price: 57, profit: -1000 },
    { price: 60, profit: 20560 },
    { price: 65, profit: 56560 },
  ],
  forTarget: { target: 20000, price: 59.9 },
}

export const partner = {
  name: 'الحاج محمود', share: 50, profit: 46620, his: 23310, mine: 23310, advances: 15000, settle: 8310,
}

// The same demo farm in the shape the PHP API returns, so the screens that read
// cycles (pond detail, closing a cycle) run on demo data too.
export const cycles = [
  {
    cycle: { id: 1, pond_id: 1, name: 'دورة بلطي مارس', start_date: '2026-03-08', end_date: '2026-07-12', status: 'closed', stocked_count: 15000, last_sample_weight_g: null },
    totals: { ...closedTotals, disasterCost: closedTotals.diedValue, kgFeed: 10800, profitPerKg: 6.47 },
    entries: [],
  },
  {
    cycle: { id: 2, pond_id: 2, name: 'دورة سبتمبر', start_date: '2026-09-12', end_date: null, status: 'running', stocked_count: 9000, last_sample_weight_g: 250 },
    totals: { cost: runningTotals.cost, revenue: 0, profit: 0, kgSold: 0, costPerKg: runningTotals.costPerKg, avgPrice: 0, fcr: 0, diedCount: 0, disasterCost: 0, inPondKg: runningTotals.inPondKg, owedToYou: 0, byCategory: [] },
    entries: [],
  },
]
