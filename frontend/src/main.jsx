import React from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

import { applyTheme, savedTheme, watchSystemTheme } from './lib/theme'
import { applyFontFamily, savedFontFamily } from './lib/fontFamily'

// الوضع الليلي: الاختيار المحفوظ بيتطبق قبل أول رسم عشان ما يحصلش وميض
applyTheme(savedTheme(), { save: false })
applyFontFamily(savedFontFamily())
watchSystemTheme()
// ?theme=dark أو ?theme=light بيفرضوا وضع معيّن، للتصوير والمراجعة
const forced = new URLSearchParams(location.search).get('theme')
if (forced === 'dark' || forced === 'light') applyTheme(forced, { save: false })

createRoot(document.getElementById('root')).render(<App />)

// التطبيق على الموبايل: القشرة تتخزن عشان يفتح من غير نت، والأرقام تفضل من الشبكة.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // ?v= بيتغيّر لما الـ sw.js يتغيّر: الاستضافة بتخلي ملفات .js immutable،
    // فلو الرابط ثابت ممكن تفضل نسخة قديمة (أو صفحة تحقق HTML) محفوظة في الكاش.
    // الملف نفسه بيتقدّم من /api/sw.php: الاستضافة بترجّع صفحة HTML لطلب /sw.js
    // المباشر (المتصفح بيقول unsupported MIME)، فالـ PHP بيمرر نفس الملف بالـ MIME الصح.
    navigator.serviceWorker.register('/api/sw.php?v=1', { scope: '/', updateViaCache: 'none' })
      .catch(() => { /* مش مشكلة، التطبيق بيفضل شغال من الشبكة */ })
  })
}
