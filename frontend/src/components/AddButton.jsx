import Icon from './Icon'

// زرار الإضافة الموحّد في كل الشاشات: نفس المكوّن، نفس الوزن، نفس مكان الـ+، نفس الارتفاع والحشو
export default function AddButton({ onClick, children, disabled = false, className = '' }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`mt-2 flex min-h-12 w-full items-center gap-3 rounded-xl border border-dashed border-line px-3 text-start disabled:opacity-60 ${className}`}>
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper-2 text-deep-ink">
        <Icon name="plus" size={15} />
      </span>
      <span className="text-[0.8333rem] font-extrabold">{children}</span>
    </button>
  )
}
