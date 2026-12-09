import { useEffect, useState } from 'react'
import Icon from '../components/Icon'
import { Card, SectionHead, Pill, EmptyState, showToast, openSheet, askConfirm, LoadState } from '../components/ui'
import { Num, Money, money, one, arDate, today, DateText, Counted, NOUN } from '../lib/format'
import { bootstrap, addSettlement, reportUrl, setPartnerSetting, addPartnerMove, deletePartnerMove, closePartnerPeriod, reversePartnerPeriod } from '../lib/api'
import { useData } from '../lib/useData'

export default function Partner() {
  const { d, error, reload, setD } = useData()
  const [more, setMore] = useState(false)
  if (error || !d) return <LoadState error={error} onRetry={reload} />
  const p = d.partner
  const setting = d.partnerSetting || { hasPartner: true, share: 50, name: null }

  // الإعداد: فيه شريك ولا لأ. لما مفيش شريك، الشاشة دي ما بتظهرش أصلاً.
  const openSetting = async () => {
    const r = await openSheet({
      title: 'إعداد الشريك',
      description: 'لو مفيش شريك، الربح كله ليك والنظام ما يقسمش حاجة.',
      fields: [
        { name: 'has_partner', label: 'المزرعة مع شريك؟', type: 'select', options: [{ value: '1', label: 'فيه شريك' }, { value: '0', label: 'مفيش شريك' }], defaultValue: setting.hasPartner ? '1' : '0' },
        { name: 'name', label: 'اسم الشريك', defaultValue: setting.name || '', placeholder: 'اسم الشريك' },
        { name: 'share', label: 'نصيبه من الربح (%)', type: 'number', defaultValue: String(setting.share ?? 50), hint: 'الباقي ليك' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await setPartnerSetting({ has_partner: v.has_partner === '1', name: v.name, share: +v.share || 0 })
        return v
      },
    })
    if (r) { showToast('اتحفظ الإعداد'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  if (!p) {
    return (
      <div>
        <SectionHead title="حساب الشريك" />
        <EmptyState
          icon="handshake"
          title={setting.hasPartner ? `الشريك متسجّل: ${setting.name || 'من غير اسم'} — ${setting.share}%` : 'مفيش شريك على المزرعة'}
          line={setting.hasPartner ? 'مفيش فترة مقفولة لسه، أول ما تقفل دورة الحساب يطلع هنا.' : 'الربح كله ليك. لو دخل شريك، حدّد نسبته والحساب يطلع لوحده.'}
          action={setting.hasPartner ? 'تعديل الشريك' : 'حدّد الشريك'}
          onAction={openSetting}
        />
        <div className="mt-3 px-5">
          <button type="button" onClick={openSetting}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
            <Icon name="handshake" size={16} /> إعداد الشريك
          </button>
        </div>
      </div>
    )
  }

  // رجوع عن فترة موقّعة: بسبب مكتوب، والفترة تفضل في التاريخ
  const reversePeriod = async (pr) => {
    const r = await openSheet({
      title: 'رجّع الفترة الموقّعة',
      description: 'الفترة هتفضل في السجل ومعاها سبب الرجوع، والحركات اللي جوّاها ترجع مفتوحة تتصحح وتتقفل تاني.',
      fields: [
        { name: 'reason', label: 'سبب الرجوع', required: true, placeholder: 'مثال: نصيب الشريك اتحسب على دورة غلط' },
      ],
      submitLabel: 'رجّع',
      tone: 'danger',
      onSubmit: async (v) => { await reversePartnerPeriod(pr.id, v.reason); return v },
    })
    if (r) { showToast('الفترة اترجعت، والحركات بقت مفتوحة'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const addAdvance = async () => {
    const r = await openSheet({
      title: 'سجّل مسحوبات الشريك',
      description: 'الفلوس اللي خدها على حساب نصيبه قبل التقفيل.',
      fields: [
        { name: 'advances', label: 'المبلغ', type: 'number', required: true },
        { name: 'note', label: 'ملاحظة', placeholder: 'مسحوبات نقدية' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => { await addSettlement(+v.advances, v.note); return v },
    })
    if (r) { showToast('اتسجّلت المسحوبات'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const addMove = async () => {
    const r = await openSheet({
      title: 'حركة في دفتر الشريك',
      description: 'فلوس حطّها، بضاعة عينية جابها، أو فلوس خدها. الرصيد بيتحسب لوحده.',
      fields: [
        { name: 'kind', label: 'نوع الحركة', type: 'select', defaultValue: 'cash',
          options: [{ value: 'cash', label: 'فلوس حطّها' }, { value: 'inkind', label: 'بضاعة عينية' }, { value: 'withdraw', label: 'مسحوبات خدها' }] },
        { name: 'amount', label: 'المبلغ (جنيه)', type: 'number', required: true },
        { name: 'item', label: 'بضاعة إيه؟ (للعيني بس)', placeholder: 'علف، إصبعية، سولار' },
        { name: 'entry_date', label: 'التاريخ', type: 'date', defaultValue: today() },
        { name: 'note', label: 'ملاحظة (اختياري)' },
      ],
      submitLabel: 'احفظ',
      onSubmit: async (v) => {
        await addPartnerMove({ kind: v.kind, amount: +v.amount, item: v.item || null, entry_date: v.entry_date, note: v.note || null })
        return v
      },
    })
    if (r) { showToast('اتسجّلت الحركة'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  const removeMove = async (row) => {
    const ok = await askConfirm(`هنشيل الحركة دي من دفتر الشريك خلاص. متأكد؟`, { title: 'امسح حركة', danger: true, confirmLabel: 'امسح' })
    if (!ok) return
    try {
      await deletePartnerMove(row.id)
      showToast('اتشالت الحركة')
      const fresh = await bootstrap({ force: true }); setD(fresh)
    } catch (err) { showToast(err?.message || 'مش قادر أمسح دلوقتي', 'error') }
  }

  const closePeriod = async () => {
    const from = (p.ledger || [])[0]?.date || today()
    const r = await openSheet({
      title: 'اقفل فترة ووقّع',
      description: 'الأرقام بتتحفظ زي ما هي بتوقيع الاتنين، والحركات اللي جوّه الفترة بتتعلّم مقفولة.',
      fields: [
        { name: 'from', label: 'من تاريخ', type: 'date', defaultValue: from, required: true },
        { name: 'to', label: 'لـ تاريخ', type: 'date', allowFuture: true, defaultValue: today(), required: true },
        { name: 'signed_by', label: 'مين اللي وقّع؟', required: true, placeholder: 'اسم الشريك وصاحب المزرعة' },
        { name: 'note', label: 'ملاحظة (اختياري)' },
      ],
      submitLabel: 'اقفل ووقّع',
      onSubmit: async (v) => {
        await closePartnerPeriod({ from: v.from, to: v.to, signed_by: v.signed_by, note: v.note || null })
        return v
      },
    })
    if (r) { showToast('اتقفلت الفترة واتوقّعت'); const fresh = await bootstrap({ force: true }); setD(fresh) }
  }

  return (
    <div>
      <SectionHead title="حساب الشريك" note={`${p.share}%`} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">نصيب {p.name} من الدورة اللي قفلت</div>
              <div className="mt-1 text-[1.6667rem] font-black"><Money value={p.his} /></div>
            </div>
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-paper-2 text-deep-ink"><Icon name="user" size={18} /></div>
          </div>
          <div className="ff-stats mt-3 border-t border-line-2 pt-3">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">ربح الدورة</div>
              <div className="text-[1rem] font-extrabold"><Money value={p.profit} currency="" /></div>
            </div>
            <div className="border-s border-line-2 ps-2">
              <div className="text-[0.7778rem] font-semibold text-ink-3">المسحوبات</div>
              <div className="text-[1rem] font-extrabold"><Money value={p.advances} currency="" /></div>
            </div>
            <div className="border-s border-line-2 ps-2">
              <div className="text-[0.7778rem] font-semibold text-ink-3">نصيبك</div>
              <div className="text-[1rem] font-extrabold"><Money value={p.mine} currency="" /></div>
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-line-2 pt-3">
            <span className="text-[0.8333rem] font-semibold text-ink-2">الرصيد اللي في الدفتر</span>
            <span className={`text-[1.1111rem] font-extrabold ${p.balance >= 0 ? 'text-deep-ink' : 'text-clay'}`}>
              <Money value={Math.abs(p.balance || 0)} />
            </span>
          </div>
        </Card>
      </div>

      <div className="mt-3 px-5">
        <button type="button" onClick={() => setMore(!more)}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
          <Icon name="log" size={16} /> {more ? 'اقفل التفاصيل' : 'تفاصيل'}
        </button>
      </div>
      {more ? (<>
      <SectionHead title="دفتر الشريك" note={p.balance >= 0 ? 'ليه عندك' : 'عليه لك'} />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">الرصيد اللي في الدفتر</div>
              <div className={`mt-1 text-[1.6667rem] font-black ${p.balance >= 0 ? 'text-deep-ink' : 'text-clay'}`}>
                <Money value={Math.abs(p.balance || 0)} />
              </div>
              <div className="mt-0.5 text-[0.7778rem] font-semibold text-ink-3">
                {p.balance >= 0 ? `المزرعة مدينة لـ${p.name} بالمبلغ ده` : `${p.name} خد أكتر من حسابه`}
              </div>
            </div>
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-gold-soft text-gold-ink"><Icon name="receipt" size={18} /></div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line-2 pt-3">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">نصيبه من الدورات</div>
              <div className="text-[0.8333rem] font-extrabold"><Num>{money(p.shareAll || 0)}</Num></div>
            </div>
            <div className="border-s border-line-2 ps-2">
              <div className="text-[0.7778rem] font-semibold text-ink-3">حطّ نقدي + عيني</div>
              <div className="text-[0.8333rem] font-extrabold"><Num>{money((p.cash || 0) + (p.inkind || 0))}</Num></div>
            </div>
            <div className="border-s border-line-2 ps-2">
              <div className="text-[0.7778rem] font-semibold text-ink-3">خد</div>
              <div className="text-[0.8333rem] font-extrabold"><Num>{money((p.withdrawn || 0) + (p.advances || 0))}</Num></div>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-2 px-5">
        <button type="button" onClick={addMove}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل حركة في الدفتر
        </button>
        <button type="button" onClick={closePeriod}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
          <Icon name="check" size={16} /> اقفل فترة ووقّع
        </button>
      </div>

      {(p.ledger || []).length ? (
        <div className="mt-3 px-5">
          <Card className="divide-y divide-line-2 px-4">
            {(p.ledger || []).slice().reverse().map((row) => (
              <div key={row.id} className="flex items-center gap-3 py-2.5">
                <div className={`grid min-h-8 min-w-8 flex-none place-items-center rounded-lg px-1 text-[0.7778rem] font-extrabold ${
                  row.kind === 'withdraw' ? 'bg-clay-soft text-clay' : 'bg-green-soft text-green'}`}>
                  {row.kind === 'cash' ? 'فلوس' : row.kind === 'inkind' ? 'عينيّ' : 'خد'}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.8333rem] font-extrabold">
                    {row.kind === 'withdraw' ? 'مسحوبات' : row.kind === 'inkind' ? (row.item || 'بضاعة') : 'فلوس حطّها'}
                  </p>
                  <p className="text-[0.7778rem] font-semibold text-ink-3">
                    <DateText>{arDate(row.date)}</DateText>{row.periodId ? ' · مقفولة' : ''}{row.note ? ` · ${row.note}` : ''}
                  </p>
                </div>
                <p className={`text-[0.8333rem] font-extrabold ${row.kind === 'withdraw' ? 'text-clay' : ''}`}>
                  <Num>{money(row.amount)}</Num>
                </p>
                {row.locked ? null : (
                  <button type="button" aria-label={`امسح حركة ${row.amount}`} onClick={() => removeMove(row)}
                    className="grid h-9 w-9 flex-none place-items-center rounded-lg text-ink-3 active:bg-paper-2">
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
            ))}
          </Card>
        </div>
      ) : null}

      {(p.periods || []).length ? (
        <div className="mt-3 px-5">
          <SectionHead title="فترات مقفولة" note={<Counted n={(p.periods || []).length} forms={NOUN.item} />} />
          <Card className="divide-y divide-line-2 px-4">
            {(p.periods || []).slice().reverse().map((pr) => (
              <div key={pr.id} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[0.8333rem] font-extrabold">
                    <DateText>{arDate(pr.from)}</DateText> — <DateText>{arDate(pr.to)}</DateText>
                  </p>
                  <div className="flex items-center gap-2">
                    {pr.reversedAt ? <Pill tone="clay">مرجّعة</Pill> : null}
                    <p className="text-[0.8333rem] font-extrabold"><Num>{money(pr.balance)}</Num></p>
                  </div>
                </div>
                <p className="text-[0.7778rem] font-semibold text-ink-3">
                  نصيبه {money(pr.share)} · حطّ {money(pr.cash + pr.inkind)} · خد {money(pr.withdraw)} · وقّع {pr.signedBy || '—'}
                </p>
                {pr.reversedAt ? (
                  <p className="mt-1 rounded-lg bg-clay-soft px-2 py-1.5 text-[0.7778rem] font-semibold leading-5 text-clay">
                    رجّعها {pr.reversedBy || 'صاحب المزرعة'}
                    {pr.reverseReason ? ` · السبب: ${pr.reverseReason}` : ''}
                  </p>
                ) : (d.me && d.me.role === 'owner') ? (
                  <button type="button" onClick={() => reversePeriod(pr)}
                    className="mt-1.5 flex min-h-9 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[0.7778rem] font-bold text-ink-2">
                    <Icon name="back" size={13} /> رجّع الفترة
                  </button>
                ) : null}
              </div>
            ))}
          </Card>
        </div>
      ) : null}

      <SectionHead title="التسوية" note="بعد المسحوبات" />
      <div className="px-5">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[0.7778rem] font-semibold text-ink-3">{p.settle >= 0 ? `المتبقي لـ${p.name}` : 'الشريك خد أكتر من نصيبه'}</div>
              <div className={`mt-0.5 text-[1.5556rem] font-extrabold ${p.settle >= 0 ? 'text-deep-ink' : 'text-clay'}`}>
                <Money value={Math.abs(p.settle)} />
              </div>
            </div>
            <Pill tone={p.settle >= 0 ? 'sky' : 'clay'}>{p.settle >= 0 ? 'عليك' : 'ليه'}</Pill>
          </div>
          <p className="mt-2 text-[0.7778rem] font-semibold leading-6 text-ink-3">
            الحساب: نصيبه <Num>{money(p.his)}</Num> ناقص المسحوبات <Num>{money(p.advances)}</Num>.
          </p>
        </Card>
      </div>

      <div className="mt-3 grid gap-2 px-5">
        <button type="button" onClick={addAdvance}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.8333rem] font-extrabold text-white">
          <Icon name="plus" size={16} className="text-gold" /> سجّل مسحوبات
        </button>
        <button type="button" onClick={openSetting}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
          <Icon name="handshake" size={16} /> إعداد الشريك
        </button>
        <a href={reportUrl('partner', 'csv')} download
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[0.8333rem] font-bold text-ink-2">
          <Icon name="download" size={16} /> كشف الشريك Excel
        </a>
      </div>
      </>) : null}
    </div>
  )
}
