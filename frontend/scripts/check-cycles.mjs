// حارس صغير: d.cycles بقى صفوف مسطّحة (id, name, status, pond_id, totals…)،
// فممنوع أي كود يقرا c.cycle. — ده اللي وقّع شاشة الحوض مرة.
// بيتشغل مع البيلد: npm run build
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('../src', import.meta.url).pathname
const BAD = /\bc\s*\??\.\s*cycle\b/
const bad = []

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(jsx?|mjs)$/.test(name) && !p.endsWith('/lib/api.js')) {
      readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
        if (BAD.test(line)) bad.push(`${p}:${i + 1}: ${line.trim()}`)
      })
    }
  }
}
walk(ROOT)

if (bad.length) {
  console.error('دورات بشكل قديم (c.cycle) — استخدم الشكل المسطّح: c.status / c.id / c.pond_id')
  for (const b of bad) console.error('  ' + b)
  process.exit(1)
}
console.log('check-cycles: تمام، مفيش c.cycle')
