// كل ورقة بتتشارك على الواتساب صورة واحدة، مصوّرة من نفس الورقة اللي على الشاشة.
// مفيش رسم تاني بالأرقام: لو الورقة اتغيّرت، الصورة بتتغيّر معاها على طول.
import { toPng } from 'html-to-image'

// الورقة في الصورة مستطيل أبيض نضيف: من غير كادر ولا كورنر، لأن دي حاجة بتتبعت لوحدها
const OPTS = {
  pixelRatio: 3,
  backgroundColor: '#ffffff',
  cacheBust: false,
  style: { borderRadius: '0', border: 'none', boxShadow: 'none' },
  // اللي مكتوب إنه مش للطبع (زرار، أو سطر تعليمات للتطبيق) مش بيطلع في الصورة كمان
  filter: (n) => !(n.classList && n.classList.contains('no-print')),
}

// الورقة نفسها لو أوسع من مكانها، الملف هيطلع مقطوع: بنقيس scrollWidth على clientWidth
// ونرفض نطلع ملف ناقص بدل ما نبعت ورقة مقطوعة للمشتري.
function overflows(node) {
  return node.scrollWidth - node.clientWidth > 1
}

export async function renderSheet(node) {
  if (!node) throw new Error('مفيش ورقة أصوّرها')
  if (overflows(node)) throw new Error('OVERFLOW: الورقة أوسع من مكانها، مش هطلع ملف ناقص')
  return toPng(node, OPTS)
}

function dataUrlToBlob(url) {
  const head = url.slice(0, url.indexOf(','))
  const body = url.slice(url.indexOf(',') + 1)
  const mime = (/:([^;]+);/.exec(head) || [])[1] || 'image/png'
  const bin = atob(body)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

function saveFile(file) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

// الـ PDF بيتعمل من نفس الصورة، مش من نسخة تانية من الورقة
async function pngToPdf(dataUrl, name, ratio) {
  const { jsPDF } = await import('jspdf')
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  const w = Math.round(img.naturalWidth / ratio)
  const h = Math.round(img.naturalHeight / ratio)
  const pdf = new jsPDF({ unit: 'pt', format: [w, h], orientation: h >= w ? 'portrait' : 'landscape' })
  pdf.addImage(dataUrl, 'PNG', 0, 0, w, h)
  return new File([pdf.output('blob')], `${name}.pdf`, { type: 'application/pdf' })
}

// بيرجّع: shared (الواتساب فتح بالصورة) | downloaded (اتنزّلت على الموبايل) | aborted (قفلها)
export async function shareSheet(node, { name = 'ورقة', format = 'png' } = {}) {
  const dataUrl = await renderSheet(node)
  const file = format === 'pdf'
    ? await pngToPdf(dataUrl, name, OPTS.pixelRatio)
    : new File([dataUrlToBlob(dataUrl)], `${name}.png`, { type: 'image/png' })

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return 'shared'
    } catch (e) {
      if (e && e.name === 'AbortError') return 'aborted'
    }
  }
  saveFile(file)
  return 'downloaded'
}
