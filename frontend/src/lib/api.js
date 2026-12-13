// One data seam. Mock mode renders the design without a server; the deployed build talks to the PHP API.
import * as fx from './fixtures'
import { daysUntil, dueStatus, assertDues, today } from './format'

const MOCK = import.meta.env.VITE_MOCK === '1'

function withDues(list) {
  return (list || []).map((r) => {
    const days = r.due ? daysUntil(r.due) : null
    return { ...r, days, status: dueStatus(days) }
  })
}


// ---- adapt the PHP payload to the shapes the screens read ---------------------
const COLORS = ['var(--color-green)', 'var(--color-ink-3)', 'var(--color-gold)', 'var(--color-sky)', 'var(--color-deep)', 'var(--color-clay)', 'var(--color-line)', 'var(--color-line)', 'var(--color-line)']

function dayCount(from) {
  if (!from) return 0
  const a = new Date(`${from}T00:00:00`)
  const b = new Date(`${today()}T00:00:00`)
  return Math.max(0, Math.round((b - a) / 86400000))
}

// قوايم المزرعة الشغالة. الفورمات بتقرا منها، ومفيش قوايم ثابتة في الكود.
let LISTS = {}
export const listNames = (kind) => (LISTS[kind] || []).filter((r) => r.active).map((r) => r.name)
// القوايم اللي ليها كود محفوظ في الداتا (نوع الالتزام، طريقة الأجر، نوع العربية):
// الاسم اللي في الليستة بيتطابق بالكود المعروف، وأي بند جديد بياخد الكود الافتراضي
// عشان السيرفر ما يرفضهوش. الأسماء نفسها كلها جاية من القوايم.
export const listOptions = (kind, known, fallbackValue) => listNames(kind).map((name) => {
  const hit = known.find((k) => k.label === name)
  return { value: hit ? hit.value : fallbackValue, label: name }
})
// خانة اختيار من الليستة، ولو المزرعة مسحت كل بنودها تبقى خانة كتابة
// عشان الفورم ما يقفش على قايمة فاضية.
export const listField = (kind, name, label, extra = {}) => {
  const opts = listNames(kind)
  return opts.length
    ? { name, label, type: 'select', options: opts, defaultValue: opts[0], ...extra }
    : { name, label, type: 'text', ...extra }
}

