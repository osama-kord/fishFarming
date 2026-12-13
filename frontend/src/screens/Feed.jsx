import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm, usePaged, MoreButton } from '../components/ui'
import { Num, money, one, count, Counted, NOUN, countedText, arDate, DateText, today } from '../lib/format'
import { getFeed, addFeedMove, updateFeedMove, deleteFeedMove } from '../lib/api'
import AddButton from '../components/AddButton'

// إجمالي فلوس النقلة من أي طريقة كتب بيها السعر: للشوال أو للطن.
// الإجمالي هو اللي بيتحفظ، فالسعر يتحسب في مكان واحد بدل ما يتكرر في الحفظ والعرض.
function moveTotal(v, kgAll) {
  if (v.price_mode === 'ton') {
    const perTon = Number(v.price_ton) || 0
    return perTon > 0 && kgAll > 0 ? (perTon * kgAll) / 1000 : 0
  }
  return v.price ? Number(v.price) * Number(v.sacks) : 0
}

// مخزن العلف: علف مصنّع بالشوال، وسبلة بالعربية (نقلة). كل نوع ليه رصيده وسعره،
// لأن السبلة أرخص بكتير ومتوسط واحد للاتنين بيخلي الرصيد يكذب على المزارع.
export default function Feed() {
  const [state, setState] = useState({ loading: true, data: null, error: null })

  const load = async () => {
    try {
      const r = await getFeed()
      setState({ loading: false, data: r, error: null })
    } catch (e) {
      setState({ loading: false, data: null, error: e?.message || 'مش قادر أجيب المخزن' })
    }
  }
  useEffect(() => { load() }, [])

  const t = state.data?.totals || {}
  const moves = state.data?.moves || []
  const kinds = state.data?.kinds || []
  const kindOf = (k) => kinds.find((x) => x.kind === k) || null
  const pg = usePaged(moves.length, 30)
  const types = state.data?.types || []
  const hasIn = Number(t.kgIn || 0) > 0
  // الفاضل بيتقال بس لما في دخل متسجل يتقاس عليه. من غير دخل الرقم مش صفر ولا سالب، هو مش معروف.
  const leftKnown = t.leftKg !== null && t.leftKg !== undefined && t.known !== false
  const leftKg = leftKnown ? Number(t.leftKg) : 0

  // نقلة العلف: إضافة أو تعديل بنفس الشيت. التعديل بيمشي على الدين المربوط بالنقلة كمان،
  // والسيرفر بيرفض لو اتصرف من الدين حاجة والمبلغ الجديد أقل منها.
  const moveSheet = async (m = null) => {
    const perSack = m && m.price && m.sacks ? Math.round((Number(m.price) / Number(m.sacks)) * 100) / 100 : ''
    const knownSize = m && (Number(m.sackKg) === 25 || Number(m.sackKg) === 12.5)
    const r = await openSheet({
      title: m ? 'تعديل شوالات العلف' : 'شوالات العلف',
      description: m
        ? 'غيّر اللي اتكتب غلط. الرصيد والدين بيتظبطوا لوحدهم.'
        : 'الشوال اللي جاي من المورد، أو الشوال اللي خرج لبره. اللي الأحواض بتاكله بيتخصم لوحده من حركات العلف.',
      submitLabel: m ? 'احفظ التعديل' : 'احفظ',
      fields: [
        { name: 'kind', label: 'الحركة', type: 'select', options: [{ value: 'in', label: 'شوالات داخلة' }, { value: 'out', label: 'شوالات خارجة لبره' }], defaultValue: m ? m.kind : 'in' },
        // كونة الحضانة بتتجاب من المطحن بالشوال زي العلف، بس سعرها ونوعها غير
        { name: 'feed_kind', label: 'نوع العلف', type: 'select', options: [{ value: 'feed', label: 'علف عادي' }, { value: 'kona', label: 'كونة (حضانة)' }], defaultValue: m && m.feedKind === 'kona' ? 'kona' : 'feed' },
        { name: 'feed', label: 'اسم العلف', type: 'text', defaultValue: m ? m.feed : 'علف', hint: 'نفس الاسم اللي بتكتبه في حركة العلف' },
        { name: 'sacks', label: 'عدد الشوالات', type: 'number', required: true, placeholder: 'مثال 40', defaultValue: m ? String(m.sacks ?? '') : '' },
        { name: 'sack_kg', label: 'وزن الشوال (كجم)', type: 'select', options: [{ value: '25', label: '25 كجم' }, { value: '12.5', label: '12.5 كجم' }, { value: 'custom', label: 'مقاس تاني' }], defaultValue: m ? (knownSize ? String(Number(m.sackKg)) : 'custom') : '25' },
        { name: 'sack_kg_custom', label: 'لو مقاس تاني، اكتب الوزن', type: 'number', placeholder: 'مثال 20', defaultValue: m && !knownSize ? String(m.sackKg ?? '') : '' },
        { name: 'price_mode', label: 'السعر على إيه؟', type: 'select', options: [{ value: 'sack', label: 'سعر الشوال' }, { value: 'ton', label: 'سعر الطن' }], defaultValue: 'sack', hint: 'الطن أشهر في التعامل مع الموردين' },
        { name: 'price', label: 'سعر الشوال (جنيه)', type: 'number', hint: 'اختياري، لو دافع', defaultValue: perSack === '' ? '' : String(perSack), showIf: (v) => v.price_mode !== 'ton' },
        { name: 'price_ton', label: 'سعر الطن (جنيه)', type: 'number', hint: 'اختياري، لو دافع بالطن. الإجمالي وسعر الشوال بيتحسبوا لوحدهم', showIf: (v) => v.price_mode === 'ton' },
        { name: 'who', label: 'من عند مين (اختياري)', type: 'text', placeholder: 'اسم التاجر أو المورد', defaultValue: m && m.who ? m.who : '' },
        { name: 'credit', label: 'دفعت ولا عليها حساب؟', type: 'select', options: [{ value: 'no', label: 'دفعت' }, { value: 'yes', label: 'عليها حساب' }], defaultValue: m && m.credit ? 'yes' : 'no' },
        { name: 'date', label: 'التاريخ', type: 'date', defaultValue: m ? m.date : today(), hint: 'يوم / شهر / سنة' },
        { name: 'note', label: 'ملاحظة (اختياري)', type: 'text', defaultValue: m && m.note ? m.note : '' },
      ],
      liveTotal: (v) => {
        if (!v.sacks) return null
        const w = v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)
        if (!w) return null
        const kg = Math.round(Number(v.sacks) * w * 100) / 100
        const total = moveTotal(v, kg)
        const totalTxt = total ? ` · الإجمالي ${money(total)} جنيه` : ''
        // سعر الكيلو بيتكتب جنب الإجمالي عشان الغلطة تبان قبل الحفظ مش بعده
        const perKg = total > 0 && kg > 0 ? ` · ${one(total / kg)} جنيه للكيلو` : ''
        const perSack = total > 0 && Number(v.sacks) > 0 ? ` · ${one(total / Number(v.sacks))} للشوال` : ''
        return `${v.sacks} شوال × ${w} كجم = ${kg} كجم${totalTxt}${perSack}${perKg}`
      },
      onSubmit: async (v) => {
        const w = v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)
        // حماية: لو الرقم اللي في خانة سعر الشوال هو إجمالي النقلة، سعر الكيلو يطلع خرافي — بنوقف قبل ما يتسجل
        const kgAll = Number(v.sacks) * w
        const totalAll = moveTotal(v, kgAll)
        if (kgAll > 0 && totalAll > 0 && totalAll / kgAll > 150) {
          const field = v.price_mode === 'ton' ? 'price_ton' : 'price'
          throw Object.assign(new Error('السعر مش منطقي'), {
            fieldErrors: { [field]: `الإجمالي ${money(totalAll)} جنيه على ${kgAll} كجم يعني ${one(totalAll / kgAll)} جنيه للكيلو. راجع الخانة دي: هي سعر ${v.price_mode === 'ton' ? 'الطن' : 'الشوال الواحد'}، مش إجمالي النقلة.` },
          })
        }
        const payload = {
          kind: v.kind === 'out' ? 'out' : 'in',
          feed_kind: v.feed_kind === 'kona' ? 'kona' : 'feed',
          feed: v.feed || 'علف',
          sacks: Number(v.sacks),
          sack_kg: w,
          // السيرفر بياخد إجمالي الفلوس، فوق أي طريقة كتب بيها السعر (شوال أو طن)
          price: Math.round(moveTotal(v, kgAll) * 100) / 100,
          credit: v.credit === 'yes',
          who: v.who || '',
          date: v.date || today(),
          note: v.note || null,
        }
        if (m) await updateFeedMove(m.id, payload)
        else await addFeedMove(payload)
        return v
      },
    })
    if (r) { showToast(m ? 'اتحفظت النقلة' : 'اتسجلت الشوالات'); load() }
  }

  const addMove = () => moveSheet(null)

  // نقلة السبلة: بتتجاب بالعربية. الوزن والسعر اختياريين، وعدد النقلات هو اللي بيتسجل.
  const sablaSheet = async (m = null) => {
    const r = await openSheet({
      title: m ? 'تعديل نقلة السبلة' : 'نقلة سبلة',
      description: m
        ? 'غيّر اللي اتكتب غلط. الرصيد والدين بيتظبطوا لوحدهم.'
        : 'السبلة بتتجاب بالعربية. اكتب عدد النقلات، والسعر لو دفعته، والوزن لو وزنته.',
      submitLabel: m ? 'احفظ التعديل' : 'احفظ',
      fields: [
        { name: 'kind', label: 'الحركة', type: 'select', options: [{ value: 'in', label: 'نقلات داخلة' }, { value: 'out', label: 'نقلات خارجة لبره' }], defaultValue: m ? m.kind : 'in' },
        { name: 'loads', label: 'عدد النقلات', type: 'number', placeholder: 'مثال 3', hint: 'لو بتعدها بالعربية', defaultValue: m && m.loads ? String(m.loads) : '' },
        { name: 'sacks', label: 'عدد الشوالات — لو بتعدها بالشوال', type: 'number', hint: 'اختياري. لو كتبت شوالات، الوزن بيتحسب منها', defaultValue: m && m.sacks ? String(m.sacks) : '' },
        { name: 'sack_kg', label: 'وزن الشوال (كجم)', type: 'select', options: [{ value: '25', label: '25 كجم' }, { value: '12.5', label: '12.5 كجم' }, { value: 'custom', label: 'مقاس تاني' }], defaultValue: m && m.sackKg && Number(m.sackKg) !== 25 ? 'custom' : '25' },
        { name: 'sack_kg_custom', label: 'لو مقاس تاني، اكتب الوزن', type: 'number', placeholder: 'مثال 20', defaultValue: m && m.sackKg && Number(m.sackKg) !== 25 ? String(m.sackKg) : '' },
        { name: 'kg', label: 'الوزن (كجم) — لو وزنته', type: 'number', hint: 'اختياري. سيبه فاضي لو مش متوزّن', defaultValue: m && m.kg && !m.sacks ? String(m.kg) : '' },
        { name: 'price', label: 'السعر الإجمالي (جنيه)', type: 'number', hint: 'اختياري، لو دافع', defaultValue: m && m.price ? String(m.price) : '' },
        { name: 'who', label: 'من عند مين (اختياري)', type: 'text', placeholder: 'اسم التاجر أو المورد', defaultValue: m && m.who ? m.who : '' },
        { name: 'credit', label: 'دفعت ولا عليها حساب؟', type: 'select', options: [{ value: 'no', label: 'دفعت' }, { value: 'yes', label: 'عليها حساب' }], defaultValue: m && m.credit ? 'yes' : 'no' },
        { name: 'date', label: 'التاريخ', type: 'date', defaultValue: m ? m.date : today(), hint: 'يوم / شهر / سنة' },
        { name: 'note', label: 'ملاحظة (اختياري)', type: 'text', defaultValue: m && m.note ? m.note : '' },
      ],
      liveTotal: (v) => {
        const w = v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)
        const fromSacks = v.sacks && w ? Math.round(Number(v.sacks) * w * 100) / 100 : null
        const kg = fromSacks || (v.kg ? Number(v.kg) : null)
        if (!v.loads && !kg) return null
        const head = v.loads ? `${one(Number(v.loads))} نقلة` : `${one(Number(v.sacks))} شوالة`
        return `${head}${kg ? ` · ${one(kg)} كجم` : ''}${v.price ? ` · ${money(Number(v.price))} جنيه` : ''}`
      },
      onSubmit: async (v) => {
        const w = v.sack_kg === 'custom' ? Number(v.sack_kg_custom) : Number(v.sack_kg)
        const sacks = v.sacks ? Number(v.sacks) : 0
        const kgFromSacks = sacks > 0 && w > 0 ? Math.round(sacks * w * 100) / 100 : 0
        const payload = {
          kind: v.kind === 'out' ? 'out' : 'in',
          feed_kind: 'sabla',
          feed: 'سبلة',
          loads: v.loads ? Number(v.loads) : 0,
          kg: kgFromSacks || (v.kg ? Number(v.kg) : 0),
          sacks,
          sack_kg: w || 25,
          price: v.price ? Math.round(Number(v.price) * 100) / 100 : 0,
          credit: v.credit === 'yes',
          who: v.who || '',
          date: v.date || today(),
          note: v.note || null,
        }
        if (m) await updateFeedMove(m.id, payload)
        else await addFeedMove(payload)
        return v
      },
    })
    if (r) { showToast(m ? 'اتحفظت النقلة' : 'اتسجلت نقلات السبلة'); load() }
  }
  const addSabla = () => sablaSheet(null)
  const editMove = (m) => (m.feedKind === 'sabla' ? sablaSheet(m) : moveSheet(m))

  const remove = async (m) => {
    const what = `${one(m.sacks)} ${count(m.sacks, NOUN.sack)} ${m.kind === 'in' ? 'داخلة' : 'خارجة'}`
    if (!(await askConfirm(`هنمسح ${what} يوم ${arDate(m.date)}.`, { danger: true, confirmLabel: 'امسح' }))) return
    try { await deleteFeedMove(m.id); showToast('اتمسحت الحركة'); load() } catch (e) { showToast(e?.message || 'مش قادر أمسح', 'error') }
  }

  if (state.loading) return <div className="px-5 pt-6 text-[0.7778rem] font-semibold text-ink-3">بجيب المخزن…</div>
  if (state.error) return <div className="px-5 pt-6"><EmptyState icon="sack" title="مش قادر أجيب المخزن" line={state.error} action="جرّب تاني" onAction={load} /></div>

  return (
    <div className="pb-6">
      <SectionHead title="مخزن العلف" note={<Counted n={moves.length} forms={NOUN.entry} />} />

      <div className="px-5">
        <ReorderCard ro={t && t.reorder} />
      </div>

      <div className="grid grid-cols-1 gap-2 px-5">
        <KindCard label="العلف المصنّع" unit="sack" k={kindOf('feed')} onAdd={addMove}
          emptyLine="سجّل الشوالات اللي جبتها، ونطرح منها اللي الأحواض بتاكله." />
        <KindCard label="السبلة" unit="load" k={kindOf('sabla')} onAdd={addSabla}
          emptyLine="سجّل نقلات السبلة اللي جبتها. لو وزنتها اكتب الوزن، ولو دفعتها اكتب السعر." />

        {types.length > 1 ? (
          <Card className="min-w-0 p-4">
            <div className="text-[0.7778rem] font-extrabold">الأنواع</div>
            {Number(t.eatenUnnamedKg || 0) > 0 ? (
              <p className="mt-1 text-[0.7778rem] font-semibold leading-relaxed text-ink-3">
                الأحواض سجّلت <Num>{one(t.eatenUnnamedKg)}</Num> كجم أكل من غير ما يتحدد نوع العلف، فاتوزّع على الأنواع بنسبة اللي دخل منها.
              </p>
            ) : null}
            <div className="mt-2 grid gap-2">
              {types.map((x) => (
                <div key={x.name} className="flex items-center justify-between gap-2 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-[0.8333rem] font-bold">{x.name}</p>
                    <p className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                      دخل <Num>{one(x.kgIn)}</Num> كجم · أكلوا <Num>{one(x.eatenKg)}</Num> كجم
                    </p>
                  </div>
                  <div className={`shrink-0 text-[0.8333rem] font-extrabold ${x.leftKg !== null && x.leftKg < 0 ? 'text-clay' : 'text-deep-ink'}`}>
                    {x.leftKg === null || x.leftKg === undefined
                      ? <span className="text-ink-3">مش معروف</span>
                      : <><Num>{one(x.leftKg)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">كجم</span></>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        {moves.length ? (
          moves.slice(0, pg.cap).map((m) => (
            <Card key={m.id} className="flex min-w-0 items-center gap-2.5 p-3.5">
              <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${m.kind === 'in' ? 'bg-gold-soft text-gold-ink' : 'bg-paper-2 text-ink-3'}`}>
                <Icon name="sack" size={17} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.8333rem] font-extrabold">
                  {m.feedKind === 'sabla'
                    ? <>{Number(m.loads) > 0 ? <><Num>{one(m.loads)}</Num> نقلة</> : null} {m.feed} {m.kind === 'in' ? 'داخلة' : 'خارجة'}</>
                    : <><Num>{one(m.sacks)}</Num> {count(m.sacks, NOUN.sack)} {m.feed} {m.kind === 'in' ? 'داخلة' : 'خارجة'}</>}
                </p>
                <p className="mt-0.5 truncate text-[0.7778rem] font-semibold text-ink-3">
                  {m.feedKind === 'sabla'
                    ? <>{Number(m.kg) > 0 ? <><Num>{one(m.kg)}</Num> كجم</> : 'مش متوزّنة'}</>
                    : <><Num>{one(m.kg)}</Num> كجم · الشوال <Num>{one(m.sackKg)}</Num> كجم</>}
                  {' '}· <DateText>{arDate(m.date)}</DateText>
                  {m.who ? ` · ${m.who}` : ''}{m.author ? ` · ${m.author}` : ''}
                </p>
              </div>
              {m.price ? <Pill>{money(m.price)} جنيه</Pill> : null}
              <button type="button" aria-label="تعديل الحركة" onClick={() => editMove(m)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-3 active:bg-paper-2">
                <Icon name="gear" size={15} />
              </button>
              <button type="button" aria-label="امسح الحركة" onClick={() => remove(m)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-3 active:bg-paper-2">
                <Icon name="x" size={15} />
              </button>
            </Card>
          ))
        ) : null}
        <MoreButton more={pg.more} onClick={pg.grow} />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 px-5">
        <button type="button" onClick={addMove}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line py-3 text-[0.8333rem] font-bold text-ink-2 active:bg-paper-2">
          <Icon name="plus" size={16} /> ضيف شوالات علف
        </button>
        <button type="button" onClick={addSabla}
          className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line py-3 text-[0.8333rem] font-bold text-ink-2 active:bg-paper-2">
          <Icon name="plus" size={16} /> ضيف نقلة سبلة
        </button>
      </div>
    </div>
  )
}

// كارت نوع العلف: كل نوع ليه رصيده وسعره. الرقم الكبير هو الفاضل،
// وتحته اللي دخل واللي الأحواض أكلته وكلفة الكيلو، كلها من نفس استعلام المخزن.
function KindCard({ label, unit, k, onAdd, emptyLine }) {
  const active = k && (Number(k.kgIn) > 0 || Number(k.loads) > 0 || Number(k.eatenKg) > 0 || Number(k.cost) > 0)
  if (!active) {
    return (
      <Card className="min-w-0 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[0.8333rem] font-extrabold">{label}</span>
          <span className="text-[0.7778rem] font-semibold text-ink-3">مفيش مسجل</span>
        </div>
        <p className="mt-1 text-[0.7778rem] font-semibold leading-relaxed text-ink-3">{emptyLine}</p>
        <AddButton onClick={onAdd}>ضيف</AddButton>
      </Card>
    )
  }
  const known = k.leftKg !== null && k.leftKg !== undefined
  const leftKg = known ? Number(k.leftKg) : 0
  const loads = Number(k.loads || 0)
  const kgIn = Number(k.kgIn || 0)
  return (
    <Card className="min-w-0 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[0.8333rem] font-extrabold">{label}</span>
        <span className="text-[0.7778rem] font-semibold text-ink-3">
          {unit === 'load'
            ? (loads > 0
              ? <><Num>{one(loads)}</Num> نقلة داخلة</>
              : (Number(k.sacksIn) > 0 ? <><Num>{one(k.sacksIn)}</Num> {count(k.sacksIn, NOUN.sack)} داخلة</> : 'مفيش نقلات'))
            : <><Num>{one(k.sacksIn)}</Num> {count(k.sacksIn, NOUN.sack)} داخلة</>}
        </span>
      </div>
      <div className="mt-1 text-[0.7778rem] font-semibold text-ink-3">فاضل</div>
      {known ? (
        <div className={`mt-0.5 flex items-end gap-2 ${leftKg < 0 ? 'text-clay' : 'text-deep-ink'}`}>
          <Num className="text-[1.6667rem] font-extrabold leading-none">{one(leftKg)}</Num>
          <span className="pb-0.5 text-[0.7778rem] font-semibold text-ink-3">كجم</span>
        </div>
      ) : (
        <div className="mt-0.5 text-[1.2222rem] font-extrabold leading-tight text-ink-3">مش معروف</div>
      )}
      {leftKg < 0 ? (
        <p className="mt-2 rounded-xl bg-clay-soft px-3 py-2 text-[0.7778rem] font-bold text-clay">
          الأحواض أكلت أكتر من اللي مسجّل إنه دخل. سجّل اللي جبته.
        </p>
      ) : null}
      <div className="mt-3 grid grid-cols-3 ff-grid3 gap-2 border-t border-line/70 pt-3">
        <div>
          <div className="text-[0.7778rem] font-semibold text-ink-3">{unit === 'load' ? 'نقلات' : 'دخل'}</div>
          <div className="mt-0.5 text-[1rem] font-extrabold">
            {unit === 'load'
              ? <><Num>{one(loads)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">نقلة</span></>
              : <><Num>{one(kgIn)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">كجم</span></>}
          </div>
          <div className="text-[0.7778rem] font-semibold text-ink-3">
            {unit === 'load'
              ? (kgIn > 0 ? <><Num>{one(kgIn)}</Num> كجم</> : 'مش متوزّنة')
              : <><Num>{one(k.sacksIn)}</Num> {count(k.sacksIn, NOUN.sack)}</>}
          </div>
        </div>
        <div>
          <div className="text-[0.7778rem] font-semibold text-ink-3">الأحواض أكلت</div>
          <div className="mt-0.5 text-[1rem] font-extrabold"><Num>{one(k.eatenKg)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">كجم</span></div>
          <div className="text-[0.7778rem] font-semibold text-ink-3">{k.eatenN ? `${count(k.eatenN, NOUN.entry)}` : 'لسه'}</div>
        </div>
        <div>
          <div className="text-[0.7778rem] font-semibold text-ink-3">كلفة الكيلو</div>
          <div className="mt-0.5 text-[1rem] font-extrabold">
            {k.avgKgPrice ? <><Num>{one(k.avgKgPrice)}</Num> <span className="text-[0.7778rem] font-semibold text-ink-3">جنيه</span></> : <span className="text-ink-3">—</span>}
          </div>
          <div className="text-[0.7778rem] font-semibold text-ink-3">{Number(k.cost) > 0 ? `${money(k.cost)} جنيه جملة` : 'مسجّلش سعر'}</div>
        </div>
      </div>
    </Card>
  )
}

// تنبيه إعادة الطلب: 3 أيام من استهلاكه هو، والطلب بيوصله نفس اليوم.
// الحساب مكتوب على الشاشة عشان يتشاف: كام كجم في اليوم، وكام معاه، ويعني كام يوم.
function ReorderCard({ ro }) {
  if (!ro) return null
  const tone = ro.known && ro.need ? 'border-clay/40 bg-clay/5' : 'border-line-2'
  return (
    <div className={`rounded-2xl border ${tone} bg-surface p-3.5`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[0.8333rem] font-extrabold">إعادة طلب العلف</span>
        {ro.known ? (
          <span className={`rounded-md px-1.5 py-0.5 text-[0.7778rem] font-bold ${ro.need ? 'bg-clay/10 text-clay' : 'bg-green-soft text-green'}`}>
            {ro.need ? 'اطلب دلوقتي' : 'لسه معاك'}
          </span>
        ) : null}
      </div>
      {ro.known ? (
        <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-2">
          بتاكل <b><Num>{money(ro.dailyKg)}</Num></b> كجم في اليوم ({money(ro.windowKg)} كجم ÷ {countedText(ro.days, NOUN.day)}).
          {' '}عندك <b><Num>{money(ro.leftKg)}</Num></b> كجم، يعني <b>{money(ro.daysLeft)}</b> يوم.
          {' '}الطلب بيوصلك نفس اليوم، فاطلب لما يبقى معاك {countedText(ro.reserveDays, NOUN.day)} = <b><Num>{money(ro.pointKg)}</Num></b> كجم
          {ro.pointSacks ? <> (حوالي <Num>{money(ro.pointSacks)}</Num> شوال)</> : null}.
        </p>
      ) : (
        <p className="mt-1 text-[0.7778rem] font-semibold leading-6 text-ink-3">
          {ro.why || 'مش قادر أحسب لسه. محتاج شوالات علف مسجّلة في المخزن، وحركات علف بالكيلو في السجل.'}
        </p>
      )}
    </div>
  )
}
