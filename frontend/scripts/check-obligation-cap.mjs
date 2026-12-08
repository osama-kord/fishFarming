// حارس: سداد المستحق ما يتقبلش أكبر من الباقي عليه.
// الباقي = مبلغ المستحق ناقص اللي اتدفع منه فعلاً (مجموع الدفعات المربوطة بيه)،
// والرفض لازم يحصل قبل ما الدفعة تتسجل، وإلا الدفعة المرفوضة بتفضل صف يتيم.
// وحارس تاني على الشاشة: مفيش تعليم مدفوع بضغطة من غير شيت.
import { readFileSync } from 'node:fs'

const php = readFileSync(new URL('../../api/index.php', import.meta.url), 'utf8')
const screen = readFileSync(new URL('../src/screens/Obligations.jsx', import.meta.url), 'utf8')
const problems = []

const calc = /\$leftOnObl = \(float\)\$obg\['amount'\] - \$paidOnObl;/.test(php)
const reject = /if \(\$amount > \$leftOnObl \+ 0\.009\)/.test(php)
if (!calc) problems.push('الباقي على المستحق مش محسوب = المبلغ ناقص اللي اتدفع منه')
if (!reject) problems.push('مفيش رفض لسداد أكبر من الباقي على المستحق')

const insertAt = php.indexOf('INSERT INTO payments (farm_id, payer')
const checkAt = php.indexOf('$leftOnObl = (float)')
if (insertAt < 0 || checkAt < 0) problems.push('مش لاقي مكان الإدخال أو مكان التحقق في السيرفر')
else if (checkAt > insertAt) problems.push('التحقق من المبلغ بعد الإدخال، مش قبله')

if (!/UPDATE obligations SET paid = 1 WHERE id = \?/.test(php)) {
  problems.push('المستحق ما بيتعلّمش مدفوع لما الدفعات تغطيه')
}
if (!/obligations\/\$\{id\}\/unpay/.test(readFileSync(new URL('../src/lib/api.js', import.meta.url), 'utf8'))) {
  problems.push('مفيش طريق للتراجع عن السداد')
}

if (/settleObligation\(/.test(screen)) problems.push('شاشة المستحقات لسه بتعلّم مدفوع من غير شيت')
if (!/payObligation\(/.test(screen)) problems.push('شاشة المستحقات مش بتستخدم السداد بالشيت')
for (const [re, msg] of [
  [/name: 'amount'/, 'شيت السداد مالهوش حقل مبلغ'],
  [/name: 'on'/, 'شيت السداد مالهوش حقل تاريخ'],
  [/name: 'hand'/, 'شيت السداد مالهوش حقل خزنة'],
  [/سجّل الدفع/, 'شيت السداد مالهوش زرار تأكيد'],
]) if (!re.test(screen)) problems.push(msg)

if (problems.length) {
  console.error('\n✗ حارس سداد المستحق فشل:')
  for (const p of problems) console.error('  - ' + p)
  process.exit(1)
}
console.log('✓ حارس سداد المستحق سليم')