function adapt(raw) {
  LISTS = raw.lists || {}
  const cycles = raw.cycles || []
  const closed = cycles.filter((c) => c.cycle.status === 'closed').pop() || null
  const running = cycles.filter((c) => c.cycle.status === 'running').pop() || null
  const ponds = raw.ponds || []
  const feddan = ponds.reduce((s, p) => s + (Number(p.feddan) || 0), 0)

  const closedTotals = closed ? {
    cost: closed.totals.cost,
    revenue: closed.totals.revenue,
    profit: closed.totals.profit,
    kgSold: closed.totals.kgSold,
    // اللي اتنقل لحوض تاني: خرج من الدورة دي ولسه عايش في حوض تاني
    transferredOutKg: closed.totals.transferredOutKg ?? 0,
    transferredInKg: closed.totals.transferredInKg ?? 0,
    transferCostOut: closed.totals.transferCostOut ?? 0,
    transferCostIn: closed.totals.transferCostIn ?? 0,
    costPerKg: closed.totals.costPerKg,
    costPerKgBasis: closed.totals.costPerKgBasis || null,
    costPerKgWhy: closed.totals.costPerKgWhy || null,
    avgPrice: closed.totals.avgPrice,
    fcr: closed.totals.fcr,
    fcrBasis: closed.totals.fcrBasis || null,
    gainKg: closed.totals.gainKg,
    stockedKg: closed.totals.stockedKg,
    diedCount: closed.totals.diedCount,
    diedValue: closed.totals.disasterCost,
    // قيمة النافق: null معناها مش معروفة (مفيش كيلو إنتاج يتقسم عليه)، مش صفر
    deathValue: closed.totals.deathValue ?? null,
    deathKg: closed.totals.deathKg ?? null,
    inPondKg: closed.totals.inPondKg,
    owedToYou: closed.totals.owedToYou,
    commissionSelf: closed.totals.commissionSelf || 0,
    commissionOther: closed.totals.commissionOther || 0,
    entryCount: (closed.entries || []).length,
    samples: closed.samples || [],
    extras: { feedKg: closed.totals.feedStoreKg || 0, feedCost: closed.totals.feedStoreCost || 0, diesel: closed.totals.dieselCost || 0, rent: closed.totals.rentCost || 0 },
    // اكتمال التكلفة على الدورة المقفولة: التقفيل والتقرير لازم يقولوا إنها ناقصة
    complete: closed.totals.complete !== false,
    missing: closed.totals.missing || [],
    fryCost: closed.totals.fryCost ?? null,
    feedCost: closed.totals.feedCost ?? null,
    otherCost: closed.totals.otherCost ?? null,
  } : null

  const runningTotals = running ? {
    cost: running.totals.cost,
    inPondKg: running.totals.inPondKg,
    samples: running.samples || [],
    lastSample: (running.samples || []).slice(-1)[0] || null,
    costPerKg: running.totals.costPerKg,
    costPerKgBasis: running.totals.costPerKgBasis || null,
    costPerKgWhy: running.totals.costPerKgWhy || null,
    costPerKgPond: running.totals.costPerKgPond ?? null,
    costPerKgPondWhy: running.totals.costPerKgPondWhy || null,
    commissionSelf: running.totals.commissionSelf || 0,
    commissionOther: running.totals.commissionOther || 0,
    avgWeightG: Number(running.cycle.last_sample_weight_g) || 0,
    day: dayCount(running.cycle.start_date),
    extras: { feedKg: running.totals.feedStoreKg || 0, feedCost: running.totals.feedStoreCost || 0, diesel: running.totals.dieselCost || 0, rent: running.totals.rentCost || 0 },
  } : null

  const pondOf = (cy) => (cy ? ponds.find((p) => Number(p.id) === Number(cy.cycle.pond_id)) || null : null)
  // اسم جسم المية اللي الدورة عليه: أحواض المجموعة لو دورة مجموعة، ولا اسم الحوض
  const unitOf = (cy) => {
    if (!cy) return null
    const gk = cy.cycle.group_key
    if (gk === null || gk === undefined) return pondOf(cy)
    const g = (raw.groups || []).find((x) => Number(x.key) === Number(gk))
    return g ? { id: null, name: (g.names || []).join(' + '), feddan: null, species: '', isGroup: true } : { id: null, name: 'المجموعة', feddan: null, species: '', isGroup: true }
  }

  return {
    ...raw,
    farm: { id: raw.farm?.id, name: raw.farm?.name || '', place: raw.farm?.place || '', owner: raw.farm?.owner || '', phone: raw.farm?.phone || '', feddan, ponds: ponds.length, photo: raw.farm?.photo ? `/uploads/${raw.farm.photo}` : null,
      // هدف الربح اللي بيدخل في حساب سعر الكيلو المطلوب. فاضي معناه مفيش هدف
      profitTarget: (raw.farm?.profit_target === null || raw.farm?.profit_target === undefined || raw.farm?.profit_target === '') ? null : Number(raw.farm.profit_target),
      // طريقة حساب المزرعة: كل حوض لوحده، أو المزرعة كلها في بعضها
      accountingMode: raw.farm?.accounting_mode === 'pooled' ? 'pooled' : 'per_pond',
      // وضع الأحواض: مستقلة ولا مفتوحة على بعضها (السمك والفلوس على المزرعة)
      // وضع الأحواض بيتقرا من وصل الأحواض نفسه: كلها لوحدها، كلها مفتوحة، ولا مختلط
      pondMode: raw.farm?.pond_mode === 'open' ? 'open' : (raw.farm?.pond_mode === 'mixed' ? 'mixed' : 'separate') },
    farmPool: raw.farmPool || null,
    // كل مجموعة أحواض متوصلة مع بعض: جسم مية واحد
    groups: (raw.groups || []).map((g) => ({
      key: Number(g.key),
      ids: (g.ids || []).map(Number),
      names: g.names || [],
      size: Number(g.size) || 1,
      label: (g.names || []).join(' + '),
      runningCycleId: g.running_cycle_id ? Number(g.running_cycle_id) : null,
      runningCycleName: g.running_cycle_name || null,
    })),
    ponds: ponds.map((p) => {
      // جسم المية اللي الحوض بيتحاسب عليه: حوض لوحده، ولا مجموعة أحواض متوصلة مع بعض
      const groupKey = p.group_key === null || p.group_key === undefined ? Number(p.id) : Number(p.group_key)
      const groupSize = Number(p.group_size) || 1
      const groupNames = Array.isArray(p.group_names) && p.group_names.length ? p.group_names : [p.name]
      const mine = cycles.filter((c) => (groupSize > 1
        ? Number(c.cycle.group_key) === groupKey
        : Number(c.cycle.pond_id) === Number(p.id)))
      const cy = mine.filter((c) => c.cycle.status === 'running').pop()
        || mine.slice().sort((a, b) => String(a.cycle.start_date || '').localeCompare(String(b.cycle.start_date || ''))).pop()
        || null
      const isClosed = cy?.cycle.status === 'closed'
      return {
        id: p.id, name: p.name, feddan: Number(p.feddan) || 0, species: p.species || '',
        // الوصل بالحوض اللي بعده، والمجموعة اللي الحوض فيها
        openNext: Number(p.open_next) === 1,
        // النوع كقايمة، مش نص
        speciesList: Array.isArray(p.species_list) && p.species_list.length ? p.species_list : (p.species ? String(p.species).split('+').map((x) => x.trim()).filter(Boolean) : []),
        groupKey, groupSize, groupNames,
        unitLabel: groupNames.join(' + '),
        // حوض من غير دورة مش «شغالة»: مالوش حالة دورة أصلاً
        status: cy ? (isClosed ? 'closed' : 'running') : 'none',
        cycle: cy?.cycle.name || 'مفيش دورة',
        // أرقام الحوض نفسه: كل كارت بياخد دورته هو، مش دورة حوض تاني
        closed: isClosed ? {
          profit: cy.totals.profit,
          costPerKg: cy.totals.costPerKg,
          costPerKgWhy: cy.totals.costPerKgWhy || null,
          costPerKgPond: cy.totals.costPerKgPond ?? null,
          costPerKgPondWhy: cy.totals.costPerKgPondWhy || null,
          kgSold: cy.totals.kgSold,
        } : null,
        running: !isClosed && cy ? {
          cost: cy.totals.cost,
          inPondKg: cy.totals.inPondKg,
          day: dayCount(cy.cycle.start_date),
        } : null,
      }
    }),
    closed: closedTotals ? { ...closedTotals, pond: pondOf(closed), cycle: closed.cycle } : null,
    running: runningTotals ? { ...runningTotals, pond: pondOf(running), cycle: running.cycle } : null,
    lists: raw.lists || {},
    costBreakdown: closed ? closed.totals.byCategory.map((c, i) => ({ key: c.category, label: c.category, amount: c.amount, note: c.note || '', color: COLORS[i] || 'var(--color-line)' })) : [],
    // كل حركة في كل دورة، مش الدورة المقفولة بس: اللي بيسجّله النهاردة لازم يلاقيه في السجل
    entries: cycles.flatMap((c) => (c.entries || []).map((e) => ({
      id: e.id, kind: e.kind, category: e.category, title: e.title,
      // نوع العلف في الحركة اليومية (علف مصنّع / سبلة) — من غيره الملخص مش بيعرف يفصل السحبات
      feedKind: e.feed_kind || 'feed',
      fasting: Number(e.fasting) === 1,
      amount: Number(e.amount) || 0, feedCost: e.feedCost === undefined || e.feedCost === null ? null : Number(e.feedCost), kg: e.kg === null ? null : Number(e.kg),
      unit_price: e.unit_price === null ? null : Number(e.unit_price),
      fish_count: e.fish_count === null ? null : Number(e.fish_count),
      credit: Number(e.credit) === 1, note: e.note, date: e.entry_date,
      debtKind: e.debtKind || null,
      debtTotal: e.debtTotal === undefined || e.debtTotal === null ? null : Number(e.debtTotal),
      debtLeft: e.debtLeft === undefined || e.debtLeft === null ? null : Number(e.debtLeft),
      unit: e.unit || null, qty: e.qty === null || e.qty === undefined ? null : Number(e.qty),
      species: e.species || null, author: e.author || null, party: e.party || null,
      photos: (e.photos || []).map((p) => ({ id: p.id, url: p.url, thumb: p.thumb || null, bytes: Number(p.bytes) || 0 })),
      boxes: (e.boxes || []).map((b) => ({ id: b.id, seq: Number(b.seq) || 0, gross: Number(b.gross) || 0, tare: Number(b.tare) || 0, net: Number(b.net) || 0 })),
      sackKg: e.sack_kg === null || e.sack_kg === undefined ? null : Number(e.sack_kg),
      transport: e.transport === null || e.transport === undefined ? 0 : Number(e.transport),
      workerId: e.worker_id ? Number(e.worker_id) : null,
      workerPct: e.worker_pct ? Number(e.worker_pct) : null,
      commission: e.commission === null || e.commission === undefined ? null : Number(e.commission),
      commissionTo: e.commission_to || null,
      workerShare: e.workerShare === undefined ? null : Number(e.workerShare),
      ownerNet: e.ownerNet === undefined ? null : Number(e.ownerNet),
      cycleId: c.cycle.id, cycleName: c.cycle.name, cycleClosed: c.cycle.status === 'closed',
      pondName: (pondOf(c) || {}).name || '',
    }))).sort((a, b) => (a.date === b.date ? b.id - a.id : (a.date < b.date ? 1 : -1))),
    obligations: (raw.obligations || []).map((o) => ({ id: o.id, title: o.title, amount: Number(o.amount) || 0, due: o.due_date, warn: Number(o.lead_days) || 60, kind: o.kind || 'other', paid: Number(o.paid) === 1, note: o.note || '', paidAmount: Number(o.paid_amount) || 0, leftAmount: Number(o.left_amount === undefined ? o.amount : o.left_amount) || 0 })),
    machines: (raw.machines || []).map((m) => ({
      id: m.id, name: m.name, pondId: m.pond_id ? Number(m.pond_id) : null, pond: m.pond_id ? `حوض ${m.pond_id}` : 'المزرعة',
      hours: m.hours, baseHours: Number(m.baseHours) || 0, liters: m.liters, cost: m.cost, perHour: m.perHour,
      hp: Number(m.hp) || 0, kind: m.kind || 'motor', note: m.note || '',
      lastService: m.lastService, nextService: m.nextService, daysLeft: m.daysLeft, status: m.status,
    })),
    incidents: raw.incidents || [],
    receivables: raw.receivables || [],
    payables: raw.payables || [],
    breakEven: raw.breakEven,
    breakEvenRunning: raw.breakEvenRunning || null,
    partner: raw.partner,
    partnerSetting: raw.partnerSetting || { hasPartner: true, share: 50, name: null },
    workers: (raw.workers || []).map((w) => ({ ...w, payments: w.payments || [] })),
    fishTypes: raw.fishTypes || raw.species || [],
    water: raw.water || [],
    // نقل السمك بين الأحواض: حركة على الحوضين، مش بيعة ولا نافق
    transfers: (raw.transfers || []).map((t) => ({
      id: Number(t.id), fromPondId: Number(t.from_pond_id), toPondId: Number(t.to_pond_id),
      species: t.species || '', count: Number(t.fish_count) || 0,
      avgG: t.avg_g === null || t.avg_g === undefined ? null : Number(t.avg_g),
      kg: t.kg === null || t.kg === undefined ? null : Number(t.kg),
      // الفلوس اللي جت مع السمك من الحوض التاني
      cost: t.cost === null || t.cost === undefined ? 0 : Number(t.cost),
      date: t.transfer_date, note: t.note || '',
    })),
    waterTurns: raw.waterTurns || [],
    dryings: raw.dryings || [],
    emptyPonds: raw.emptyPonds || [],
    gradePrices: raw.gradePrices || [],
    brokers: raw.brokers || [],
    buyers: raw.buyers || [],
    stockingLots: raw.stockingLots || [],
    fills: raw.fills || [],
    waterRanges: raw.waterRanges || {},
    // كل الدورات سطر واحد لكل واحدة، عشان تتقارن تكلفة الكيلو جنب بعضها
    cycles: (raw.cycles || []).map((c) => ({
      id: c.cycle.id,
      name: c.cycle.name,
      status: c.cycle.status,
      groupKey: c.cycle.group_key === null || c.cycle.group_key === undefined ? null : Number(c.cycle.group_key),
      unitLabel: (unitOf(c) || {}).name || '',
      // الحقول دي شاشة الحوض محتاجاها: الحوض والتواريخ والإجماليات
      pond_id: c.cycle.pond_id,
      start_date: c.cycle.start_date,
      end_date: c.cycle.end_date || null,
      totals: c.totals,
      pondName: (pondOf(c) || {}).name || '',
      // كارت الدورة في الرئيسية محتاج اليوم اللي فيه الدورة ومتوسط الوزن ونوع السمك
      day: dayCount(c.cycle.start_date),
      avgWeightG: Number(c.cycle.last_sample_weight_g) || 0,
      species: (pondOf(c) || {}).species || '',
      grade: c.cycle.grade || null,
      kgSold: c.totals.kgSold,
      cost: c.totals.cost,
      costPerKg: c.totals.costPerKg,
      costPerKgBasis: c.totals.costPerKgBasis || null,
      costPerKgWhy: c.totals.costPerKgWhy || null,
      costPerKgPond: c.totals.costPerKgPond ?? null,
      costPerKgPondWhy: c.totals.costPerKgPondWhy || null,
      avgPrice: c.totals.avgPrice,
      profitPerKg: (c.totals.avgPrice !== null && c.totals.avgPrice !== undefined && c.totals.costPerKg !== null && c.totals.costPerKg !== undefined)
        ? c.totals.avgPrice - c.totals.costPerKg : null,
      profit: c.totals.profit,
      revenue: c.totals.revenue,
      entryCount: (c.entries || []).length,
      // عينات الوزن: شاشة الحوض بتقراها من الدورة نفسها. من غير السطرين دول الشاشة
      // كانت بتقول «مفيش عينات لسه» ولو فيه عينة مسجلة، ومتوسط الوزن يبان محدّث
      samples: c.samples || [],
      lastSample: (c.samples || []).slice(-1)[0] || null,
      extras: { feedKg: c.totals.feedStoreKg || 0, feedCost: c.totals.feedStoreCost || 0, diesel: c.totals.dieselCost || 0, rent: c.totals.rentCost || 0 },
      // آخر بيعة على الدورة وهامش الأمان: السعر اللي باع بيه فعلاً ناقص التعادل
      lastSalePrice: c.totals.lastSalePrice ?? null,
      lastSaleDate: c.totals.lastSaleDate ?? null,
      lastSaleKg: c.totals.lastSaleKg ?? null,
      mortality: c.totals.mortality ?? null,
      stockedCount: c.totals.stockedCount || 0,
      breakEvenPerKg: c.totals.costPerKg ?? null,
      safetyPerKg: (c.totals.lastSalePrice !== null && c.totals.lastSalePrice !== undefined
        && c.totals.costPerKg !== null && c.totals.costPerKg !== undefined)
        ? Math.round((c.totals.lastSalePrice - c.totals.costPerKg) * 100) / 100 : null,
      // خريطة المخاطر جاية من السيرفر ومحسوبة على نفس أرقام الدورة
      riskMap: c.totals.riskMap || null,
      // اكتمال التكلفة: الزريعة والعلف والبيعة. الشاشات بتقفل الأرقام لو ناقصة
      complete: c.totals.complete !== false,
      missing: c.totals.missing || [],
      fryCost: c.totals.fryCost ?? null,
      // قيمة النافق: خسارة معروضة لوحدها، ومش محسوبة في التكلفة
      deathValue: c.totals.deathValue ?? null,
      // الحضانة خلصت امتى (الانتقال للعلف العادي)
      nurseryClosedOn: c.cycle.nursery_closed_on || null,
      deathKg: c.totals.deathKg ?? null,
      feedCost: c.totals.feedCost ?? null,
      otherCost: c.totals.otherCost ?? null,
      feedSharePct: c.totals.feedSharePct ?? null,
      saleCount: c.totals.saleCount ?? 0,
      feedPerTon: c.totals.feedPerTon ?? null,
      feedTotalKg: c.totals.feedTotalKg ?? null,
    })),
  }
}

