// صورة الموبايل بتتصغّر هنا قبل الرفع: أقصى طول 1280 بكسل وJPEG بجودة 0.75.
// كده الصورة تبقى حوالي 100–200 كيلو، والمساحة على الاستضافة ما تتاكلش.
const MAX_SIDE = 1280
const QUALITY = 0.75

export async function shrink(file) {
  if (!file) return null
  if (!/^image\//.test(file.type || '')) throw new Error('الملف مش صورة')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('مش قادر أقرا الصورة'))
      el.src = url
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d').drawImage(img, 0, 0, w, h)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    if (!blob) throw new Error('مش قادر أجهّز الصورة')
    return blob
  } finally {
    URL.revokeObjectURL(url)
  }
}
