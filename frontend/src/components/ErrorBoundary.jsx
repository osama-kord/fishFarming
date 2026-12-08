import React from 'react'

// شاشة واحدة تبوظ ما تسوّدش التطبيق كله: نعرض رسالة عربية وزرار يرجّع الشاشة.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(err, info) {
    if (typeof console !== 'undefined') console.error('screen failed', err, info)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div dir="rtl" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[1.1111rem] font-extrabold">حصلت مشكلة في الشاشة</p>
        <p className="text-[0.8333rem] font-semibold text-ink-3">البيانات موجودة، الشاشة بس اللي وقعت.</p>
        <button
          type="button"
          onClick={() => this.setState({ failed: false })}
          className="mt-1 min-h-11 rounded-2xl bg-deep px-5 text-[0.8333rem] font-bold text-white"
        >
          افتح الشاشة تاني
        </button>
      </div>
    )
  }
}