function normalise(d) {
  const out = {
    ...d,
    receivables: withDues(d.receivables),
    payables: withDues(d.payables),
    obligations: withDues(d.obligations),
  }
  assertDues(out.receivables, 'receivables')
  assertDues(out.payables, 'payables')
  return out
}

let unauthorizedHandler = null
export function onUnauthorized(fn) { unauthorizedHandler = fn }
function sessionDead() {
  try { localStorage.removeItem('ff_token') } catch { /* ignore */ }
  if (unauthorizedHandler) unauthorizedHandler()
}

// الشبكة بتقطع في الحوش كتير. أي فشل شبكة لازم يوصل بالمصري، مش "Failed to fetch".
function netMsg(e) {
  const m = String((e && e.message) || '')
  if (/Failed to fetch|Load failed|NetworkError|ERR_NETWORK|network error/i.test(m)) return 'مفيش نت دلوقتي. اتأكد من الشبكة وجرّب تاني'
  if (/timeout|timed out|aborted/i.test(m)) return 'السيرفر اتأخر في الرد. جرّب تاني'
  return null
}
async function fetchSafe(url, opts) {
  try { return await fetch(url, opts) } catch (e) {
    const m = netMsg(e)
    if (m) throw new Error(m)
    throw e
  }
}

// بيانات المزرعة: طلب واحد مشترك. قبل كده كل شاشة كانت بتطلب bootstrap لوحدها،
// وأول تحميل كان بيبعت طلبين ورا بعض (السيرفر بيرد في ثانية ونص تقريبًا).
// دلوقتي: الطلبات اللي بتحصل في نفس اللحظة بتتقاسم طلب واحد، والنتيجة بتفضل صالحة ثانيتين
// عشان التنقّل بين الشاشات ما يعملش طلب جديد كل مرة. أي حفظ بيمسحها.
let bsRaw = null
let bsAt = 0
let bsPromise = null
export function clearBootstrapCache() { bsRaw = null; bsAt = 0; bsPromise = null }
const bsShape = (raw) => normalise(raw && raw.cycles ? adapt(raw) : raw)

