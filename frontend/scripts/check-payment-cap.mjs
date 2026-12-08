// حارس: الدفعة على حساب مفتوح أو على مورد ما تتقبلش أكبر من الباقي،
// والباقي بيتحسب = إجمالي الحساب ناقص المقبوض (عمود amount في الداتا هو الإجمالي).
// الغلطة اللي حصلت قبل كده: المقارنة كانت بالإجمالي نفسه، فالدفعة الكبيرة كانت بتتقبل.
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../api/index.php', import.meta.url), 'utf8')
const problems = []

const need = [
  [/receivables[\s\S]{0,0}/, null], // placeholder, real checks below
]

const recvOk = /\$leftOnRec = \(float\)\$rec\['amount'\] - \(float\)\$rec\['paid_amount'\];/.test(src)
const recvFail = /if \(\$amount > \$leftOnRec \+ 0\.009\)/.test(src)
const payOk = /\$leftOnPay = \(float\)\$pav\['amount'\] - \(float\)\$pav\['paid_amount'\];/.test(src)
const payFail = /if \(\$amount > \$leftOnPay \+ 0\.009\)/.test(src)

if (!recvOk) problems.push('الباقي على الحساب المفتوح مش محسوب = الإجمالي ناقص المقبوض')
if (!recvFail) problems.push('مفيش رفض لدفعة أكبر من الباقي على الحساب المفتوح')
if (!payOk) problems.push('الباقي على المورد مش محسوب = الإجمالي ناقص المسدد')
if (!payFail) problems.push('مفيش رفض لدفعة أكبر من الباقي على المورد')
if (/min\(\(float\)\$rec\['amount'\], \(float\)\$rec\['paid_amount'\] \+ \$amount\)/.test(src)) {
  problems.push('السقف القديم اللي كان بيمسح المقبوض رجع تاني')
}

if (problems.length) {
  console.error('\n✗ حارس حدّ الدفعة فشل:')
  for (const p of problems) console.error('  - ' + p)
  process.exit(1)
}
console.log('✓ حارس حدّ الدفعة سليم')
