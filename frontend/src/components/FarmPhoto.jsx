import { useRef, useState } from 'react'
import Icon from './Icon'
import FarmArt from './FarmArt'
import { showToast } from './ui'
import { uploadFarmPhoto } from '../lib/api'

// صورة المزرعة: بتتصوّر من الموبايل وبتتصغّر قبل الرفع، عشان الشبكة عنده ضعيفة.
function shrinkImage(file, maxW = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const sw = img.naturalWidth || maxW
      const sh = img.naturalHeight || maxW
      const scale = Math.min(1, maxW / sw)
      const w = Math.max(1, Math.round(sw * scale))
      const h = Math.max(1, Math.round(sh * scale))
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      c.getContext('2d').drawImage(img, 0, 0, w, h)
      URL.revokeObjectURL(url)
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('الصورة ما اتصغرتش'))), 'image/jpeg', 0.82)
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('الملف مش صورة')) }
    img.src = url
  })
}

export default function FarmPhoto({ photo, onChanged }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const send = async (e) => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    try {
      const blob = await shrinkImage(f)
      await uploadFarmPhoto(blob)
      showToast('صورة المزرعة اتحفظت')
      await onChanged()
    } catch (err) { showToast(err?.message || 'الصورة ما اترفعتش', 'error') }
    setBusy(false)
  }
  return (
    <div>
      <input ref={input} type="file" accept="image/*" onChange={send} className="hidden" />
      <button type="button" onClick={() => input.current && input.current.click()} disabled={busy}
        className="relative block w-full overflow-hidden rounded-[18px] border border-line bg-surface text-start">
        {photo ? (
          <>
            <img src={photo} alt="صورة المزرعة" className="h-[104px] w-full object-cover" />
            <span className="absolute bottom-2 start-2 rounded-lg bg-black/45 px-2 py-1 text-[0.7778rem] font-bold text-white">
              {busy ? 'بيرفع…' : 'غيّر الصورة'}
            </span>
          </>
        ) : (
          <span className="relative block h-[104px] w-full overflow-hidden bg-green-soft">
            <FarmArt className="absolute inset-0 h-full w-full" />
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/45 to-transparent px-3 pb-2 pt-6">
              <span className="min-w-0 text-[0.7778rem] font-extrabold text-white">
                {busy ? 'بيرفع الصورة…' : 'صوّر مزرعتك — صورة واحدة تفضل هنا'}
              </span>
              <span className="ms-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-surface/90 text-ink-2"><Icon name="plus" size={14} /></span>
            </span>
          </span>
        )}
      </button>
    </div>
  )
}