export async function bootstrap({ force = false } = {}) {
  if (MOCK) return normalise({
    farm: fx.farm, ponds: fx.ponds, closed: fx.closedTotals, running: fx.runningTotals,
    costBreakdown: fx.costBreakdown, obligations: fx.obligations, entries: fx.entries,
    machines: fx.machines, incidents: fx.incidents, receivables: fx.receivables,
    payables: fx.payables, breakEven: fx.breakEven, partner: fx.partner, cycles: fx.cycles,
  })
  if (force) clearBootstrapCache()
  if (!force && bsRaw && Date.now() - bsAt < 2000) return bsShape(bsRaw)
  if (!bsPromise) {
    const token = localStorage.getItem('ff_token') || ''
    // بعد أي حفظ بنقرا من الشبكة نفسها: كاش المتصفح بيدي نسخة قديمة فيبان الحفظ كأنه ماحصلش
    const url = force ? `${BASE}/bootstrap?_=${Date.now()}` : `${BASE}/bootstrap`
    bsPromise = fetchSafe(url, { credentials: 'include', cache: force ? 'no-store' : 'default', headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (r.status === 401) { sessionDead(); throw new Error('الجلسة انتهت، ادخل تاني') }
        if (!r.ok) throw new Error('الخدمة مش راجعة دلوقتي، جرّب تاني')
        return readJson(r)
      })
      .finally(() => { bsPromise = null })
  }
  const raw = await bsPromise
  bsRaw = raw
  bsAt = Date.now()
  return bsShape(raw)
}

export { MOCK }

// ---- write side: one place the app talks to the PHP API ------------------------
const BASE = (import.meta.env.VITE_API_BASE || 'api').replace(/\/$/, '')
const wait = (ms = 220) => new Promise((r) => setTimeout(r, ms))

