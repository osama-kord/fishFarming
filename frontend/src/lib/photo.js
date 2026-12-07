// صورة الموبايل بتتصغّر هنا قبل الرفع: أقصى طول 1280 بكسل.
// الصيغة: WebP لو المتصفح يقدر يطلعه (أخف بحوالي الربع من JPEG)، وإلا JPEG عادي.
// ومعاها صورة صغيرة 200 بكسل للصف، عشان السجل ما ينزّلش الصورة الكاملة عشان مربع 44 بكسل.
const MAX_SIDE = 1280
const QUALITY = 0.75
const THUMB_SIDE = 200
const THUMB_QUALITY = 0.7

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('مش قادر أقرا الصورة'))
    el.src = src
  })
}

function draw(img, side) {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  return canvas
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

// WebP لو الناتج فعلاً WebP (بعض المتصفحات بترجع PNG بدل ما ترفض)، وإلا JPEG
async function encode(canvas, quality) {
  let blob = await toBlob(canvas, 'image/webp', quality)
  if (blob && blob.type === 'image/webp') return blob
  blob = await toBlob(canvas, 'image/jpeg', quality)
  if (!blob) throw new Error('مش قادر أجهّز الصورة')
  return blob
}

export async function shrink(file) {
  if (!file) return null
  if (!/^image\//.test(file.type || '')) throw new Error('الملف مش صورة')
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    return await encode(draw(img, MAX_SIDE), QUALITY)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// الصورة الصغيرة للصف: JPEG دايمًا، أي جهاز بيعرضها
export async function makeThumb(full) {
  if (!full) return null
  const url = URL.createObjectURL(full)
  try {
    const img = await loadImage(url)
    const blob = await toBlob(draw(img, THUMB_SIDE), 'image/jpeg', THUMB_QUALITY)
    return blob || null
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
