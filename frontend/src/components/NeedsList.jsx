import Icon from './Icon'
import { Money } from '../lib/format'

const TONE = {
  late: 'bg-clay-soft text-clay',
  today: 'bg-gold-soft text-gold',
  soon: 'bg-paper-2 text-deep-ink',
}

// سطر واحد في «محتاج منك النهاردة». كل سطر له زرار واحد يوديه الشاشة الصح.
export function NeedRow({ row, onGo }) {
  if (!row) return null
  return (
    <button type="button" onClick={() => onGo && onGo(row.action.tab)}
      className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-start">
      <span className={`grid h-9 w-9 flex-none place-items-center rounded-xl ${TONE[row.tone] || TONE.soon}`}>
        <Icon name={row.icon} size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-[1rem] font-extrabold">{row.title}</span>
          {row.amount ? <span className="shrink-0 text-[1rem] font-extrabold"><Money value={row.amount} /></span> : null}
        </span>
        <span className="mt-0.5 flex items-baseline gap-2">
          <span className={`min-w-0 flex-1 truncate text-[0.7778rem] font-semibold ${row.tone === 'late' ? 'text-clay' : 'text-ink-3'}`}>{row.detail}</span>
          <span className="shrink-0 text-[0.72rem] font-bold text-green">{row.action.label}</span>
        </span>
      </span>
    </button>
  )
}

// القايمة الكاملة: نفس السطور، مقسومة متأخر / النهاردة / الأسبوع ده
export function NeedsSheet({ open, needs, onClose, onGo }) {
  if (!open) return null
  const groups = (needs && needs.groups) || []
  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/45" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}
        className="sheet-panel max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between">
          <p className="text-[1.1111rem] font-extrabold">محتاج منك</p>
          <button type="button" onClick={onClose} aria-label="اقفل"
            className="grid h-9 w-9 place-items-center rounded-full border border-line text-ink-2">
            <Icon name="x" size={16} />
          </button>
        </div>
        {groups.every((g) => g.rows.length === 0) ? (
          <div className="py-8 text-center">
            <p className="text-[1rem] font-extrabold">مفيش حاجة مستعجلة النهاردة</p>
            {needs && needs.next ? (
              <p className="mt-1 text-[0.8333rem] font-semibold text-ink-3">أقرب حاجة: {needs.next.title} بعد {needs.next.days} يوم</p>
            ) : null}
          </div>
        ) : groups.filter((g) => g.rows.length).map((g) => (
          <div key={g.key} className="mt-4">
            <div className="flex items-baseline gap-2">
              <p className={`text-[0.8333rem] font-extrabold ${g.key === 'late' ? 'text-clay' : 'text-ink-2'}`}>{g.label}</p>
              <span className="text-[0.7778rem] font-bold text-ink-3">{g.rows.length}</span>
            </div>
            <div className="mt-2 grid gap-2">
              {g.rows.map((r) => (
                <NeedRow key={r.key} row={r} onGo={(t) => { onClose && onClose(); onGo && onGo(t) }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
