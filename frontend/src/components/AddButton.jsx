import Icon from './Icon'

// زرار الإضافة الموحّد: زرار عادي بنفس ستايل أزرار النظام (أخضر مليان + علامة +)،
// نفس الحواف والارتفاع والخط بتاع «سجّل قراية»، ومكانه آخر اللستة.
export default function AddButton({ onClick, children, disabled = false, className = '' }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`mt-3 flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-deep text-[0.7778rem] font-extrabold text-white disabled:opacity-60 ${className}`}>
      <Icon name="plus" size={15} />
      <span>{children}</span>
    </button>
  )
}
