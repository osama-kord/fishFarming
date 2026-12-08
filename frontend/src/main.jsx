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
    navigator.serviceWorker.register('/sw.js').catch(() => { /* مش مشكلة، التطبيق بيفضل شغال من الشبكة */ })
  })
}