// الاستضافة بتحط صفحة تحقق (aes.js) مكان الـ JSON لما تحس إن فيه طلبات كتير،
// أو لما الكوكي بتاعها ينتهي في نص الشغل. أي رد مش JSON بنعتبره تحقق:
// - نحاول تحميل كامل مرة واحدة عشان المتصفح يشغّل السكربت وياخد الكوكي.
// - لو التحميل التلقائي اتعمل قريب ومازال بيفشل، بنطلع رسالة واضحة بزر تحديث،
//   مش رسالة شبكة عامة، وما بنعملش reload في حلقة.
// المسودات في الشيت محفوظة في sessionStorage، فالتحديث ما بيضيعش اللي المستخدم كتبه.
let challengeHandler = null
export function onChallenge(fn) { challengeHandler = fn }
const CHALLENGE_RELOAD_KEY = 'ff_challenge_reload'
const CHALLENGE_WINDOW = 90000
function challengeReload() {
  try {
    const last = Number(sessionStorage.getItem(CHALLENGE_RELOAD_KEY) || 0)
    if (Date.now() - last > CHALLENGE_WINDOW) {
      sessionStorage.setItem(CHALLENGE_RELOAD_KEY, String(Date.now()))
      setTimeout(() => location.reload(), 80)
      return true
    }
  } catch { /* ignore */ }
  return false
}
// الرد اللي مش JSON: صفحة HTML (تحقق الهوست) أو أي حاجة مش JSON خالص
function looksHtml(text, contentType) {
  const head = String(text || '').trimStart().slice(0, 600).toLowerCase()
  const type = String(contentType || '').toLowerCase()
  return head.startsWith('<') || head.includes('aes.js') || type.includes('text/html')
}
async function readJson(res) {
  const text = await res.text()
  try { return JSON.parse(text) } catch {
    if (typeof console !== 'undefined') console.error('api returned non-JSON', res.status, text.slice(0, 200))
    if (looksHtml(text, res.headers.get('content-type'))) {
      if (challengeReload()) throw new Error('بنجهّز الصفحة، استنى لحظة…')
      const e = new Error('الموقع طلب تحقق، اضغط لتحديث الصفحة')
      e.challenge = true
      if (challengeHandler) challengeHandler()
      throw e
    }
    throw new Error('السيرفر مش راجع دلوقتي. جرّب تاني بعد شوية')
  }
}

// الرد الضايع بعد الحفظ: الحركة ممكن تكون وصلت واتسجلت، والرد هو اللي ما وصلش.
// لو قلنا للمستخدم "فشل" هيدوس تاني ويتعمل سطر مكرر — فبنقول الحقيقة.
function maybeSavedError() {
  clearBootstrapCache()
  const e = new Error('ممكن تكون اتسجلت — بص في السجل قبل ما تحاول تاني')
  e.maybeSaved = true
  return e
}
async function call(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem('ff_token') || ''
  let res
  try {
    res = await fetchSafe(`${BASE}/${path}`, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    if (method !== 'GET' && !e?.challenge && !e?.sessionDead) throw maybeSavedError()
    throw e
  }
  let data
  try {
    data = res.status === 204 ? {} : await readJson(res)
  } catch (e) {
    if (method !== 'GET' && res.ok) throw maybeSavedError()
    throw e
  }
  if (res.status === 401) {
    // 401 من الدخول معناها كلمة سر غلط، مش جلسة انتهت
    if (path === 'login') throw new Error(data.error || 'اسم المستخدم أو كلمة السر غلط')
    sessionDead()
    throw new Error('الجلسة انتهت، ادخل تاني')
  }
  if (!res.ok) throw new Error(data.error || 'حصلت مشكلة في الحفظ، جرّب تاني')
  if (method !== 'GET') clearBootstrapCache()
  return data
}

// الخروج لازم يقتل الجلسة على السيرفر كمان، مش بس يمسح التوكن من الجهاز.
// من غير كده الكوكي بتفضل شغالة والبيانات تفضل مفتوحة لحد ما الجلسة تنتهي لوحدها.
export async function logout() {
  try { await call('logout', { method: 'POST' }) } catch { /* الجلسة ميتة أصلاً */ }
  try { localStorage.removeItem('ff_token') } catch { /* ignore */ }
}

export async function login(username, password) {
  const d = await call('login', { method: 'POST', body: { username, password } })
  if (d.token) localStorage.setItem('ff_token', d.token)
  return d
}

export async function addEntry(payload) {
  if (MOCK) { await wait(); return null }
  return call('entries', { method: 'POST', body: payload })
}

export async function updateEntry(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`entries/${id}`, { method: 'PUT', body: payload })
}

// قفل الطلعة: بيكتب بيعة لكل عربية محمّلة على اسم مشتريها في دورة الحوض
// بداية مزرعة: المزرعة وأحواضها في حفظة واحدة
export const startFarm = (payload) => call('farms', { method: 'POST', body: payload })

export const closeHarvest = (id, body) => call(`harvests/${id}`, { method: 'POST', body: body || {} })
export async function deleteEntry(id) {
  if (MOCK) { await wait(); return null }
  return call(`entries/${id}`, { method: 'DELETE' })
}

// تقرير تقفيل أي دورة مقفولة، مش آخر واحدة بس: بيجيب الدورة من السيرفر
// ويرجّع نفس شكل الأرقام اللي شاشة التقفيل بتقراه.
export async function addTransfer(payload) {
  if (MOCK) { await wait(); return null }
  return call('transfers', { method: 'POST', body: payload })
}

export async function deleteTransfer(id) {
  if (MOCK) { await wait(); return null }
  return call(`transfers/${id}`, { method: 'DELETE' })
}

export async function fetchClosedCycle(cycleId) {
  if (MOCK) { await wait(); return null }
  const payload = await call(`cycles/${cycleId}`)
  const cy = payload.cycle || {}
  const t = payload.totals || {}
  const pondId = cy.pond_id === null || cy.pond_id === undefined ? null : Number(cy.pond_id)
  return {
    cost: t.cost, revenue: t.revenue, profit: t.profit, kgSold: t.kgSold,
    transferredOutKg: t.transferredOutKg ?? 0, transferredInKg: t.transferredInKg ?? 0,
    transferCostOut: t.transferCostOut ?? 0, transferCostIn: t.transferCostIn ?? 0,
    costPerKg: t.costPerKg ?? null,
    costPerKgBasis: t.costPerKgBasis || null,
    costPerKgWhy: t.costPerKgWhy || null,
    avgPrice: t.avgPrice, fcr: t.fcr, fcrBasis: t.fcrBasis || null,
    gainKg: t.gainKg, stockedKg: t.stockedKg, diedCount: t.diedCount, diedValue: t.disasterCost,
    deathValue: t.deathValue ?? null, deathKg: t.deathKg ?? null, inPondKg: t.inPondKg,
    owedToYou: t.owedToYou,
    commissionSelf: t.commissionSelf || 0, commissionOther: t.commissionOther || 0,
    entryCount: (payload.entries || []).length,
    samples: payload.samples || [],
    extras: { feedKg: t.feedStoreKg || 0, feedCost: t.feedStoreCost || 0, diesel: t.dieselCost || 0, rent: t.rentCost || 0 },
    complete: t.complete !== false,
    missing: t.missing || [],
    fryCost: t.fryCost ?? null, feedCost: t.feedCost ?? null, otherCost: t.otherCost ?? null,
    cycle: cy,
    pond: pondId ? { id: pondId, name: '' } : null,
  }
}

