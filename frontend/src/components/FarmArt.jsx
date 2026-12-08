// راس مرسوم للمزرعة: رسم متجه بالكود، مفيش أي صورة من بره.
// بيفضل مكانه لحد ما صاحب المزرعة يرفع صورة حوض حقيقية.
export default function FarmArt({ className = '' }) {
  return (
    <svg viewBox="0 0 360 104" preserveAspectRatio="xMidYMid slice" role="img"
      aria-label="رسم أحواض سمك" className={className}>
      <defs>
        <linearGradient id="fa-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eaf3ec" />
          <stop offset="100%" stopColor="#f7f4ec" />
        </linearGradient>
        <linearGradient id="fa-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3f7f68" />
          <stop offset="100%" stopColor="#1d4d3c" />
        </linearGradient>
      </defs>
      <rect width="360" height="104" fill="url(#fa-sky)" />
      <circle cx="300" cy="26" r="13" fill="#e9c46a" opacity="0.85" />
      {/* بعيد: نخيل وبردي */}
      <g stroke="#7c9a83" strokeWidth="1.6" fill="none" opacity="0.75">
        <path d="M40 44c0-10 2-16 5-22M45 22c-5-3-8-3-11-1M45 22c4-4 8-4 11-2M45 24c-1-5-4-7-6-8M45 24c2-4 5-6 7-7" />
        <path d="M62 46c0-8 1-13 4-18M66 28c-4-2-7-2-9 0M66 28c3-3 6-3 9-1" />
        <path d="M120 46c0-9 1-15 4-21M124 25c-4-3-7-3-10-1M124 25c4-3 7-3 10-1" />
        <path d="M330 48c0-7 1-12 3-16M333 32c-3-2-6-2-8 0M333 32c3-2 6-2 8-1" />
      </g>
      {/* حوضين */}
      <ellipse cx="128" cy="74" rx="92" ry="26" fill="url(#fa-water)" />
      <ellipse cx="128" cy="70" rx="92" ry="24" fill="#2a6350" />
      <ellipse cx="272" cy="82" rx="74" ry="20" fill="url(#fa-water)" />
      <g stroke="#a8cbb9" strokeWidth="1.3" fill="none" opacity="0.55">
        <path d="M56 70q14-5 28 0t28 0 28 0" />
        <path d="M66 80q14-5 28 0t28 0 24 0" />
        <path d="M214 82q12-4 24 0t24 0 22 0" />
      </g>
      {/* سمكة */}
      <g fill="#f3efe2" opacity="0.9">
        <path d="M96 68c8-7 22-7 30 0-8 7-22 7-30 0Z" />
        <path d="M126 68l8-5v10l-8-5Z" />
        <circle cx="103" cy="66.5" r="1.3" fill="#1d4d3c" />
      </g>
      <g fill="#f3efe2" opacity="0.6">
        <path d="M250 80c6-5 16-5 22 0-6 5-16 5-22 0Z" />
        <path d="M272 80l6-4v8l-6-4Z" />
      </g>
      {/* حشب/ترعة */}
      <path d="M0 96c40-6 80-6 120 0s80 6 120 0 80-6 120 0v8H0Z" fill="#0f3d2e" opacity="0.9" />
    </svg>
  )
}
