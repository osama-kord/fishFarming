import React from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

// ?theme=dark renders the dark theme, used for the design review screenshots.
if (new URLSearchParams(location.search).get('theme') === 'dark') document.documentElement.classList.add('dark')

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
