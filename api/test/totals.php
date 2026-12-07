<?php
// Self-check for the cycle arithmetic. Run after seeding:  php api/test/totals.php
require_once __DIR__ . '/../lib2.php';

$pdo = ff_db();
$farmId = ff_farm_id($pdo);
if (!$farmId) { fwrite(STDERR, "مفيش مزرعة. شغّل seed.php الأول\n"); exit(1); }

$st = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? AND status = ? ORDER BY id LIMIT 1');
$st->execute([$farmId, 'closed']);
$cycle = $st->fetch(PDO::FETCH_ASSOC);
if (!$cycle) { fwrite(STDERR, "مفيش دورة مقفولة\n"); exit(1); }

$payload = ff_cycle_payload($cycle);
$t = $payload['totals'];

$expected = [
    'cost' => 411380, 'revenue' => 458000, 'profit' => 46620,
    'kgSold' => 7200, 'costPerKg' => 57.14, 'avgPrice' => 63.61, 'fcr' => 1.5,
    'diedCount' => 900, 'disasterCost' => 16080,
];

$fails = [];
foreach ($expected as $k => $want) {
    $got = $t[$k];
    if (abs((float)$got - (float)$want) > 0.01) $fails[] = "$k: متوقع $want وطلع $got";
}

$inc = ff_incidents($pdo, $farmId);
$incTotal = array_sum(array_column($inc, 'value'));
if (abs($incTotal - $t['disasterCost']) > 0.01) {
    $fails[] = "الكوارث ($incTotal) مش مساوية لقيمة الخسارة في التكلفة ({$t['disasterCost']})";
}

foreach (['receivables', 'payables'] as $side) {
    foreach (ff_dues($pdo, $farmId, $side) as $row) {
        if ($row['days'] !== null && $row['days'] >= 0 && $row['status'] === 'late') {
            $fails[] = "$side: {$row['who']} مستحق بعد {$row['days']} يوم ومعلّم متأخر";
        }
    }
}

// A ratio with nothing under it must be unknown, never zero.
$st2 = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? AND status = ? ORDER BY id LIMIT 1');
$st2->execute([$farmId, 'running']);
$runCycle = $st2->fetch(PDO::FETCH_ASSOC);
if ($runCycle) {
    $rt = ff_cycle_payload($runCycle)['totals'];
    if ($rt['kgSold'] <= 0) {
        if ($rt['costPerKg'] === 0 || $rt['costPerKg'] === null) $fails[] = 'الدورة الشغالة: تكلفة الكيلو صفر أو ناقصة وفي الحوض سمك';
        if (($rt['costPerKgBasis'] ?? '') !== 'pond') $fails[] = 'الدورة الشغالة: تكلفة الكيلو مش محسوبة على كيلو الحوض';
        if ($rt['avgPrice'] !== null) $fails[] = 'الدورة الشغالة: متوسط سعر بيع من غير مبيعات';
        if ($rt['fcr'] !== null) $fails[] = 'الدورة الشغالة: معامل تحويل من غير مبيعات';
        $want = $rt['inPondKg'] > 0 ? round($rt['cost'] / $rt['inPondKg'], 2) : null;
        if ($want !== null && abs((float)$rt['costPerKg'] - (float)$want) > 0.01) $fails[] = 'الدورة الشغالة: تكلفة الكيلو مش التكلفة ÷ كيلو الحوض';
    }
}

$be = ff_break_even($t);
if (abs($be['costPerKg'] - $t['costPerKg']) > 0.01) $fails[] = 'نقطة التعادل مش متسقة مع تكلفة الكيلو';
if (abs(($be['fixed'] + $be['variable']) - $t['cost']) > 0.01) $fails[] = 'الثابت + المتغير مش مساوي للتكلفة';

if ($fails) {
    echo "فشل:\n - " . implode("\n - ", $fails) . "\n";
    exit(1);
}
echo "تمام: كل أرقام الدورة زي المتوقع (" . count($expected) . " فحص) + الكوارث + المديونيات + التعادل\n";