export async function startCycle(payload) {
  if (MOCK) { await wait(); return null }
  return call('cycles', { method: 'POST', body: payload })
}

export async function closeCycle(cycleId, extra = {}) {
  if (MOCK) { await wait(); return null }
  return call(`cycles/${cycleId}`, { method: 'PUT', body: { status: 'closed', ...extra } })
}

export async function addMachine(payload) {
  if (MOCK) { await wait(); return null }
  return call('machines', { method: 'POST', body: payload })
}

export async function updateMachine(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`machines/${id}`, { method: 'PUT', body: payload })
}

export async function deleteMachine(id) {
  if (MOCK) { await wait(); return null }
  return call(`machines/${id}`, { method: 'DELETE' })
}

export async function addFuel(payload) {
  if (MOCK) { await wait(); return null }
  return call('fuel', { method: 'POST', body: payload })
}

export async function deleteFuel(id) {
  if (MOCK) { await wait(); return null }
  return call(`fuel/${id}`, { method: 'DELETE' })
}

export async function addService(payload) {
  if (MOCK) { await wait(); return null }
  return call('services', { method: 'POST', body: payload })
}

export async function setIncidentWorker(id, workerId) { return call(`incidents/${id}`, { method: 'POST', body: { worker_id: workerId } }) }
export async function addIncident(payload) {
  if (MOCK) { await wait(); return null }
  return call('incidents', { method: 'POST', body: payload })
}

export async function addDue(side, payload) {
  if (MOCK) { await wait(); return null }
  return call(side, { method: 'POST', body: payload })
}

export async function deleteDue(side, id) {
  if (MOCK) { await wait(); return null }
  return call(`${side}/${id}`, { method: 'DELETE' })
}

export async function settleDue(side, id, paid) {
  if (MOCK) { await wait(); return null }
  return call(`${side}/${id}`, { method: 'POST', body: { paid_amount: paid } })
}

// الاستحقاق بيتقفل لما يتدفع، وبيتعدّل وبيتشال: اللي فات ما يفضلش في قايمة اللي عليه
export async function settleObligation(id, paid) {
  if (MOCK) { await wait(); return null }
  return call(`obligations/${id}`, { method: 'POST', body: { paid: !!paid } })
}

// سداد مستحق: دفعة خارجة من إيد اللي دفع، مربوطة بالمستحق، والسيرفر بيرفض أكبر من الباقي
export async function payObligation({ id, amount, on, hand, title, note }) {
  return call('payments', { method: 'POST', body: { obligation_id: id, amount, paid_on: on, payer: hand, received_by: title, note: note || null } })
}

// تراجع: الدفعات المربوطة بالمستحق بتتشال، ويرجع غير مدفوع
export async function undoObligationPay(id) { return call(`obligations/${id}/unpay`, { method: 'POST', body: {} }) }

// مصروفات المزرعة: المستحقات المدفوعة + كل الفلوس اللي خرجت
export async function getFarmExpenses() { return call('farm-expenses') }

export async function saveObligation(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`obligations/${id}`, { method: 'PUT', body: payload })
}

export async function deleteObligation(id) {
  if (MOCK) { await wait(); return null }
  return call(`obligations/${id}`, { method: 'DELETE' })
}

// القبض والدفع بقوا دفعات حقيقية: كل واحدة على إيد واحد، فبتظهر في الفلوس في الإيد
export async function recordCollection({ receivable_id, payer, amount, hand, on, note }) {
  if (MOCK) { await wait(); return null }
  return call('payments', { method: 'POST', body: { receivable_id, payer, amount, received_by: hand, paid_on: on, note } })
}

export async function recordSupplierPayment({ payable_id, payer, amount, hand, on, note }) {
  if (MOCK) { await wait(); return null }
  return call('payments', { method: 'POST', body: { payable_id, payer, amount, received_by: hand, paid_on: on, note } })
}

export async function addPartnerMove(payload) {
  if (MOCK) { await wait(); return null }
  return call('partner-ledger', { method: 'POST', body: payload })
}

export async function deletePartnerMove(id) {
  if (MOCK) { await wait(); return null }
  return call(`partner-ledger/${id}`, { method: 'DELETE' })
}

export async function closePartnerPeriod(payload) {
  if (MOCK) { await wait(); return null }
  return call('partner-periods', { method: 'POST', body: payload })
}

export async function addSettlement(advances, note) {
  if (MOCK) { await wait(); return null }
  return call('partner', { method: 'POST', body: { advances, note } })
}

// نفس أرقام التقرير من السيرفر بشكل منظم، عشان الـPDF يتطبع منها بالحرف
export async function getReportDoc(key, cycleId = null) {
  if (MOCK) { await wait(); return null }
  const q = new URLSearchParams({ format: 'json' })
  if (cycleId) q.set('cycle_id', String(cycleId))
  return call(`reports/${key}?${q.toString()}`)
}

export function reportUrl(key, format = 'csv', cycleId = null) {
  const q = new URLSearchParams({ format })
  if (cycleId) q.set('cycle_id', String(cycleId))
  return `${BASE}/reports/${key}?${q.toString()}`
}

// ينزّل التقرير فعليًا: الطلب بيروح بالتوكن، والملف بيرجع من السيرفر باسمه.
export async function downloadReport(key, format = 'csv', cycleId = null) {
  const token = localStorage.getItem('ff_token') || ''
  const res = await fetch(reportUrl(key, format, cycleId), {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error('مش قادر أجيب التقرير')
  const cd = res.headers.get('Content-Disposition') || ''
  const name = /filename="?([^";]+)"?/.exec(cd)?.[1] || `${key}.${format}`
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  return name
}

// المزارع: تبديل المزرعة الشغالة على الجلسة، وإضافة مزرعة جديدة
export async function switchFarm(id) {
  return call('farm', { method: 'POST', body: { id } })
}

export async function updateFarm(id, payload) {
  return call(`farms/${id}`, { method: 'PUT', body: payload })
}

// وصل كل الأحواض أو فصلها مرة واحدة: طلب صريح لوضعه، ومزرعته هو بس
export async function setFarmChain(id, mode) {
  return call(`farms/${id}/chain`, { method: 'POST', body: { mode } })
}

export async function createFarm(payload) {
  return call('farms', { method: 'POST', body: payload })
}

// اللي هيتمسح مع المزرعة بالأرقام، قبل ما يتأكد
export async function farmPurgePreview(id) {
  return call(`farms/${id}/purge`)
}

// المسح نفسه: الاسم لازم يتبعت زي ما هو، والسيرفر بيراجعه تاني
export async function deleteFarm(id, name) {
  return call(`farms/${id}`, { method: 'DELETE', body: { name } })
}

// رجوع عن فترة شريك موقّعة: بسبب مكتوب، والفترة تفضل في التاريخ
export async function reversePartnerPeriod(id, reason) {
  return call(`partner-periods/${id}/reverse`, { method: 'POST', body: { reason } })
}

export async function addPond(payload) {
  if (MOCK) { await wait(); return null }
  return call('ponds', { method: 'POST', body: payload })
}

export async function updatePond(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`ponds/${id}`, { method: 'PUT', body: payload })
}

export async function deletePond(id) {
  if (MOCK) { await wait(); return null }
  return call(`ponds/${id}`, { method: 'DELETE' })
}

// ---- workers: a name, a monthly salary, and what he was paid ------------------
export async function addWorker(payload) {
  if (MOCK) { await wait(); return null }
  return call('workers', { method: 'POST', body: payload })
}

export async function updateWorker(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`workers/${id}`, { method: 'PUT', body: payload })
}

export async function deleteWorker(id) {
  if (MOCK) { await wait(); return null }
  return call(`workers/${id}`, { method: 'DELETE' })
}

// دفعة مرتب بتتسجل حركة مصروف على الدورة، فبتدخل في حساب التكلفة زي أي مصروف
export async function payWorker(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`workers/${id}/pay`, { method: 'POST', body: payload })
}

export async function addWater(payload) {
  if (MOCK) { await wait(); return null }
  return call('water', { method: 'POST', body: payload })
}

export async function addWaterTurn(payload) { return call('water-turns', { method: 'POST', body: payload }) }
export async function answerWaterTurn(id, answer) { return call(`water-turns/${id}`, { method: 'POST', body: { answer } }) }
export async function deleteWaterTurn(id) { return call(`water-turns/${id}`, { method: 'DELETE' }) }
export async function deleteWater(id) {
  if (MOCK) { await wait(); return null }
  return call(`water/${id}`, { method: 'DELETE' })
}

export async function addTreatment(payload) {
  if (MOCK) { await wait(); return null }
  return call('treatments', { method: 'POST', body: payload })
}

export async function deleteTreatment(id) {
  if (MOCK) { await wait(); return null }
  return call(`treatments/${id}`, { method: 'DELETE' })
}

export async function getUsers() {
  if (MOCK) { await wait(); return { users: [{ id: 1, username: 'admin', name: 'أسامة', role: 'owner' }], me: { id: 1, role: 'owner' } } }
  return call('users')
}

export async function addUser(payload) {
  if (MOCK) { await wait(); return null }
  return call('users', { method: 'POST', body: payload })
}

export async function deleteUser(id) {
  if (MOCK) { await wait(); return null }
  return call(`users/${id}`, { method: 'DELETE' })
}

export async function addLot(payload) {
  if (MOCK) { await wait(); return null }
  return call('lots', { method: 'POST', body: payload })
}

export async function deleteLot(id) {
  if (MOCK) { await wait(); return null }
  return call(`lots/${id}`, { method: 'DELETE' })
}

export async function updateLot(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`lots/${id}`, { method: 'PUT', body: payload })
}

export async function addFill(payload) {
  if (MOCK) { await wait(); return null }
  return call('fills', { method: 'POST', body: payload })
}

export async function deleteFill(id) {
  if (MOCK) { await wait(); return null }
  return call(`fills/${id}`, { method: 'DELETE' })
}

export async function addDrying(payload) {
  if (MOCK) { await wait(); return null }
  return call('dryings', { method: 'POST', body: payload })
}

export async function updateDrying(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`dryings/${id}`, { method: 'POST', body: payload })
}

export async function deleteDrying(id) {
  if (MOCK) { await wait(); return null }
  return call(`dryings/${id}`, { method: 'DELETE' })
}

export async function addSample(payload) {
  if (MOCK) { await wait(); return null }
  return call('samples', { method: 'POST', body: payload })
}

export async function deleteSample(id) {
  if (MOCK) { await wait(); return null }
  return call(`samples/${id}`, { method: 'DELETE' })
}

export async function addPower(payload) {
  if (MOCK) { await wait(); return null }
  return call('power', { method: 'POST', body: payload })
}

export async function deletePower(id) {
  if (MOCK) { await wait(); return null }
  return call(`power/${id}`, { method: 'DELETE' })
}

export async function setPartnerSetting(payload) {
  if (MOCK) { await wait(); return null }
  return call('partner-setting', { method: 'POST', body: payload })
}

export async function addFishType(name) {
  if (MOCK) { await wait(); return null }
  return call('fish-types', { method: 'POST', body: { name } })
}

// عينة الوزن بتحفظ على الدورة نفسها: متوسط الوزن بيحرك كيلو الحوض وتكلفة الكيلو
export async function updateCycle(cycleId, payload) {
  if (MOCK) { await wait(); return null }
  return call(`cycles/${cycleId}`, { method: 'PUT', body: payload })
}

// The cycle a new movement belongs to: the running one, else the closed one.
export function activeCycleId(d) {
  const running = (d?.cycles || []).find((c) => c?.status === 'running')
  if (running) return running.id
  if (d?.closedCycleId) return d.closedCycleId
  const any = (d?.cycles || [])[0]
  return any?.id ?? 1
}

// مخزن العلف: الشوالات اللي جاية، واللي الأحواض أكلته، والفاضل
export async function getFeed() {
  if (MOCK) { await wait(); return { moves: [], types: [], totals: { kgIn: 0, kgOut: 0, eatenKg: 0, leftKg: 0, sacksIn: 0, sackKgRef: 25, leftSacks: 0, cost: 0, avgSackPrice: null } } }
  return call('feed')
}

export async function addFeedMove(payload) {
  if (MOCK) { await wait(); return null }
  return call('feed', { method: 'POST', body: payload })
}

export async function updateFeedMove(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`feed/${id}`, { method: 'PUT', body: payload })
}
export async function deleteFeedMove(id) {
  if (MOCK) { await wait(); return null }
  return call(`feed/${id}`, { method: 'DELETE' })
}

// صور الحركات: الصورة بتترفع لوحدها بعد ما الحركة تتسجل، عشان الحركة ما تضيعش لو الصورة فشلت
export async function uploadPhoto(entryId, blob, thumb = null) {
  if (MOCK) { await wait(); return null }
  const token = localStorage.getItem('ff_token')
  const body = new FormData()
  body.append('entry_id', String(entryId))
  body.append('file', blob, 'photo')
  if (thumb) body.append('thumb', thumb, 'thumb')
  const res = await fetchSafe(`${BASE}/photos`, { method: 'POST', credentials: 'include', headers: token ? { Authorization: `Bearer ${token}` } : {}, body })
  if (!res.ok) {
    let msg = 'الصورة ما اترفعتش'
    try { const j = await res.json(); if (j?.error) msg = j.error } catch { /* رسالة عامة */ }
    throw new Error(msg)
  }
  clearBootstrapCache()
  return res.json()
}

// كشف حساب طرف واحد: كل اللي بينه وبين المزرعة من أول يوم
export async function getStatement(who) {
  if (MOCK) { await wait(); return null }
  return call(`statement?who=${encodeURIComponent(who)}`)
}

// صورة المزرعة: صورة واحدة للهيدر، بتترفع مضغوطة من الموبايل
export async function uploadFarmPhoto(blob) {
  if (MOCK) { await wait(); return null }
  const token = localStorage.getItem('ff_token')
  const body = new FormData()
  body.append('file', blob, 'farm')
  const res = await fetchSafe(`${BASE}/farm-photo`, { method: 'POST', credentials: 'include', headers: token ? { Authorization: `Bearer ${token}` } : {}, body })
  if (!res.ok) {
    let msg = 'الصورة ما اترفعتش'
    try { const j = await res.json(); if (j?.error) msg = j.error } catch { /* رسالة عامة */ }
    throw new Error(msg)
  }
  clearBootstrapCache()
  return res.json()
}

export async function deletePhoto(id) {
  if (MOCK) { await wait(); return null }
  return call(`photos/${id}`, { method: 'DELETE' })
}

// ---- الطلعة: الدرجات اللي بيكتبها هو، واليوم، والعربيات، والسطور ------------------
export async function addGrade(payload) { return call('grades', { method: 'POST', body: payload }) }
export async function updateGrade(id, payload) { return call(`grades/${id}`, { method: 'PUT', body: payload }) }
export async function deleteGrade(id) { return call(`grades/${id}`, { method: 'DELETE' }) }
export async function addHarvest(payload) { return call('harvests', { method: 'POST', body: payload }) }
export async function deleteHarvest(id) { return call(`harvests/${id}`, { method: 'DELETE' }) }
export async function addTruck(payload) { return call('harvest-trucks', { method: 'POST', body: payload }) }
export async function deleteTruck(id) { return call(`harvest-trucks/${id}`, { method: 'DELETE' }) }
export async function addHarvestLine(payload) { return call('harvest-lines', { method: 'POST', body: payload }) }
export async function updateHarvestLine(id, payload) {
  if (MOCK) { await wait(); return null }
  return call(`harvest-lines/${id}`, { method: 'PUT', body: payload })
}
export async function deleteHarvestLine(id) { return call(`harvest-lines/${id}`, { method: 'DELETE' }) }
export async function setTruckPaid(id, paid) { return call(`harvest-trucks/${id}`, { method: 'POST', body: { paid } }) }
export async function setTruckBroker(id, payload) { return call(`harvest-trucks/${id}`, { method: 'POST', body: payload }) }
// عربية جت وما حملتش: بتفضل في السجل وتخرج من الحسابات
export async function setTruckEmpty(id, empty) { return call(`harvest-trucks/${id}`, { method: 'POST', body: { empty } }) }
export async function payReceivable(id, amount) { return call(`receivables/${id}`, { method: 'POST', body: { paid_amount: amount } }) }

// ---- الفلوس في الإيد: دفعة بمستلم، وتسليم بين الأشخاص ---------------------------
export async function addPayment(payload) { return call('payments', { method: 'POST', body: payload }) }
export async function deletePayment(id) { return call(`payments/${id}`, { method: 'DELETE' }) }
export async function addSupplier(name) {
  if (MOCK) { await wait(); return null }
  return call('suppliers', { method: 'POST', body: { name } })
}
export async function updateSupplier(id, name) {
  if (MOCK) { await wait(); return null }
  return call(`suppliers/${id}`, { method: 'PUT', body: { name } })
}
export async function deleteSupplier(id) { return call(`suppliers/${id}`, { method: 'DELETE' }) }
// تصحيح اسم خزنة (دمج): preview بيرجّع كام حركة وكام جنيه قبل التنفيذ
export async function renameCashHand({ from, to, preview = false }) {
  if (MOCK) { await wait(); return preview ? { preview: { moves: 0, amount: 0 } } : null }
  return call('cash-hands', { method: 'POST', body: { from, to, preview } })
}

export async function addHandover(payload) { return call('handovers', { method: 'POST', body: payload }) }
export async function deleteHandover(id) { return call(`handovers/${id}`, { method: 'DELETE' }) }

// القوايم: كل مزرعة ليها بنودها
export async function addListItem(kind, name) { return call('lists', { method: 'POST', body: { kind, name } }) }
export async function updateListItem(id, payload) { return call(`lists/${id}`, { method: 'PUT', body: payload }) }
export async function deleteListItem(id) { return call(`lists/${id}`, { method: 'DELETE' }) }
