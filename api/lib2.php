<?php
// كل رفعة بتحفظ نسخة من الملف الشغال على السيرفر في rollback/ قبل ما تكتب فوقه،
// لأن مفيش php على الجهاز اللي بيرفع: غلطة syntax واحدة في ملف زي ده بتوقف التطبيق كله.
// الرجوع: python3 deploy_site.py --restore /htdocs/api/lib2.php
// Additions for the full system: machines and diesel, incidents, receivables and payables,
// break-even, partner settlement. The cycle arithmetic stays in lib.php::ff_totals().
require_once __DIR__ . '/lib.php';

// المزرعة الشغالة: المختارة على الجلسة، وإلا أول مزرعة (نفس السلوك القديم لمزرعة واحدة)
function ff_farm_id(PDO $pdo): int {
    $t = ff_token_from_request();
    if ($t) {
        try {
            $st = $pdo->prepare('SELECT farm_id FROM sessions WHERE token = ?');
            $st->execute([$t]);
            $fid = (int)($st->fetchColumn() ?: 0);
            if ($fid) {
                $ck = $pdo->prepare('SELECT id FROM farms WHERE id = ?');
                $ck->execute([$fid]);
                if ($ck->fetchColumn()) return $fid;
            }
        } catch (Throwable $e) { /* العمود لسه بيتعمل */ }
    }
    $f = $pdo->query('SELECT id FROM farms ORDER BY id LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    return $f ? (int)$f['id'] : 0;
}

// متوسط وزن السمكة اللي بيتحسب عليه عدد السمك في الحوض: آخر عينة، وإلا وزن وقت التسكين.
function ff_avg_weight_g(PDO $pdo, int $cycleId): float {
    $st = $pdo->prepare('SELECT last_sample_weight_g, stocked_avg_g FROM cycles WHERE id = ?');
    $st->execute([$cycleId]);
    $r = $st->fetch(PDO::FETCH_ASSOC);
    if (!$r) return 0.0;
    $s = (float)($r['last_sample_weight_g'] ?? 0);
    if ($s > 0) return $s;
    return (float)($r['stocked_avg_g'] ?? 0);
}

// البيعة سمك خارج من الحوض: الكيلو المبيع بيتحوّل عدد سمك بمتوسط الوزن.
// من غير متوسط وزن معروف مفيش عدد — والعدد الغلط بيخلي الحوض يقول سمك مش موجود،
// أو يفضل فيه سمك اتباع. بنوقف ونطلب عينة وزن بدل ما نخمّن.
function ff_sold_fish_count(PDO $pdo, int $cycleId, float $kg, int $given = 0, float $avgG = 0): int {
    if ($given > 0) return $given;
    if ($kg <= 0) return 0;
    // لو الوزن اتكتب في نفس الشاشة، بنسجله عينة على الدورة: هو وزن سمكة فعلي،
    // ومن غيره الحوض مش عارف كام كيلو فيه.
    if ($avgG > 0) ff_record_sample($pdo, $cycleId, $avgG, 'وزن اتكتب مع البيعة');
    $avg = $avgG > 0 ? $avgG : ff_avg_weight_g($pdo, $cycleId);
    if ($avg <= 0) {
        ff_fail('البيعة بتشيل سمك من الحوض، ومتوسط الوزن لسه مش معروف. اكتب متوسط وزن السمكة بالجرام في الخانة اللي في الشاشة، وبعدها البيعة تتسجل بعددها.', 409);
    }
    return (int)round($kg * 1000 / $avg);
}

// وزن سمكة اتكتب في شاشة البيعة أو الطلعة: بيتسجل عينة، عشان يبقى هو المرجع
// لعدد السمك في الحوض وتكلفة الكيلو، مش رقم بيتحسب في مكان ويفضل غايب في مكان تاني.
function ff_record_sample(PDO $pdo, int $cycleId, float $avgG, ?string $note = null): void {
    if ($avgG <= 0 || $cycleId <= 0) return;
    $st = $pdo->prepare('SELECT pond_id FROM cycles WHERE id = ?');
    $st->execute([$cycleId]);
    $pondId = $st->fetchColumn();
    $pdo->prepare('INSERT INTO samples (cycle_id, pond_id, sample_date, avg_g, fish_count, note, created_at, user_id) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$cycleId, $pondId === false || $pondId === null ? null : (int)$pondId, ff_today(), round($avgG, 1), 0, $note, ff_now(), function_exists('ff_uid') ? ff_uid() : null]);
    if (function_exists('ff_samples_sync')) ff_samples_sync($pdo, $cycleId);
}

// كل تغيير في وصل الأحواض بيتسجل: أنهي حوض، من كام لكام، مين، وامتى.
// من غير السجل ده أي وصل غلط بيبقى بلا مصدر، ومحدش يقدر يعرف مين كتبه.
function ff_chain_log(PDO $pdo, int $farmId, int $pondId, int $old, int $new): void {
    try {
        $pdo->prepare('INSERT INTO pond_chain_log (farm_id, pond_id, old_flag, new_flag, user_id, created_at) VALUES (?,?,?,?,?,?)')
            ->execute([$farmId, $pondId, $old, $new, function_exists('ff_uid') ? ff_uid() : null, gmdate('c')]);
    } catch (Throwable $e) { /* السجل مش حرج للمستخدم */ }
}

// اللي هيتمسح مع المزرعة، بالأرقام: الشاشة بتعرضهم قبل ما يتأكد، مش تحذير عام
function ff_farm_counts(PDO $pdo, int $farmId): array {
    $q = function (string $sql, array $args) use ($pdo): int {
        $st = $pdo->prepare($sql);
        $st->execute($args);
        return (int)$st->fetchColumn();
    };
    $cy = 'SELECT id FROM cycles WHERE farm_id = ?';
    $en = 'SELECT id FROM entries WHERE cycle_id IN (' . $cy . ')';
    return [
        'ponds' => $q('SELECT COUNT(*) FROM ponds WHERE farm_id = ?', [$farmId]),
        'cycles' => $q('SELECT COUNT(*) FROM cycles WHERE farm_id = ?', [$farmId]),
        'entries' => $q('SELECT COUNT(*) FROM entries WHERE cycle_id IN (' . $cy . ')', [$farmId]),
        'sales' => $q("SELECT COUNT(*) FROM entries WHERE kind = 'sale' AND cycle_id IN (" . $cy . ')', [$farmId]),
        'photos' => $q('SELECT COUNT(*) FROM entry_photos WHERE entry_id IN (' . $en . ')', [$farmId]),
        'partnerMoves' => $q('SELECT COUNT(*) FROM partner_ledger WHERE farm_id = ?', [$farmId]),
        'partnerPeriods' => $q('SELECT COUNT(*) FROM partner_periods WHERE farm_id = ?', [$farmId]),
        'workers' => $q('SELECT COUNT(*) FROM workers WHERE farm_id = ?', [$farmId]),
        'machines' => $q('SELECT COUNT(*) FROM machines WHERE farm_id = ?', [$farmId]),
        'feedMoves' => $q('SELECT COUNT(*) FROM feed_moves WHERE farm_id = ?', [$farmId]),
        'dues' => $q('SELECT COUNT(*) FROM receivables WHERE farm_id = ?', [$farmId]) + $q('SELECT COUNT(*) FROM payables WHERE farm_id = ?', [$farmId]),
        'samples' => $q('SELECT COUNT(*) FROM samples WHERE cycle_id IN (' . $cy . ')', [$farmId]),
        'treatments' => $q('SELECT COUNT(*) FROM treatments WHERE farm_id = ?', [$farmId]),
        'lots' => $q('SELECT COUNT(*) FROM stocking_lots WHERE farm_id = ?', [$farmId]),
        'transfers' => $q('SELECT COUNT(*) FROM pond_transfers WHERE farm_id = ?', [$farmId]),
        'harvests' => $q('SELECT COUNT(*) FROM harvests WHERE farm_id = ?', [$farmId]),
        'payments' => $q('SELECT COUNT(*) FROM payments WHERE farm_id = ?', [$farmId]),
        'suppliers' => $q('SELECT COUNT(*) FROM suppliers WHERE farm_id = ?', [$farmId]),
        'handovers' => $q('SELECT COUNT(*) FROM handovers WHERE farm_id = ?', [$farmId]),
        'incidents' => $q('SELECT COUNT(*) FROM incidents WHERE farm_id = ?', [$farmId]),
        'obligations' => $q('SELECT COUNT(*) FROM obligations WHERE farm_id = ?', [$farmId]),
        'waterReadings' => $q('SELECT COUNT(*) FROM water_readings WHERE farm_id = ?', [$farmId]),
        'fuelLogs' => $q('SELECT COUNT(*) FROM fuel_logs WHERE machine_id IN (SELECT id FROM machines WHERE farm_id = ?)', [$farmId]),
        'services' => $q('SELECT COUNT(*) FROM services WHERE machine_id IN (SELECT id FROM machines WHERE farm_id = ?)', [$farmId]),
        'powerCuts' => $q('SELECT COUNT(*) FROM power_cuts WHERE farm_id = ?', [$farmId]),
        'settlements' => $q('SELECT COUNT(*) FROM settlements WHERE cycle_id IN (' . $cy . ') OR partner_id IN (SELECT id FROM partners WHERE farm_id = ?)', [$farmId, $farmId]),
        'partners' => $q('SELECT COUNT(*) FROM partners WHERE farm_id = ?', [$farmId]),
    ];
}

// مسح مزرعة بكل اللي فيها. بيرجّع عدد ملفات الصور اللي اتشالت من الديسك.
function ff_farm_purge(PDO $pdo, int $farmId): int {
    $dir = dirname(__DIR__) . '/uploads';
    $st = $pdo->prepare('SELECT p.filename, p.thumb FROM entry_photos p WHERE p.entry_id IN (SELECT e.id FROM entries e WHERE e.cycle_id IN (SELECT c.id FROM cycles c WHERE c.farm_id = ?))');
    $st->execute([$farmId]);
    $photos = $st->fetchAll(PDO::FETCH_ASSOC);
    $removed = 0;
    foreach ($photos as $ph) {
        if (@unlink($dir . '/' . $ph['filename'])) $removed++;
        if (!empty($ph['thumb']) && @unlink($dir . '/' . $ph['thumb'])) $removed++;
    }
    $cy = 'IN (SELECT id FROM cycles WHERE farm_id = ?)';
    $en = 'IN (SELECT id FROM entries WHERE cycle_id IN (SELECT id FROM cycles WHERE farm_id = ?))';
    $steps = [
        ['DELETE FROM entry_photos WHERE entry_id ' . $en, [$farmId]],
        ['DELETE FROM sale_boxes WHERE entry_id ' . $en, [$farmId]],
        ['DELETE FROM entries WHERE cycle_id ' . $cy, [$farmId]],
        ['DELETE FROM samples WHERE cycle_id ' . $cy, [$farmId]],
        ['DELETE FROM water_readings WHERE farm_id = ?', [$farmId]],
        // نقل السمك بين الأحواض
        ['DELETE FROM pond_transfers WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM fuel_logs WHERE machine_id IN (SELECT id FROM machines WHERE farm_id = ?)', [$farmId]],
        ['DELETE FROM services WHERE machine_id IN (SELECT id FROM machines WHERE farm_id = ?)', [$farmId]],
        ['DELETE FROM settlements WHERE cycle_id ' . $cy . ' OR partner_id IN (SELECT id FROM partners WHERE farm_id = ?)', [$farmId, $farmId]],
        ['DELETE FROM machines WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM treatments WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM harvest_lines WHERE truck_id IN (SELECT id FROM harvest_trucks WHERE harvest_id IN (SELECT id FROM harvests WHERE farm_id = ?))', [$farmId]],
        ['DELETE FROM harvest_trucks WHERE harvest_id IN (SELECT id FROM harvests WHERE farm_id = ?)', [$farmId]],
        ['DELETE FROM harvests WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM payments WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM suppliers WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM handovers WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM grades WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM stocking_lots WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM incidents WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM receivables WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM payables WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM feed_moves WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM power_cuts WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM workers WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM partner_ledger WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM partner_periods WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM partners WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM fish_types WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM obligations WHERE farm_id = ?', [$farmId]],
        // القوايم والتحضير والمنوابات مربوطة بالمزرعة كمان: من غيرهم بيفضلوا معلقين بعد المسح
        ['DELETE FROM farm_lists WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM pond_dryings WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM pond_fills WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM water_turns WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM pond_chain_log WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM ponds WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM cycles WHERE farm_id = ?', [$farmId]],
        ['DELETE FROM farms WHERE id = ?', [$farmId]],
    ];
    foreach ($steps as [$sql, $args]) {
        $pdo->prepare($sql)->execute($args);
    }
    return $removed;
}

// صف المزرعة الشغالة كامل، من مكان واحد
function ff_farm_row(PDO $pdo): ?array {
    $fid = ff_farm_id($pdo);
    if (!$fid) return null;
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$fid]);
    $f = $st->fetch(PDO::FETCH_ASSOC);
    return $f ?: null;
}

// المتوصلين مع بعض جسم مية واحد: كل حوض بيقول «مفتوح مع اللي بعده؟»،
// والمتوصلين ورا بعض بيكوّنوا مجموعة واحدة، ومفتاحها أول حوض فيها.
function ff_chains_from_rows(array $rows): array {
    $chains = []; $cur = null; $n = count($rows);
    foreach ($rows as $i => $p) {
        if ($cur === null) $cur = ['key' => (int)$p['id'], 'ids' => [], 'names' => []];
        $cur['ids'][] = (int)$p['id'];
        $cur['names'][] = (string)$p['name'];
        $linked = ((int)($p['open_next'] ?? 0) === 1) && ($i + 1 < $n);
        if (!$linked) { $chains[$cur['key']] = $cur; $cur = null; }
    }
    $map = [];
    foreach ($chains as $key => $c) {
        foreach ($c['ids'] as $pid) {
            $map[$pid] = ['key' => (int)$key, 'ids' => $c['ids'], 'names' => $c['names'], 'size' => count($c['ids'])];
        }
    }
    return ['chains' => $chains, 'ponds' => $map];
}

function ff_pond_chains(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT id, name, open_next FROM ponds WHERE farm_id = ? ORDER BY id');
    $st->execute([$farmId]);
    return ff_chains_from_rows($st->fetchAll(PDO::FETCH_ASSOC));
}

// الوضع اللي بيبان من الأحواض نفسها: كلها لوحدها، كلها مفتوحة على بعضها، ولا مختلط
function ff_pond_mode_of(array $chains, int $pondCount): string {
    if ($pondCount <= 1) return 'separate';
    if (count($chains) === 1) return 'open';
    foreach ($chains as $c) { if (count($c['ids']) > 1) return 'mixed'; }
    return 'separate';
}

// الدورة اللي بيتحاسب عليها الحوض: دورته هو لوحده، أو دورة المجموعة اللي هو متوصل معاها.
// $status = null معناها آخر دورة أي كانت حالتها.
function ff_unit_cycle(PDO $pdo, int $farmId, int $pondId, ?string $status = 'running'): ?array {
    $chains = ff_pond_chains($pdo, $farmId);
    $info = $chains['ponds'][$pondId] ?? null;
    if ($info && $info['size'] > 1) { $col = 'group_key'; $key = (int)$info['key']; }
    else { $col = 'pond_id'; $key = $pondId; }
    $sql = "SELECT * FROM cycles WHERE farm_id = ? AND $col = ?";
    $args = [$farmId, $key];
    if ($status !== null) { $sql .= " AND status = ?"; $args[] = ($status === 'closed' ? 'closed' : 'running'); }
    $sql .= ' ORDER BY id DESC LIMIT 1';
    $st = $pdo->prepare($sql);
    $st->execute($args);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function ff_days_left(?string $date): ?int {
    if (!$date) return null;
    $d = strtotime($date . ' 00:00:00');
    if ($d === false) return null;
    return (int)floor(($d - strtotime(ff_today() . ' 00:00:00')) / 86400);
}

function ff_due_status(?int $days): string {
    if ($days === null) return 'ok';
    if ($days < 0) return 'late';
    if ($days <= 21) return 'soon';
    return 'ok';
}

function ff_machines(PDO $pdo, int $farmId): array {
    $ms = $pdo->prepare('SELECT * FROM machines WHERE farm_id = ? ORDER BY id');
    $ms->execute([$farmId]);
    $out = [];
    foreach ($ms->fetchAll(PDO::FETCH_ASSOC) as $m) {
        $st = $pdo->prepare('SELECT COALESCE(SUM(liters),0) AS liters, COALESCE(SUM(amount),0) AS cost, COALESCE(SUM(hours),0) AS hours FROM fuel_logs WHERE machine_id = ?');
        $st->execute([$m['id']]);
        $fuel = $st->fetch(PDO::FETCH_ASSOC) ?: ['liters' => 0, 'cost' => 0, 'hours' => 0];
        $st = $pdo->prepare('SELECT * FROM services WHERE machine_id = ? ORDER BY entry_date DESC, id DESC LIMIT 1');
        $st->execute([$m['id']]);
        $last = $st->fetch(PDO::FETCH_ASSOC) ?: null;
        $hours = (float)$m['hours'] + (float)$fuel['hours'];
        $liters = (float)$fuel['liters'];
        $next = $last['next_due'] ?? null;
        $days = ff_days_left($next);
        $out[] = [
            'id' => (int)$m['id'],
            'name' => $m['name'],
            'pond_id' => $m['pond_id'] !== null ? (int)$m['pond_id'] : null,
            'hp' => (float)$m['hp'],
            'kind' => $m['kind'],
            'hours' => round($hours, 1),
            // الساعات اللي كانت على الموتور قبل ما يتسجل أي تعبئة. الشيت بيعدّل دي بس،
            // عشان ساعات التعبئات ما تتضافش مرتين لما تعدّل الموتور.
            'baseHours' => round((float)$m['hours'], 1),
            'liters' => round($liters, 1),
            'cost' => round((float)$fuel['cost'], 2),
            'perHour' => $hours > 0 ? round($liters / $hours, 1) : null,
            'lastService' => $last['entry_date'] ?? null,
            'nextService' => $next,
            'daysLeft' => $days,
            'status' => $days === null ? 'ok' : ($days < 0 ? 'late' : ($days <= 14 ? 'soon' : 'ok')),
        ];
    }
    return $out;
}

// Break-even on a finished cycle: fixed cost divided by the margin per kilo.
function ff_break_even(array $totals, ?float $profitTarget = null): array {
    $cost = (float)$totals['cost'];
    $kg = (float)$totals['kgSold'];
    $revenue = (float)$totals['revenue'];
    $fixedCats = ['إيجار', 'رخصة', 'قسط', 'تأمين', 'إهلاك'];
    $fixed = 0.0;
    $variable = 0.0;
    foreach ($totals['byCategory'] as $c) {
        if (in_array($c['category'], $fixedCats, true)) $fixed += (float)$c['amount'];
        else $variable += (float)$c['amount'];
    }
    // No sales means no per-kilo story yet: every ratio below stays null, not zero.
    $price = $kg > 0 ? $revenue / $kg : null;
    $costPerKg = $kg > 0 ? $cost / $kg : null;
    // التعادل معناه: كام كيلو أبيع بسعر النهاردة عشان أغطي اللي اتصرف فعلاً.
    // العلف والإصبعية والعمالة مصاريف اتصرفت بالفعل، مش نسبة من كل كيلو،
    // فالقسمة على هامش الكيلو بتطلع رقم متفائل بيفتح التعادل بدري.
    $beKg = ($price !== null && $price > 0) ? $cost / $price : null;
    $margin = ($price !== null && $costPerKg !== null) ? $price - $costPerKg : null;
    $scenarios = [];
    if ($price !== null && $costPerKg !== null) {
        foreach ([$price - 5, $price, $price + 5] as $p) {
            $scenarios[] = ['price' => round($p, 1), 'profit' => round(($p - $costPerKg) * $kg, 0)];
        }
    }
    // هدف الربح مالوش رقم مخترع: بيجي من إعداد المزرعة، ولو مش محدد مفيش سطر هدف
    $target = ($profitTarget !== null && $profitTarget > 0) ? (float)$profitTarget : null;
    // سيناريو سعر الطن: التعادل لو الطن بقى أغلى أو أرخص من اللي اتدفع فعلاً.
    // نفس كمية العلف اللي الدورة أكلتها، والفرق بيتزود على التكلفة.
    $feedKg = (float)($totals['feedTotalKg'] ?? 0);
    $perTon = $totals['feedPerTon'] ?? null;
    $feedScenarios = [];
    if ($feedKg > 0 && $perTon !== null && (float)$perTon > 0 && $kg > 0) {
        foreach ([-20, -10, 10, 20] as $pct) {
            $newTon = (float)$perTon * (1 + $pct / 100);
            $delta = $feedKg * ($newTon - (float)$perTon) / 1000;
            $feedScenarios[] = [
                'pct' => $pct,
                'perTon' => (int)round($newTon),
                'breakEvenPerKg' => round(($cost + $delta) / $kg, 2),
                // الفرق في التعادل حقيقي حتى لو التكلفة نفسها ناقصة: مش بيتغير مع الناقص
                'deltaPerKg' => round($delta / $kg, 2),
                'deltaCost' => (int)round($delta),
            ];
        }
    }
    return [
        'costPerKg' => $costPerKg !== null ? round($costPerKg, 2) : null,
        'price' => $price !== null ? round($price, 2) : null,
        'kgSold' => round($kg, 0),
        'cost' => round($cost, 2),
        'fixed' => round($fixed, 2),
        'variable' => round($variable, 2),
        'breakEvenKg' => $beKg !== null ? round($beKg, 0) : null,
        'breakEvenNote' => 'التكلفة اللي اتصرفت ÷ سعر الكيلو',
        'remainingKg' => $beKg !== null ? max(0, (int)round($beKg - $kg)) : null,
        'marginPerKg' => $margin !== null ? round($margin, 2) : null,
        'scenarios' => $scenarios,
        'forTarget' => ($target !== null && $target > 0 && $costPerKg !== null && $kg > 0)
            ? ['target' => $target, 'price' => round($costPerKg + $target / $kg, 1)] : null,
        // هامش الأمان: آخر سعر باع بيه فعلاً ناقص التعادل. موجب يعني بيكسب على الكيلو
        'lastSalePrice' => $totals['lastSalePrice'] ?? null,
        'lastSaleDate' => $totals['lastSaleDate'] ?? null,
        'safetyPerKg' => (($totals['lastSalePrice'] ?? null) !== null && $costPerKg !== null)
            ? round((float)$totals['lastSalePrice'] - $costPerKg, 2) : null,
        'safetyPct' => (($totals['lastSalePrice'] ?? null) !== null && $costPerKg !== null && $costPerKg > 0)
            ? round(((float)$totals['lastSalePrice'] - $costPerKg) / $costPerKg * 100, 0) : null,
        // اكتمال التكلفة: الشاشة مش بتطبع تعادل ولا هامش قبل ما دي تبقى true
        'complete' => (bool)($totals['complete'] ?? false),
        'missing' => $totals['missing'] ?? [],
        'fryCost' => $totals['fryCost'] ?? null,
        'feedCost' => $totals['feedCost'] ?? null,
        'otherCost' => $totals['otherCost'] ?? null,
        'feedSharePct' => $totals['feedSharePct'] ?? null,
        // سيناريو سعر الطن على نفس كمية العلف اللي الدورة أكلتها
        'feedPerTon' => $totals['feedPerTon'] ?? null,
        'feedTotalKg' => $totals['feedTotalKg'] ?? null,
        'feedScenarios' => $feedScenarios,
    ];
}

// هدف الربح بيجي من إعداد المزرعة. مفيش رقم افتراضي: لو مش محدد يبقى null
// والشاشة ما تعرضش سطر هدف مخترع.
function ff_profit_target(PDO $pdo, int $farmId): ?float {
    try {
        $st = $pdo->prepare('SELECT profit_target FROM farms WHERE id = ?');
        $st->execute([$farmId]);
        $v = $st->fetchColumn();
        return ($v === false || $v === null || $v === '') ? null : (float)$v;
    } catch (Throwable $e) { return null; }
}

// التعادل على الدورة الشغالة: اللي اتصرف لحد دلوقتي ÷ الكيلو اللي في الحوض.
// ده مش نفس تعادل الدورة المقفولة: مفيش مبيعات لسه، فالمقام هو السمك اللي عايش.
function ff_break_even_running(array $totals): ?array {
    $cost = (float)($totals['cost'] ?? 0);
    $pondKg = $totals['inPondKg'] ?? null;
    $known = !empty($totals['inPondKgKnown']);
    if ($cost <= 0 || $pondKg === null || !$known || (float)$pondKg <= 0) return null;
    $perKg = round($cost / (float)$pondKg, 2);
    return [
        'cost' => round($cost, 2),
        'inPondKg' => round((float)$pondKg, 0),
        'costPerKg' => $perKg,
        'basis' => 'pond',
        'note' => 'اللي اتصرف لحد دلوقتي ÷ الكيلو اللي في الحوض',
        // سعر البيع اللي يغطي المصروف على الكيلو ده، لو حصّله النهاردة
        'complete' => (bool)($totals['complete'] ?? false),
        'missing' => $totals['missing'] ?? [],
    ];
}

// متوسط الوزن على الدورة بيتحدّث من آخر عينة مسجّلة، ولو مفيش عينات بيتشال
// عشان الشاشة ما تفضلش بتقرأ رقم عينة اتمسحت.
function ff_samples_sync(PDO $pdo, int $cycleId): void {
    $st = $pdo->prepare('SELECT sample_date, avg_g FROM samples WHERE cycle_id = ? ORDER BY sample_date DESC, id DESC LIMIT 1');
    $st->execute([$cycleId]);
    $last = $st->fetch(PDO::FETCH_ASSOC) ?: null;
    // لو مفيش عينات خالص ما نمسحش المتوسط اللي على الدورة:
    // الدورة اللي جاية من قبل السجل ده عندها متوسط مسجّل ومحسوب عليه شغل
    if (!$last) return;
    $pdo->prepare('UPDATE cycles SET last_sample_weight_g = ?, last_sample_date = ? WHERE id = ?')
        ->execute([(float)$last['avg_g'], $last['sample_date'], $cycleId]);
}

// فيه شريك ولا لأ إعداد على المزرعة. نصيب الشريك بيتقفل على الدورة لحظة التقفيل،
// فدورة قفلت من غير شريك ما بتورّثش نصيب لو اتضاف شريك بعدها.
function ff_partner_setting(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT has_partner FROM farms WHERE id = ?');
    $st->execute([$farmId]);
    $has = (int)($st->fetchColumn() ?: 0) === 1;
    $st = $pdo->prepare('SELECT * FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
    $st->execute([$farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC) ?: null;
    return [
        'hasPartner' => $has,
        'name' => $p['name'] ?? null,
        'share' => $p ? (float)$p['share_pct'] : 0.0,
    ];
}

function ff_partner(PDO $pdo, int $farmId, ?array $closed): ?array {
    $setting = ff_partner_setting($pdo, $farmId);
    $st = $pdo->prepare('SELECT * FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
    $st->execute([$farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC) ?: null;
    $snapshot = $closed['cycle']['partner_pct'] ?? null;
    // الدورة قفلت ومعاها نصيب شريك مسجّل: يتحسب بنصيبه وقتها
    if ($snapshot !== null) {
        $share = (float)$snapshot;
        if ($share <= 0) return null;
    } elseif ($setting['hasPartner'] && $p) {
        $share = (float)$p['share_pct'];
    } else {
        return null;
    }
    $profit = $closed ? (float)$closed['totals']['profit'] : 0.0;
    $advances = 0.0;
    if ($closed) {
        $st = $pdo->prepare('SELECT COALESCE(SUM(advances),0) AS a FROM settlements WHERE partner_id = ? AND cycle_id = ?');
        $st->execute([$p ? $p['id'] : 0, $closed['cycle']['id']]);
        $advances = (float)($st->fetch(PDO::FETCH_ASSOC)['a'] ?? 0);
    }
    $his = round($profit * $share / 100, 2);
    // دفتر الشريك: نصيبه من كل دورة قفلت (بنسبة الدورة وقتها)، وزايد اللي حطّه،
    // ناقص اللي خده. الرصيد الموجب يعني المزرعة مدينة له.
    $partnerId = $p ? (int)$p['id'] : 0;
    $shareAll = 0.0;
    $cs = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? AND status = ? ORDER BY id');
    $cs->execute([$farmId, 'closed']);
    foreach ($cs->fetchAll(PDO::FETCH_ASSOC) as $cc) {
        $pct = $cc['partner_pct'] !== null ? (float)$cc['partner_pct'] : ($setting['hasPartner'] ? (float)$setting['share'] : 0.0);
        if ($pct <= 0) continue;
        $cp = ff_cycle_payload($cc);
        $shareAll += (float)$cp['totals']['profit'] * $pct / 100;
    }
    // الفترات الأول: الحركة اللي جوّه فترة موقّعة وما اترجعتش تبقى مقفولة
    $periods = [];
    $closedPeriods = [];
    if ($partnerId) {
        $ps = $pdo->prepare('SELECT pp.*, u.display_name AS reversed_name FROM partner_periods pp LEFT JOIN users u ON u.id = pp.reversed_by WHERE pp.farm_id = ? ORDER BY pp.to_date ASC, pp.id ASC');
        $ps->execute([$farmId]);
        foreach ($ps->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $isReversed = !empty($row['reversed_at']);
            if (!$isReversed) $closedPeriods[(int)$row['id']] = true;
            $periods[] = [
                'id' => (int)$row['id'],
                'from' => $row['from_date'],
                'to' => $row['to_date'],
                'cash' => round((float)$row['cash'], 2),
                'inkind' => round((float)$row['inkind'], 2),
                'withdraw' => round((float)$row['withdraw'], 2),
                'share' => round((float)$row['share'], 2),
                'balance' => round((float)$row['balance'], 2),
                'signedBy' => $row['signed_by'],
                'signedAt' => $row['signed_at'],
                'note' => $row['note'],
                'reversedAt' => $row['reversed_at'],
                'reversedBy' => $row['reversed_name'] ?: null,
                'reverseReason' => $row['reverse_reason'],
            ];
        }
    }

    $ledger = [];
    $cash = 0.0; $inkind = 0.0; $withdrawn = 0.0;
    if ($partnerId) {
        $ls = $pdo->prepare('SELECT * FROM partner_ledger WHERE farm_id = ? ORDER BY entry_date ASC, id ASC');
        $ls->execute([$farmId]);
        foreach ($ls->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $amt = (float)$row['amount'];
            if ($row['kind'] === 'cash') $cash += $amt;
            elseif ($row['kind'] === 'inkind') $inkind += $amt;
            elseif ($row['kind'] === 'withdraw') $withdrawn += $amt;
            $ledger[] = [
                'id' => (int)$row['id'],
                'kind' => $row['kind'],
                'amount' => round($amt, 2),
                'item' => $row['item'],
                'date' => $row['entry_date'],
                'note' => $row['note'],
                'periodId' => $row['period_id'] !== null ? (int)$row['period_id'] : null,
                'locked' => $row['period_id'] !== null && isset($closedPeriods[(int)$row['period_id']]),
            ];
        }
    }
    $balance = round($shareAll + $cash + $inkind - $withdrawn - $advances, 2);
    return [
        'id' => $partnerId,
        'name' => $p['name'] ?? ($setting['name'] ?? 'الشريك'),
        'share' => $share,
        'profit' => round($profit, 2),
        'his' => $his,
        'mine' => round($profit - $his, 2),
        'advances' => round($advances, 2),
        'settle' => round($his - $advances, 2),
        'shareAll' => round($shareAll, 2),
        'cash' => round($cash, 2),
        'inkind' => round($inkind, 2),
        'withdrawn' => round($withdrawn, 2),
        'balance' => $balance,
        'ledger' => $ledger,
        'periods' => $periods,
    ];
}

function ff_dues(PDO $pdo, int $farmId, string $table): array {
    $st = $pdo->prepare("SELECT * FROM $table WHERE farm_id = ? ORDER BY (due_date IS NULL), due_date");
    $st->execute([$farmId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $days = ff_days_left($r['due_date']);
        $out[] = [
            'id' => (int)$r['id'],
            'who' => $r['who'],
            // amount = اللي فاضل (ده اللي الشاشات بتقراه)، وtotal/paid أصل الحساب
            'amount' => round((float)$r['amount'] - (float)$r['paid_amount'], 2),
            'total' => round((float)$r['amount'], 2),
            'paid' => round((float)$r['paid_amount'], 2),
            'entryId' => !empty($r['entry_id']) ? (int)$r['entry_id'] : null,
            'cycleId' => !empty($r['cycle_id']) ? (int)$r['cycle_id'] : null,
            'due' => $r['due_date'],
            'days' => $days,
            'status' => ff_due_status($days),
            'note' => $r['note'],
        ];
    }
    return $out;
}

function ff_incidents(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM incidents WHERE farm_id = ? ORDER BY entry_date DESC, id DESC');
    $st->execute([$farmId]);
    $names = [];
    $ws = $pdo->prepare('SELECT id, name FROM workers WHERE farm_id = ?');
    $ws->execute([$farmId]);
    foreach ($ws->fetchAll(PDO::FETCH_ASSOC) as $w) $names[(int)$w['id']] = (string)$w['name'];
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $i) {
        $wid = !empty($i['worker_id']) ? (int)$i['worker_id'] : null;
        $out[] = [
            'id' => (int)$i['id'],
            'date' => $i['entry_date'],
            'title' => $i['title'],
            'cause' => $i['kind'],
            'value' => round((float)$i['value'], 2),
            'detail' => $i['detail'],
            'workerId' => $wid,
            'worker' => $wid ? ($names[$wid] ?? 'عامل متمسح') : null,
            'hasEntry' => !empty($i['entry_id']),
        ];
    }
    return $out;
}

// العمال: اسم ومرتب شهري، وكل دفعة بتتسجل حركة مصروف باسم العامل،
// فالمدفوع بيتخصم من الدورة زي أي مصروف، والباقي عليه يبان مستحق.
function ff_workers(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM workers WHERE farm_id = ? ORDER BY active DESC, id');
    $st->execute([$farmId]);
    $out = [];
    $today = new DateTimeImmutable(ff_today());
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $w) {
        $wid = (int)$w['id'];
        $ps = $pdo->prepare("SELECT * FROM entries WHERE worker_id = ? AND kind = 'expense' ORDER BY entry_date DESC, id DESC");
        $ps->execute([$wid]);
        $payments = [];
        $paid = 0.0;
        foreach ($ps->fetchAll(PDO::FETCH_ASSOC) as $p) {
            $paid += (float)$p['amount'];
            if (count($payments) < 24) {
                $payments[] = [
                    'id' => (int)$p['id'],
                    'amount' => round((float)$p['amount'], 2),
                    'date' => $p['entry_date'],
                    'note' => $p['note'],
                ];
            }
        }
        // نصيبه من البيع: البيع بيتسجل بنسبة العامل، والنصيب بيتحسب مصروف على الدورة
        $ss = $pdo->prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount),0) AS total,
                COALESCE(SUM(ROUND(amount * worker_pct / 100, 2)),0) AS share
            FROM entries WHERE worker_id = ? AND kind = 'sale' AND worker_pct IS NOT NULL AND worker_pct > 0");
        $ss->execute([$wid]);
        $saleRow = $ss->fetch(PDO::FETCH_ASSOC) ?: ['n' => 0, 'total' => 0, 'share' => 0];
        // الحوادث اللي على اسمه
        $is = $pdo->prepare('SELECT COUNT(*) AS n, COALESCE(SUM(value),0) AS v FROM incidents WHERE farm_id = ? AND worker_id = ?');
        $is->execute([$farmId, $wid]);
        $incRow = $is->fetch(PDO::FETCH_ASSOC) ?: ['n' => 0, 'v' => 0];

        $kind = in_array((string)($w['pay_kind'] ?? ''), ['month', 'day', 'sale_pct'], true) ? (string)$w['pay_kind'] : 'month';
        $rate = round((float)$w['salary'], 2);
        $months = 0;
        if (!empty($w['hired_on'])) {
            try {
                $d = new DateTimeImmutable($w['hired_on']);
                $months = max(0, ($today->format('Y') - $d->format('Y')) * 12 + (int)$today->format('n') - (int)$d->format('n'));
            } catch (Throwable $e) { $months = 0; }
        }
        // المستحق: الشهري بيتحسب من الشهور، وبالنسبة مستحقه هو نصيبه من البيع.
        // باليوم ما ينفعش يتحسب من غير أيام شغل مسجّلة، فبيقول "مش معروف" بدل ما يخمن.
        $accrued = $kind === 'month' ? round($months * $rate, 2) : null;
        $due = null;
        if ($kind === 'month') $due = round($accrued - $paid, 2);
        elseif ($kind === 'sale_pct') $due = round(round((float)$saleRow['share'], 2) - $paid, 2);
        $out[] = [
            'id' => $wid,
            'name' => $w['name'],
            'role' => (string)($w['role'] ?? '') !== '' ? (string)$w['role'] : 'عامل',
            'phone' => (string)($w['phone'] ?? ''),
            'payKind' => $kind,
            'rate' => $rate,
            'salary' => $rate,
            'hiredOn' => $w['hired_on'],
            'active' => (int)$w['active'],
            'months' => $months,
            'accrued' => $accrued,
            'paid' => round($paid, 2),
            'due' => $due,
            'known' => $kind !== 'day',
            'shares' => round((float)$saleRow['share'], 2),
            'salesCount' => (int)$saleRow['n'],
            'salesTotal' => round((float)$saleRow['total'], 2),
            'incidents' => (int)$incRow['n'],
            'incidentValue' => round((float)$incRow['v'], 2),
            'payments' => $payments,
        ];
    }
    return $out;
}

// أنواع السمك بيكتبها هو، مش قايمة ثابتة
// نوع الحوض قايمة من أنواع المزرعة: الاسم اللي مش موجود بيتضاف، والحوض بيتخزن
// بالشكل الموحد «بلطي + بوري»، عشان كل الشاشات تقرا نفس الأنواع.
if (!function_exists('ff_pond_species_in')) {
    function ff_pond_species_in(PDO $pdo, int $farmId, $raw): string {
        $parts = [];
        if (is_array($raw)) {
            foreach ($raw as $x) $parts[] = trim((string)$x);
        } else {
            $txt = trim((string)$raw);
            if ($txt !== '') {
                foreach (preg_split('/\s*\+\s*|\s+و\s*|,|،|\n|\//u', $txt) ?: [] as $x) $parts[] = trim((string)$x);
            }
        }
        $names = [];
        foreach ($parts as $n) {
            if ($n === '' || in_array($n, $names, true)) continue;
            $names[] = $n;
            $chk = $pdo->prepare('SELECT COUNT(*) FROM fish_types WHERE farm_id = ? AND name = ?');
            $chk->execute([$farmId, $n]);
            if ((int)$chk->fetchColumn() === 0) {
                $pdo->prepare('INSERT INTO fish_types (farm_id, name, created_at) VALUES (?,?,?)')->execute([$farmId, $n, ff_now()]);
            }
        }
        return implode(' + ', $names);
    }
}

function ff_fish_types(PDO $pdo, int $farmId): array {
    $defaults = ['بلطي', 'طوبار', 'بوري', 'دنيس', 'لوت (قاروص بحري)', 'قاروص'];
    $st = $pdo->prepare('SELECT COUNT(*) FROM fish_types WHERE farm_id = ?');
    $st->execute([$farmId]);
    if ((int)$st->fetchColumn() === 0) {
        $ins = $pdo->prepare('INSERT INTO fish_types (farm_id, name, created_at) VALUES (?,?,?)');
        foreach ($defaults as $n) $ins->execute([$farmId, $n, ff_now()]);
    }
    $st = $pdo->prepare('SELECT name FROM fish_types WHERE farm_id = ? ORDER BY id');
    $st->execute([$farmId]);
    return $st->fetchAll(PDO::FETCH_COLUMN) ?: $defaults;
}

// قراءات المية: الأكسجين والحرارة والقلوية والأمونيا، وتغيير المية وساعات الهوا.
// الحدود اللي براها بتترفع عليها علامة: دي اللي بتسبق النافق.
function ff_water_ranges(): array {
    return [
        'do_mg' => ['label' => 'الأكسجين', 'unit' => 'ملجم/لتر', 'min' => 4.0, 'max' => 12.0],
        'temp_c' => ['label' => 'الحرارة', 'unit' => '°م', 'min' => 20.0, 'max' => 32.0],
        'ph' => ['label' => 'القلوية', 'unit' => 'pH', 'min' => 6.5, 'max' => 9.0],
        'ammonia' => ['label' => 'الأمونيا', 'unit' => 'ملجم/لتر', 'min' => 0.0, 'max' => 0.5],
    ];
}

// مناوبة المية: هو اللي بيسجّل التاريخ والوقت، والتطبيق بيفكّره بيها ويستقبل رده بضغطة.
// الرد بيتسجل بوقت الضغط نفسه. مناوبة عدّت ومحدش رد عليها تفضل من غير رد (answer = null)،
// ومش بتتحسب وصلت ولا ماوصلتش: التخمين هنا بيحط في سجله حاجة ما حدش قالها.
function ff_water_turns(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM water_turns WHERE farm_id = ? ORDER BY turn_date DESC, from_time DESC, id DESC LIMIT 120');
    $st->execute([$farmId]);
    $names = ff_user_names($pdo);
    $wnames = [];
    $ws = $pdo->prepare('SELECT id, name FROM workers WHERE farm_id = ?');
    $ws->execute([$farmId]);
    foreach ($ws->fetchAll(PDO::FETCH_ASSOC) as $w) $wnames[(int)$w['id']] = $w['name'];
    $counts = [];
    $cs = $pdo->prepare('SELECT turn_id, COUNT(*) AS n FROM water_readings WHERE farm_id = ? AND turn_id IS NOT NULL GROUP BY turn_id');
    $cs->execute([$farmId]);
    foreach ($cs->fetchAll(PDO::FETCH_ASSOC) as $row) $counts[(int)$row['turn_id']] = (int)$row['n'];
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $answer = in_array($r['answer'], ['arrived', 'missed'], true) ? $r['answer'] : null;
        $out[] = [
            'id' => (int)$r['id'],
            'kind' => $r['kind'] === 'none' ? 'none' : 'turn',
            'date' => $r['turn_date'],
            'from' => (string)$r['from_time'],
            'to' => (string)$r['to_time'],
            'source' => (string)$r['source'],
            'note' => $r['note'],
            'answer' => $answer,
            'answeredAt' => $answer ? $r['answered_at'] : null,
            'answeredBy' => ($answer && !empty($r['answered_by'])) ? ($names[(int)$r['answered_by']] ?? null) : null,
            'readings' => $counts[(int)$r['id']] ?? 0,
            'workerId' => !empty($r['worker_id']) ? (int)$r['worker_id'] : null,
            'worker' => !empty($r['worker_id']) ? ($wnames[(int)$r['worker_id']] ?? null) : null,
        ];
    }
    return $out;
}

function ff_water_flags(array $r): array {
    $out = [];
    foreach (ff_water_ranges() as $k => $range) {
        $v = $r[$k];
        if ($v === null || $v === '') continue;
        $v = (float)$v;
        if ($v < $range['min']) $out[] = ['key' => $k, 'label' => $range['label'], 'value' => $v, 'side' => 'low', 'limit' => $range['min']];
        elseif ($v > $range['max']) $out[] = ['key' => $k, 'label' => $range['label'], 'value' => $v, 'side' => 'high', 'limit' => $range['max']];
    }
    return $out;
}

function ff_water(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM water_readings WHERE farm_id = ? ORDER BY reading_date DESC, id DESC LIMIT 120');
    $st->execute([$farmId]);
    $out = [];
    $names = ff_user_names($pdo);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'author' => !empty($r['user_id']) ? ($names[(int)$r['user_id']] ?? null) : null,
            'pondId' => (int)$r['pond_id'],
            'cycleId' => $r['cycle_id'] !== null ? (int)$r['cycle_id'] : null,
            'turnId' => !empty($r['turn_id']) ? (int)$r['turn_id'] : null,
            'date' => $r['reading_date'],
            'do' => $r['do_mg'] !== null ? (float)$r['do_mg'] : null,
            'temp' => $r['temp_c'] !== null ? (float)$r['temp_c'] : null,
            'ph' => $r['ph'] !== null ? (float)$r['ph'] : null,
            'ammonia' => $r['ammonia'] !== null ? (float)$r['ammonia'] : null,
            'changePct' => $r['water_change_pct'] !== null ? (float)$r['water_change_pct'] : null,
            'aeratorHours' => $r['aerator_hours'] !== null ? (float)$r['aerator_hours'] : null,
            'note' => $r['note'],
            'flags' => ff_water_flags($r),
        ];
    }
    return $out;
}

// قطع الكهربا: المدة والتاريخ والحوض، عشان تشوف الأيام اللي فيها هوا قليل
function ff_power_cuts(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM power_cuts WHERE farm_id = ? ORDER BY cut_date DESC, id DESC LIMIT 120');
    $st->execute([$farmId]);
    $out = [];
    $names = ff_user_names($pdo);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'author' => !empty($r['user_id']) ? ($names[(int)$r['user_id']] ?? null) : null,
            'pondId' => $r['pond_id'] !== null ? (int)$r['pond_id'] : null,
            'date' => $r['cut_date'],
            'start' => $r['start_time'],
            'minutes' => (int)$r['duration_min'],
            'note' => $r['note'],
        ];
    }
    return $out;
}

function ff_treatments(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM treatments WHERE farm_id = ? ORDER BY treat_date DESC, id DESC LIMIT 120');
    $st->execute([$farmId]);
    $out = [];
    $names = ff_user_names($pdo);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'author' => !empty($r['user_id']) ? ($names[(int)$r['user_id']] ?? null) : null,
            'pondId' => (int)$r['pond_id'],
            'cycleId' => $r['cycle_id'] !== null ? (int)$r['cycle_id'] : null,
            'date' => $r['treat_date'],
            'product' => $r['product'],
            'dose' => $r['dose'],
            'unit' => $r['unit'],
            'reason' => $r['reason'],
            'note' => $r['note'],
            'cost' => (float)$r['cost'],
            'entryId' => $r['entry_id'] !== null ? (int)$r['entry_id'] : null,
        ];
    }
    return $out;
}

function ff_stocking_lots(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM stocking_lots WHERE farm_id = ? ORDER BY lot_date ASC, id ASC');
    $st->execute([$farmId]);
    $out = [];
    $names = ff_user_names($pdo);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'author' => !empty($r['user_id']) ? ($names[(int)$r['user_id']] ?? null) : null,
            'pondId' => (int)$r['pond_id'],
            'cycleId' => (int)$r['cycle_id'],
            'species' => $r['species'],
            'stockKind' => $r['stock_kind'] ?? 'زريعة',
            'count' => (int)$r['fish_count'],
            'avgG' => $r['avg_g'] !== null ? (float)$r['avg_g'] : null,
            'unitPrice' => $r['unit_price'] !== null ? (float)$r['unit_price'] : null,
            'cost' => (float)$r['cost'],
            'supplier' => $r['supplier'],
            'date' => $r['lot_date'],
            'note' => $r['note'],
            'entryId' => $r['entry_id'] !== null ? (int)$r['entry_id'] : null,
            'dryingId' => ($r['drying_id'] ?? null) !== null ? (int)$r['drying_id'] : null,
        ];
    }
    // لكل تسكينة: أيامها في الحوض، النمو من وزن التسكين لآخر وزن عينة، ونصيبها من تكاليف
    // الدورة. العينة بتتاخد من الحوض، فوزن اليوم واحد لكل تسكينات الحوض، وما ينفعش
    // نخترع وزن لكل نوع لوحده. ونصيب التكلفة تقديري لأنه مقسوم بعدد الإصبعية: مفيش في
    // البيانات اللي يقول مين أكل العلف.
    if ($out) {
        $ids = array_values(array_unique(array_map(function ($l) { return (int)$l['cycleId']; }, $out)));
        $in = implode(',', array_fill(0, count($ids), '?'));
        $cs = $pdo->prepare("SELECT * FROM cycles WHERE id IN ($in)");
        $cs->execute($ids);
        $cycles = [];
        $totals = [];
        foreach ($cs->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $cycles[(int)$c['id']] = $c;
            $totals[(int)$c['id']] = ff_cycle_payload($c)['totals'];
        }
        $stockCost = [];
        $countByCycle = [];
        $lotsByCycle = [];
        foreach ($out as $l) {
            $cid = (int)$l['cycleId'];
            $stockCost[$cid] = ($stockCost[$cid] ?? 0.0) + (float)$l['cost'];
            $countByCycle[$cid] = ($countByCycle[$cid] ?? 0) + (int)$l['count'];
            $lotsByCycle[$cid] = ($lotsByCycle[$cid] ?? 0) + 1;
        }
        $today = ff_today();
        foreach ($out as $i => $l) {
            $cid = (int)$l['cycleId'];
            $c = $cycles[$cid] ?? null;
            $t = $totals[$cid] ?? null;
            if (!$c || !$t) continue;
            $nowAvg = $c['last_sample_weight_g'] !== null ? (float)$c['last_sample_weight_g'] : null;
            $endDate = ($c['status'] === 'closed' && !empty($c['end_date'])) ? (string)$c['end_date'] : $today;
            $days = max(0, (int)round((strtotime($endDate) - strtotime((string)$l['date'])) / 86400));
            $runCost = max(0.0, round((float)$t['cost'] - $stockCost[$cid], 2));
            // An estimate split across lots is rounded to whole pounds: piasters on an estimate are
            // false precision and read as a spreadsheet on a phone.
            $share = $countByCycle[$cid] > 0 ? round($runCost * ((int)$l['count'] / $countByCycle[$cid]), 0) : 0.0;
            $out[$i]['days'] = $days;
            $out[$i]['nowAvgG'] = $nowAvg;
            $out[$i]['growthG'] = ($nowAvg !== null && $l['avgG'] !== null) ? round($nowAvg - (float)$l['avgG'], 1) : null;
            $out[$i]['runShare'] = $share;
            $out[$i]['totalCost'] = round((float)$l['cost'] + $share, 0);
            $out[$i]['costPer1000'] = (int)$l['count'] > 0 ? round((float)$l['cost'] / ((int)$l['count'] / 1000), 2) : null;
            $out[$i]['cycleStatus'] = $c['status'];
            $out[$i]['cycleLots'] = $lotsByCycle[$cid] ?? 1;
        }
    }
    // التسكينة اللي مربوطة بقفلة: بنقول قبله الحوض كان قافل كام يوم، عشان بداية الدورة
    // الحقيقية تبان مش تاريخ التسكين لوحده.
    $dryIds = [];
    foreach ($out as $l) {
        if (!empty($l['dryingId'])) $dryIds[(int)$l['dryingId']] = true;
    }
    if ($dryIds) {
        $in = implode(',', array_fill(0, count($dryIds), '?'));
        $ds = $pdo->prepare("SELECT id, from_date FROM pond_dryings WHERE id IN ($in)");
        $ds->execute(array_keys($dryIds));
        $dry = [];
        foreach ($ds->fetchAll(PDO::FETCH_ASSOC) as $r) $dry[(int)$r['id']] = (string)$r['from_date'];
        foreach ($out as $i => $l) {
            if (empty($l['dryingId']) || !isset($dry[(int)$l['dryingId']])) continue;
            $out[$i]['dryingFrom'] = $dry[(int)$l['dryingId']];
            $out[$i]['dryingDays'] = ff_days_between($dry[(int)$l['dryingId']], (string)$l['date']);
        }
    }
    return $out;
}

// عدد الإصبعية ومتوسط وزنها على الدورة يتحسبوا من التسكينات كلها (متوسط مرجح),
// مش من آخر تسكينة، وإلا النمو ومعامل التحويل يغلطوا لما يكون فيه أكتر من نوع.
function ff_cycle_stock_sync(PDO $pdo, int $cycleId): void {
    $st = $pdo->prepare("SELECT COALESCE(SUM(fish_count),0) AS n, COALESCE(SUM(fish_count * COALESCE(stocked_avg_g,0)),0) AS w, COALESCE(SUM(CASE WHEN stocked_avg_g IS NULL THEN 0 ELSE fish_count END),0) AS wn
        FROM entries WHERE cycle_id = ? AND kind = 'stock'");
    $st->execute([$cycleId]);
    $r = $st->fetch(PDO::FETCH_ASSOC) ?: ['n' => 0, 'w' => 0, 'wn' => 0];
    $avg = ((int)$r['wn']) > 0 ? round(((float)$r['w']) / ((int)$r['wn']), 2) : null;
    $pdo->prepare('UPDATE cycles SET stocked_count = ?, stocked_avg_g = ? WHERE id = ?')
        ->execute([(int)$r['n'], $avg, $cycleId]);
}

// عدد الأيام بين تاريخين، من غير يوم البداية: من 12 لـ20 = 8 أيام.
function ff_days_between(?string $a, ?string $b): ?int {
    if (!$a || !$b) return null;
    $ta = strtotime($a);
    $tb = strtotime($b);
    if ($ta === false || $tb === false) return null;
    return max(0, (int)round(($tb - $ta) / 86400));
}

// التجفيف: الحوض بيفضل فاضي بين الحصاد والتسكينة اللي بعده، والفترة دي كانت مش ظاهرة،
// فالدورة الجديدة كانت بتبان كأنها بدأت متأخرة من غير سبب. الأيام بتتحسب من التواريخ
// المسجلة: من أول يوم قفلة لحد التسكين اللي بعدها، أو للنهاردة لو الحوض لسه فاضي.
function ff_dryings(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM pond_dryings WHERE farm_id = ? ORDER BY from_date DESC, id DESC LIMIT 200');
    $st->execute([$farmId]);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) return [];
    $pondNames = [];
    $ps = $pdo->prepare('SELECT id, name FROM ponds WHERE farm_id = ?');
    $ps->execute([$farmId]);
    foreach ($ps->fetchAll(PDO::FETCH_ASSOC) as $p) $pondNames[(int)$p['id']] = $p['name'];
    $byPond = [];
    $ls = $pdo->prepare('SELECT pond_id, lot_date, cycle_id, species FROM stocking_lots WHERE farm_id = ? ORDER BY lot_date ASC, id ASC');
    $ls->execute([$farmId]);
    foreach ($ls->fetchAll(PDO::FETCH_ASSOC) as $l) $byPond[(int)$l['pond_id']][] = $l;
    $today = ff_today();
    $out = [];
    foreach ($rows as $r) {
        $pid = (int)$r['pond_id'];
        $from = (string)$r['from_date'];
        $ready = ($r['ready_date'] !== null && $r['ready_date'] !== '') ? (string)$r['ready_date'] : null;
        // أول تسكينة بعد القفلة: بيها بنعرف الحوض رجع اشتغل ولا لسه فاضي
        $lot = null;
        foreach (($byPond[$pid] ?? []) as $l) {
            if ((string)$l['lot_date'] >= $from) { $lot = $l; break; }
        }
        $out[] = [
            'id' => (int)$r['id'],
            'pondId' => $pid,
            'pondName' => $pondNames[$pid] ?? ('حوض ' . $pid),
            'from' => $from,
            'to' => ($r['to_date'] !== null && $r['to_date'] !== '') ? (string)$r['to_date'] : null,
            'ready' => $ready,
            'treatments' => (string)$r['treatments'],
            'note' => $r['note'],
            'cost' => (float)$r['cost'],
            // الأيام اللي الحوض قعدها فاضي فعلاً: لحد التسكين اللي بعده، أو للنهاردة
            'days' => ff_days_between($from, $lot ? (string)$lot['lot_date'] : $today),
            'daysReady' => ff_days_between($from, $ready),
            'empty' => $lot === null,
            'restocked' => $lot ? ['date' => (string)$lot['lot_date'], 'cycleId' => (int)$lot['cycle_id'], 'species' => $lot['species']] : null,
        ];
    }
    return $out;
}

// الحوض اللي واقف فاضي دلوقتي: آخر قفلة على كل حوض ولسه ما اتسكنش بعدها.
// القايمة جاية مرتبة الأحدث الأول، فأول مرة نشوف الحوض هي آخر قفلة عليه.
function ff_empty_ponds(array $dryings): array {
    $seen = [];
    $out = [];
    foreach ($dryings as $d) {
        $pid = (int)$d['pondId'];
        if (isset($seen[$pid])) continue;
        $seen[$pid] = true;
        if (!empty($d['restocked'])) continue;
        $out[] = [
            'pondId' => $pid,
            'pondName' => $d['pondName'],
            'dryingId' => (int)$d['id'],
            'since' => $d['from'],
            'days' => $d['days'],
            'ready' => $d['ready'],
        ];
    }
    return $out;
}

// الحوض الفاضي: اللي عليه قفلة مفتوحة، واللي لسه ما بدأش دورة أصلاً.
// الرسالة القديمة كانت بتقول «كل الأحواض شغالة» على حوض جديد ما اتعملش فيه دورة، وده كدب.
function ff_empty_ponds_all(PDO $pdo, int $farmId, array $dryings): array {
    $out = ff_empty_ponds($dryings);
    $have = [];
    foreach ($out as $e) $have[(int)$e['pondId']] = true;
    $st = $pdo->prepare("SELECT p.id, p.name FROM ponds p WHERE p.farm_id = ? AND NOT EXISTS (SELECT 1 FROM cycles c WHERE c.pond_id = p.id AND c.status = 'running') ORDER BY p.id");
    $st->execute([$farmId]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $p) {
        $pid = (int)$p['id'];
        if (isset($have[$pid])) continue;
        $out[] = ['pondId' => $pid, 'pondName' => $p['name'], 'dryingId' => null, 'since' => '', 'days' => null, 'ready' => false, 'neverStarted' => true];
    }
    return $out;
}

// تعبئة الحوض: كل تعبئة بتاريخها ومصدرها وتكلفتها. بتتحمل الدورة اللي بعدها بالتاريخ.
function ff_fills(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT f.*, p.name AS pond_name FROM pond_fills f JOIN ponds p ON p.id = f.pond_id WHERE f.farm_id = ? ORDER BY f.fill_date DESC, f.id DESC LIMIT 200');
    $st->execute([$farmId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'pondId' => (int)$r['pond_id'],
            'pondName' => $r['pond_name'],
            'date' => $r['fill_date'],
            'source' => (string)$r['source'],
            'm3' => $r['m3'] !== null ? (float)$r['m3'] : null,
            'hours' => $r['hours'] !== null ? (float)$r['hours'] : null,
            'cost' => round((float)$r['cost'], 2),
            'note' => $r['note'],
        ];
    }
    return $out;
}

// المزرعة كلها في بعضها: أرقام كل الدورات الشغالة بتتجمع في رقم واحد،
// وسعر الكيلو يبقى تكلفة المزرعة ÷ اللي اتباع منها. الاختيار ده بيتحكم في اللي بيتعرض،
// مش في اللي بيتحسب: كل دورة بتفضل مسجلة على حوضها، والحساب هو اللي بيتجمع.
function ff_farm_pool(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare("SELECT * FROM cycles WHERE farm_id = ? AND status = 'running' ORDER BY id");
    $st->execute([$farmId]);
    $acc = ['ponds' => 0, 'cost' => 0.0, 'revenue' => 0.0, 'profit' => 0.0, 'kgSold' => 0.0,
        'feedKg' => 0.0, 'fryCost' => 0.0, 'feedCost' => 0.0, 'stocked' => 0, 'died' => 0, 'inPondKg' => 0.0, 'inPondKnown' => true];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $c) {
        $t = ff_cycle_payload($c)['totals'];
        $acc['ponds']++;
        foreach (['cost', 'revenue', 'profit', 'kgSold'] as $k) $acc[$k] += (float)($t[$k] ?? 0);
        $acc['feedKg'] += (float)($t['kgFeed'] ?? 0);
        $acc['fryCost'] += (float)($t['fryCost'] ?? 0);
        $acc['feedCost'] += (float)($t['feedTotalCost'] ?? 0);
        $acc['stocked'] += (int)($t['stockedCount'] ?? 0);
        $acc['died'] += (int)($t['diedCount'] ?? 0);
        if ($t['inPondKg'] === null) $acc['inPondKnown'] = false; else $acc['inPondKg'] += (float)$t['inPondKg'];
    }
    $acc['cost'] = round($acc['cost'], 2);
    $acc['revenue'] = round($acc['revenue'], 2);
    $acc['profit'] = round($acc['profit'], 2);
    // سعر الكيلو للمزرعة: التكلفة على المبيع. من غير مبيع يبقى مش معروف، مش صفر
    $acc['costPerKg'] = $acc['kgSold'] > 0 ? round($acc['cost'] / $acc['kgSold'], 2) : null;
    $acc['inPondKg'] = $acc['inPondKnown'] ? round($acc['inPondKg'], 1) : null;
    $acc['fryCost'] = round($acc['fryCost'], 2);
    $acc['feedCost'] = round($acc['feedCost'], 2);
    return $acc;
}

// Everything the app needs on top of farm/ponds/cycles/obligations.
function ff_extra(PDO $pdo, int $farmId, ?array $closed, ?array $running = null): array {
    $machines = ff_machines($pdo, $farmId);
    $dryings = ff_dryings($pdo, $farmId);
    return [
        'machines' => $machines,
        'incidents' => ff_incidents($pdo, $farmId),
        'receivables' => ff_dues($pdo, $farmId, 'receivables'),
        'payables' => ff_dues($pdo, $farmId, 'payables'),
        // تجميع المزرعة: بيتحسب دايمًا، والعرض هو اللي بيتحكم فيه إعداد المزرعة
        'farmPool' => ff_farm_pool($pdo, $farmId),
        'fills' => ff_fills($pdo, $farmId),
        'breakEven' => $closed ? ff_break_even($closed['totals'], ff_profit_target($pdo, $farmId)) : null,
        // التعادل على الدورة الشغالة كمان، قبل ما تبيع
        'breakEvenRunning' => $running ? ff_break_even_running($running['totals']) : null,
        'partner' => ff_partner($pdo, $farmId, $closed),
        'partnerSetting' => ff_partner_setting($pdo, $farmId),
        'workers' => ff_workers($pdo, $farmId),
        // نقل السمك بين الأحواض: بيظهر في تاريخ الحوضين
        'transfers' => $pdo->query('SELECT * FROM pond_transfers WHERE farm_id = ' . (int)$farmId . ' ORDER BY transfer_date DESC, id DESC')->fetchAll(PDO::FETCH_ASSOC),
        'water' => ff_water($pdo, $farmId),
        'waterTurns' => ff_water_turns($pdo, $farmId),
        'dryings' => $dryings,
        'emptyPonds' => ff_empty_ponds_all($pdo, $farmId, $dryings),
        'gradePrices' => ff_grade_prices($pdo, $farmId),
        'brokers' => ff_brokers($pdo, $farmId),
        'buyers' => ff_buyers($pdo, $farmId),
        'powerCuts' => ff_power_cuts($pdo, $farmId),
        'treatments' => ff_treatments($pdo, $farmId),
        'stockingLots' => ff_stocking_lots($pdo, $farmId),
        'grades' => ff_grades($pdo, $farmId),
        'harvests' => ff_harvests($pdo, $farmId),
        // مخزن العلف بنفس الدالة اللي شاشة المخزن بتقرا بيها، عشان ملخص المزرعة
        // ما يجمعش رقم تاني من طريقة تانية
        'feed' => ff_feed($pdo, $farmId),
        'suppliers' => (function () use ($pdo, $farmId) { ff_suppliers_sync($pdo, $farmId); return ff_suppliers($pdo, $farmId); })(),
        'payments' => ff_payments($pdo, $farmId),
        'handovers' => ff_handovers($pdo, $farmId),
        'cashHands' => ff_cash_hands($pdo, $farmId),
        'waterRanges' => ff_water_ranges(),
        'fuelTotals' => [
            'liters' => round(array_sum(array_column($machines, 'liters')), 1),
            'cost' => round(array_sum(array_column($machines, 'cost')), 2),
        ],
    ];
}

// CSV for Excel: BOM so Arabic opens correctly, semicolon-free, comma separated.
function ff_csv(string $filename, array $header, array $rows): void {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    echo "\xEF\xBB\xBF";
    $out = fopen('php://output', 'w');
    fputcsv($out, $header);
    foreach ($rows as $r) fputcsv($out, $r);
    fclose($out);
    exit;
}

// مخزن العلف: الشوالات اللي دخلت، واللي خرج لبره، واللي الأحواض أكلته من حركات العلف نفسها.
// الفاضل = دخل − خرج − اتاكل، وبنفس وزن الشوال اللي هو بيستعمله.
// نص الدين المربوط بالنقلة: بيقول نوع العلف والعدد بالوحدة اللي اتسجلت بيها.
// السبلة بتتسجل بعدد النقلات، والعلف بعدد الشوالات.
function ff_move_label(string $fk, string $name, float $sacks, float $loads): string {
    $n = function (float $v): string {
        if (abs($v - round($v)) < 0.001) return (string)(int)round($v);
        return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.');
    };
    $what = $fk === 'sabla' ? 'نقلة سبلة' : 'نقلة علف';
    $qty = $sacks > 0 ? $n($sacks) . ' شوال' : ($loads > 0 ? $n($loads) . ' نقلة' : '');
    return trim($what . ': ' . $name . ($qty !== '' ? ' · ' . $qty : ''));
}

function ff_feed(PDO $pdo, int $farmId): array {
    $names = ff_user_names($pdo);
    $st = $pdo->prepare('SELECT * FROM feed_moves WHERE farm_id = ? ORDER BY move_date DESC, id DESC LIMIT 200');
    $st->execute([$farmId]);
    $moves = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $moves[] = [
            'id' => (int)$r['id'],
            'kind' => $r['kind'],
            'feedKind' => ($r['feed_kind'] === 'sabla') ? 'sabla' : 'feed',
            'loads' => (float)$r['loads'],
            'feed' => $r['feed_name'],
            'sacks' => (float)$r['sacks'],
            'sackKg' => (float)$r['sack_kg'],
            'kg' => (float)$r['kg'],
            'price' => (float)$r['price'],
            'who' => $r['who'],
            'date' => $r['move_date'],
            'note' => $r['note'],
            // عليها حساب يعني فيه دين مربوط بالنقلة — الشيت بيفتح على نفس الحالة
            'credit' => !empty($r['payable_id']),
            'author' => !empty($r['user_id']) ? ($names[(int)$r['user_id']] ?? null) : null,
        ];
    }
    // اللي الأحواض أكلته، متجمّع على نوع العلف اللي اتكتب في الحركة.
    // بنحسب من أول شوال اتسجل، عشان الشغل القديم اللي قبل ما يبدأ يجرد ما يقلبش المخزن بالسالب.
    $since = null;
    foreach ($moves as $m) {
        if ($m['kind'] === 'in' && ($since === null || strcmp((string)$m['date'], (string)$since) < 0)) $since = $m['date'];
    }
    // النوع (علف مصنّع / سبلة) جاي من الحركة نفسها، والحركة اليومية بتقول النوع كمان
    // عشان الأكل يتحسب على رصيد النوع الصح.
    $st = $pdo->prepare("SELECT e.category AS feed, COALESCE(NULLIF(e.feed_kind, ''), 'feed') AS fk, SUM(e.kg) AS kg, COUNT(*) AS n
        FROM entries e JOIN cycles c ON c.id = e.cycle_id
        WHERE c.farm_id = ? AND e.kind = 'feed' AND e.kg IS NOT NULL AND e.kg > 0
          AND (? IS NULL OR e.entry_date >= ?)
        GROUP BY e.category, COALESCE(NULLIF(e.feed_kind, ''), 'feed')");
    $st->execute([$farmId, $since, $since]);
    $eaten = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $k = trim((string)$r['feed']);
        if ($k === '') $k = 'علف';
        $fk = ($r['fk'] === 'sabla') ? 'sabla' : 'feed';
        if (!isset($eaten[$k])) $eaten[$k] = ['kg' => 0.0, 'n' => 0, 'kind' => $fk];
        $eaten[$k]['kg'] += (float)$r['kg'];
        $eaten[$k]['n'] += (int)$r['n'];
    }
    $types = [];
    $touch = function (string $name) use (&$types) {
        if (!isset($types[$name])) $types[$name] = ['name' => $name, 'kind' => null, 'loads' => 0.0, 'sacksIn' => 0.0, 'kgIn' => 0.0, 'cost' => 0.0, 'sacksOut' => 0.0, 'kgOut' => 0.0, 'eatenKg' => 0.0, 'eatenN' => 0];
        return $name;
    };
    $sackRef = 25.0;
    $lastInDate = null;
    foreach ($moves as $m) {
        $k = $touch($m['feed']);
        if ($m['kind'] === 'in') {
            $types[$k]['sacksIn'] += $m['sacks'];
            $types[$k]['kgIn'] += $m['kg'];
            $types[$k]['cost'] += $m['price'];
            $types[$k]['loads'] += $m['loads'];
            if ($types[$k]['kind'] === null) $types[$k]['kind'] = $m['feedKind'];
            if ($lastInDate === null || strcmp((string)$m['date'], (string)$lastInDate) >= 0) { $lastInDate = $m['date']; $sackRef = $m['sackKg'] > 0 ? $m['sackKg'] : 25.0; }
        } else {
            $types[$k]['sacksOut'] += $m['sacks'];
            $types[$k]['kgOut'] += $m['kg'];
        }
    }
    foreach ($eaten as $name => $e) {
        $k = $touch($name);
        $types[$k]['eatenKg'] = $e['kg'];
        $types[$k]['eatenN'] = $e['n'];
        // نوع مالوش نقلة مسجلة: بناخد النوع من الحركة اليومية بدل ما نفترض علف
        if ($types[$k]['kind'] === null) $types[$k]['kind'] = $e['kind'];
    }
    // الأكل اللي اتسجل من غير ما يتحدد نوعه (الحركة اليومية بتتكتب «علف» والشوالات
    // بتتكتب «علف 25%»). مايتحطش على نوع مالوش دخل، ومايظهرش كنوع لوحده في القايمة.
    $eatenAllKg = 0.0;
    $eatenAllN = 0;
    $eatenUnnamed = 0.0;
    foreach ($types as $k => $t) {
        $eatenAllKg += $t['eatenKg'];
        $eatenAllN += $t['eatenN'];
        if ($t['eatenKg'] > 0 && $t['kgIn'] <= 0) {
            $eatenUnnamed += $t['eatenKg'];
            unset($types[$k]);
        }
    }
    $tot = ['sacksIn' => 0.0, 'kgIn' => 0.0, 'cost' => 0.0, 'sacksOut' => 0.0, 'kgOut' => 0.0, 'eatenKg' => 0.0, 'eatenN' => 0];
    $rows = [];
    foreach ($types as $t) {
        $rows[] = $t;
        foreach (['sacksIn','kgIn','cost','sacksOut','kgOut','eatenKg','eatenN'] as $f) $tot[$f] += $t[$f];
    }
    // مجموع الأكل في الهيدر هو الأكل الحقيقي كله، مش اللي اتقسم على أنواع بس
    $tot['eatenKg'] = $eatenAllKg;
    $tot['eatenN'] = $eatenAllN;
    usort($rows, function ($a, $b) { return $b['kgIn'] <=> $a['kgIn']; });
    // الأكل اللي من غير نوع بيتوزّع على الأنواع اللي دخل منها بنسبة اللي دخل منها،
    // عشان التفصيل يجمع نفس رقم الهيدر. ده توزيع بنسبة مسجّلة، والتفصيل بيقوله.
    if ($eatenUnnamed > 0 && $tot['kgIn'] > 0) {
        foreach ($rows as &$r) {
            if ($r['kgIn'] > 0) $r['eatenKg'] += round($eatenUnnamed * ($r['kgIn'] / $tot['kgIn']), 2);
        }
        unset($r);
    }
    foreach ($rows as &$r) {
        // نوع ما دخلوش منه شوالات: الفاضل مش معروف، مش بالسالب. رقم بالسالب هنا بيقول
        // للمزارع حاجة مش حقيقية، والمشكلة إن مفيش دخل مسجل، مش إن السمك أكل أكتر.
        $r['known'] = $r['kgIn'] > 0;
        $r['leftKg'] = $r['known'] ? round($r['kgIn'] - $r['kgOut'] - $r['eatenKg'], 2) : null;
        $r['avgSackPrice'] = $r['sacksIn'] > 0 ? round($r['cost'] / $r['sacksIn'], 2) : null;
    }
    unset($r);
    // رصيد كل نوع لوحده: علف مصنّع وسبلة ليهم مخزنين وأسعار مختلفة،
    // فجمعهم في رقم واحد بيخلي الرصيد يكذب على المزارع.
    $kinds = [];
    foreach (['feed', 'sabla'] as $kk) {
        $kinds[$kk] = ['kind' => $kk, 'loads' => 0.0, 'sacksIn' => 0.0, 'kgIn' => 0.0, 'cost' => 0.0,
            'sacksOut' => 0.0, 'kgOut' => 0.0, 'eatenKg' => 0.0, 'eatenN' => 0, 'names' => []];
    }
    foreach ($rows as $r) {
        $kk = ($r['kind'] === 'sabla') ? 'sabla' : 'feed';
        foreach (['loads','sacksIn','kgIn','cost','sacksOut','kgOut','eatenKg','eatenN'] as $f) $kinds[$kk][$f] += $r[$f];
        $kinds[$kk]['names'][] = $r['name'];
    }
    foreach ($kinds as $kk => $v) {
        // الفاضل: نوع متسجلش منه حاجة = صفر (مفيش مخزون، مش مجهول).
        // نوع اتسجل بعدد من غير وزن = مش معروف، لأن الكيلو ما ينفعش يتحسب.
        $hasMoves = $v['loads'] > 0 || $v['sacksIn'] > 0 || $v['kgIn'] > 0;
        $kinds[$kk]['hasMoves'] = $hasMoves;
        $kinds[$kk]['known'] = $v['kgIn'] > 0 || !$hasMoves;
        $kinds[$kk]['leftKg'] = $v['kgIn'] > 0
            ? round($v['kgIn'] - $v['kgOut'] - $v['eatenKg'], 2)
            : ($hasMoves ? null : 0.0);
        $kinds[$kk]['avgKgPrice'] = $v['kgIn'] > 0 ? round($v['cost'] / $v['kgIn'], 2) : null;
        $kinds[$kk]['sackKg'] = ($v['sacksIn'] > 0 && $v['kgIn'] > 0) ? round($v['kgIn'] / $v['sacksIn'], 2) : null;
        $kinds[$kk]['leftSacks'] = ($kinds[$kk]['leftKg'] !== null && $kinds[$kk]['sackKg']) ? round($kinds[$kk]['leftKg'] / $kinds[$kk]['sackKg'], 1) : null;
        $kinds[$kk]['eatenKg'] = round($v['eatenKg'], 2);
    }
    $tot['eatenUnnamedKg'] = round($eatenUnnamed, 2);
    $known = $tot['sacksIn'] > 0;
    $leftKg = $known ? round($tot['kgIn'] - $tot['kgOut'] - $tot['eatenKg'], 2) : null;
    $tot['known'] = $known;
    $tot['leftKg'] = $leftKg;
    $tot['sackKgRef'] = $sackRef;
    $tot['leftSacks'] = ($known && $sackRef > 0) ? round($leftKg / $sackRef, 1) : null;
    $tot['eatenSacks'] = $sackRef > 0 ? round($tot['eatenKg'] / $sackRef, 1) : null;
    $tot['avgSackPrice'] = $tot['sacksIn'] > 0 ? round($tot['cost'] / $tot['sacksIn'], 2) : null;
    $tot['since'] = $since;

    // حطة إعادة الطلب: 3 أيام من استهلاكه الحقيقي، والطلب بيوصل نفس اليوم.
    // الأرقام كلها من اللي هو مسجله، والحساب بيتكتب على الشاشة عشان يتشاف مش يتصدق.
    $win = 30;
    $from = date('Y-m-d', strtotime(ff_today() . ' -' . $win . ' days'));
    // التنبيه بيشتغل على الدورة الشغالة بس: من غير دورة شغالة مفيش سمك بياكل،
    // ومعدل يومي من حركة واحدة مش معدل، فمحتاج 3 أيام علف مسجّلة على الأقل.
    $rc = $pdo->prepare("SELECT id FROM cycles WHERE farm_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
    $rc->execute([$farmId]);
    $runId = (int)($rc->fetchColumn() ?: 0);
    $winKg = 0.0; $days = 0; $daily = null; $feedDays = 0; $why = '';
    if ($runId <= 0) {
        $why = 'مفيش دورة شغالة';
    } else {
        // يوم الصيام سطر علف بصفر كيلو: بيتعد يوم مسجّل (عشان المعدل يتحسب على أيام
        // المزرعة الحقيقية)، والكيلو بتاعه صفر فما بيزوّدش في المجموع.
        $st3 = $pdo->prepare("SELECT COALESCE(SUM(e.kg),0) AS kg, MIN(e.entry_date) AS first_day, COUNT(DISTINCT e.entry_date) AS day_count
            FROM entries e WHERE e.cycle_id = ? AND e.kind = 'feed' AND e.entry_date >= ?");
        $st3->execute([$runId, $from]);
        $w = $st3->fetch(PDO::FETCH_ASSOC);
        $winKg = (float)($w['kg'] ?? 0);
        $feedDays = (int)($w['day_count'] ?? 0);
        if (!empty($w['first_day'])) {
            $d1 = new DateTime((string)$w['first_day']);
            $d2 = new DateTime(ff_today());
            $days = max(1, (int)$d1->diff($d2)->days + 1);
        }
        if ($feedDays < 3) $why = 'محتاج ٣ أيام علف مسجّلة على الأقل عشان أعرف المعدل اليومي';
        elseif ($winKg > 0 && $days > 0) $daily = round($winKg / $days, 1);
        else $why = 'مفيش علف مسجّل على الدورة الشغالة';
    }
    $reserveDays = 3;
    $pointKg = $daily !== null ? round($daily * $reserveDays, 0) : null;
    $tot['reorder'] = [
        'known' => ($daily !== null && $leftKg !== null),
        'windowDays' => $win,
        'windowKg' => round($winKg, 1),
        'days' => $days,
        'dailyKg' => $daily,
        'reserveDays' => $reserveDays,
        'pointKg' => $pointKg,
        'pointSacks' => ($pointKg !== null && $sackRef > 0) ? round($pointKg / $sackRef, 1) : null,
        'leftKg' => $leftKg,
        'leftSacks' => $tot['leftSacks'],
        'daysLeft' => ($daily !== null && $leftKg !== null && $daily > 0) ? round($leftKg / $daily, 1) : null,
        'sackKg' => $sackRef,
        'feedDays' => $feedDays,
        'why' => $why,
        'need' => ($daily !== null && $leftKg !== null && $leftKg <= $pointKg),
    ];
    return ['moves' => $moves, 'types' => $rows, 'totals' => $tot, 'kinds' => array_values($kinds)];
}

// ---- الطلعة: الدرجات، واليوم، والعربيات، وسطور الأنواع والدرجات ---------------------
// الدرجة مش قايمة ثابتة عندنا: هو اللي بيكتبها، والوزن اختياري، عشان درجة من غير وزن تفضل شغالة
// وتتعدّ عادي. أول مرة بنحط الأسماء اللي هو قالها بنفسه بالترتيب من الأكبر للأصغر.
function ff_grade_seed(): array {
    return ['سوبر', 'نمرة واحد', 'نمرة اتنين', 'شعبي', 'نمرة تلاتة', 'شر'];
}

function ff_grade_band(?float $min, ?float $max): ?string {
    if ($min === null || $max === null) return null;
    $f = function (float $v): string { return number_format($v, 0, '.', ','); };
    return $f($min) . '–' . $f($max) . ' جم';
}

function ff_grades(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM grades WHERE farm_id = ? ORDER BY sort ASC, id ASC');
    $st->execute([$farmId]);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        foreach (ff_grade_seed() as $i => $name) {
            $pdo->prepare('INSERT INTO grades (farm_id, name, sort, created_at) VALUES (?,?,?,?)')
                ->execute([$farmId, $name, $i, ff_now()]);
        }
        $st->execute([$farmId]);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    }
    $out = [];
    foreach ($rows as $g) {
        $min = $g['min_g'] !== null ? (float)$g['min_g'] : null;
        $max = $g['max_g'] !== null ? (float)$g['max_g'] : null;
        $out[] = [
            'id' => (int)$g['id'],
            'name' => (string)$g['name'],
            'minG' => $min,
            'maxG' => $max,
            'band' => ff_grade_band($min, $max),
            'sort' => (int)$g['sort'],
        ];
    }
    return $out;
}

// يوم الطلعة: العربيات تحته، وكل عربية سطورها بالأنواع والدرجات. كل الأرقام بوكسات وكيلو،
// والدرجة بتتجمع على اليوم عشان هو يشوف الطلعة كلها من نظرة واحدة.
// سعر الدرجة من سطور الطلعة اللي هو مسجلها: سعره هو، مش سعر سوق منشور.
// كل سطر بيتحول لسعر كيلو، عشان سطر بالسعر على البوكسة يتقارن بسطر على الكيلو.
function ff_grade_prices(PDO $pdo, int $farmId): array {
    $grades = ff_grades($pdo, $farmId);
    $st = $pdo->prepare('SELECT l.grade, l.price, l.price_basis, l.kg, l.boxes, l.box_kg, l.amount,
            t.owner_name, h.harvest_date, h.id AS harvest_id
        FROM harvest_lines l
        JOIN harvest_trucks t ON t.id = l.truck_id
        JOIN harvests h ON h.id = t.harvest_id
        WHERE h.farm_id = ? AND COALESCE(t.empty_truck, 0) = 0
        ORDER BY h.harvest_date ASC, l.id ASC');
    $st->execute([$farmId]);
    $events = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $g = trim((string)($r['grade'] ?? ''));
        if ($g === '') continue;
        $boxes = (float)$r['boxes'];
        $kg = $r['kg'] !== null ? (float)$r['kg'] : ($r['box_kg'] !== null ? round($boxes * (float)$r['box_kg'], 1) : 0.0);
        $basis = ((string)($r['price_basis'] ?? 'kg')) === 'box' ? 'box' : 'kg';
        $price = $r['price'] !== null ? (float)$r['price'] : null;
        $amount = $r['amount'] !== null ? (float)$r['amount'] : ($price !== null ? $price * ($basis === 'box' ? $boxes : $kg) : null);
        $perKg = ($amount !== null && $kg > 0) ? round($amount / $kg, 2) : null;
        $events[$g][] = [
            'date' => (string)$r['harvest_date'],
            'perKg' => $perKg,
            'price' => $price,
            'basis' => $basis,
            'kg' => round($kg, 1),
            'buyer' => (string)$r['owner_name'],
        ];
    }
    $cut30 = date('Y-m-d', strtotime(ff_today() . ' -30 days'));
    $cut60 = date('Y-m-d', strtotime(ff_today() . ' -60 days'));
    $win = function (array $list, string $from, ?string $to) {
        $amount = 0.0;
        $kg = 0.0;
        foreach ($list as $e) {
            if ($e['perKg'] === null || $e['date'] < $from) continue;
            if ($to !== null && $e['date'] >= $to) continue;
            $amount += $e['perKg'] * $e['kg'];
            $kg += $e['kg'];
        }
        return $kg > 0 ? ['perKg' => round($amount / $kg, 2), 'kg' => round($kg, 1)] : null;
    };
    $out = [];
    foreach ($grades as $g) {
        $list = $events[$g['name']] ?? [];
        $priced = array_values(array_filter($list, function ($e) { return $e['perKg'] !== null; }));
        $last = $priced ? $priced[count($priced) - 1] : null;
        $now30 = $win($list, $cut30, null);
        $prev30 = $win($list, $cut60, $cut30);
        $change = ($now30 && $prev30) ? round($now30['perKg'] - $prev30['perKg'], 2) : null;
        $changePct = ($change !== null && $prev30['perKg'] > 0) ? round($change / $prev30['perKg'] * 100, 1) : null;
        $out[] = [
            'grade' => $g['name'],
            'band' => $g['band'],
            'lastPerKg' => $last['perKg'] ?? null,
            'lastDate' => $last['date'] ?? null,
            'lastPrice' => $last['price'] ?? null,
            'lastBasis' => $last['basis'] ?? null,
            'lastBuyer' => $last['buyer'] ?? null,
            'avg30' => $now30['perKg'] ?? null,
            'kg30' => $now30['kg'] ?? null,
            'avgPrev' => $prev30['perKg'] ?? null,
            'change' => $change,
            'changePct' => $changePct,
            'count' => count($priced),
            'events' => array_slice($priced, -6),
        ];
    }
    return $out;
}

// الحلقة: كل سمسار اشتغل معاه، وكام عربية، وكام عمولة خدها، والصافي بعدها
function ff_brokers(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare("SELECT t.broker, t.commission_pct, t.commission_flat,
            COALESCE((SELECT SUM(l.amount) FROM harvest_lines l WHERE l.truck_id = t.id), 0) AS amount
        FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id
        WHERE h.farm_id = ? AND COALESCE(t.empty_truck, 0) = 0
            AND t.broker IS NOT NULL AND t.broker <> ''");
    $st->execute([$farmId]);
    $by = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $name = trim((string)$r['broker']);
        if ($name === '') continue;
        $amount = round((float)$r['amount'], 2);
        $commission = 0.0;
        if ($r['commission_pct'] !== null && $r['commission_pct'] !== '') {
            $commission = round($amount * ((float)$r['commission_pct'] / 100), 2);
        } elseif ($r['commission_flat'] !== null && $r['commission_flat'] !== '') {
            $commission = round((float)$r['commission_flat'], 2);
        }
        if ($commission > $amount) $commission = $amount;
        if (!isset($by[$name])) $by[$name] = ['name' => $name, 'trucks' => 0, 'amount' => 0.0, 'commission' => 0.0, 'net' => 0.0];
        $by[$name]['trucks']++;
        $by[$name]['amount'] += $amount;
        $by[$name]['commission'] += $commission;
        $by[$name]['net'] += $amount - $commission;
    }
    $out = array_values($by);
    foreach ($out as &$b) {
        $b['amount'] = round($b['amount'], 2);
        $b['commission'] = round($b['commission'], 2);
        $b['net'] = round($b['net'], 2);
    }
    unset($b);
    usort($out, function ($x, $y) { return $y['commission'] <=> $x['commission']; });
    return $out;
}

// المشتري: خد إيه وامتى، ودفع إيه، وفضل عليه إيه — من العربيات والاستحقاقات اللي عنده أصلاً
function ff_buyers(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT t.id, t.owner_name, t.owner_phone, t.receivable_id, t.paid, t.paid_amount, h.harvest_date,
            COALESCE((SELECT SUM(l.amount) FROM harvest_lines l WHERE l.truck_id = t.id), 0) AS amount,
            COALESCE((SELECT SUM(l.kg) FROM harvest_lines l WHERE l.truck_id = t.id), 0) AS kg
        FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id
        WHERE h.farm_id = ? AND COALESCE(t.empty_truck, 0) = 0
        ORDER BY h.harvest_date ASC');
    $st->execute([$farmId]);
    $recv = [];
    $rs = $pdo->prepare('SELECT id, amount, paid_amount FROM receivables WHERE farm_id = ?');
    $rs->execute([$farmId]);
    foreach ($rs->fetchAll(PDO::FETCH_ASSOC) as $r) $recv[(int)$r['id']] = $r;
    $by = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $t) {
        $name = trim((string)$t['owner_name']);
        if ($name === '') continue;
        $phone = trim((string)($t['owner_phone'] ?? ''));
        $key = $name . '·' . preg_replace('/\D+/', '', $phone);
        if (!isset($by[$key])) {
            $by[$key] = ['name' => $name, 'phone' => $phone, 'visits' => 0, 'kg' => 0.0, 'amount' => 0.0,
                'paid' => 0.0, 'owed' => 0.0, 'firstDate' => null, 'lastDate' => null, 'grades' => []];
        }
        $by[$key]['visits']++;
        $by[$key]['kg'] += (float)$t['kg'];
        $by[$key]['amount'] += (float)$t['amount'];
        if ($by[$key]['firstDate'] === null) $by[$key]['firstDate'] = (string)$t['harvest_date'];
        $by[$key]['lastDate'] = (string)$t['harvest_date'];
        $rid = !empty($t['receivable_id']) ? (int)$t['receivable_id'] : null;
        if ($rid && isset($recv[$rid])) {
            $paid = (float)$recv[$rid]['paid_amount'];
            $by[$key]['paid'] += $paid;
            $by[$key]['owed'] += max(0, (float)$recv[$rid]['amount'] - $paid);
        } elseif ((int)$t['paid'] === 1) {
            $by[$key]['paid'] += (float)$t['amount'];
        } else {
            $by[$key]['owed'] += (float)$t['amount'];
        }
    }
    $out = array_values($by);
    foreach ($out as &$b) {
        $b['kg'] = round($b['kg'], 1);
        $b['amount'] = round($b['amount'], 2);
        $b['paid'] = round($b['paid'], 2);
        $b['owed'] = round($b['owed'], 2);
    }
    unset($b);
    usort($out, function ($x, $y) { return strcmp((string)$y['lastDate'], (string)$x['lastDate']); });
    return $out;
}

function ff_harvests(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT h.*, p.name AS pond_name FROM harvests h LEFT JOIN ponds p ON p.id = h.pond_id WHERE h.farm_id = ? ORDER BY h.harvest_date DESC, h.id DESC');
    $st->execute([$farmId]);
    $days = $st->fetchAll(PDO::FETCH_ASSOC);
    if (!$days) return [];
    $ids = array_map('intval', array_column($days, 'id'));
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $tr = $pdo->prepare("SELECT * FROM harvest_trucks WHERE harvest_id IN ($ph) ORDER BY id ASC");
    $tr->execute($ids);
    $trucks = $tr->fetchAll(PDO::FETCH_ASSOC);
    // الباقي على كل عربية: الحساب اللي العربية عملته بيتقبض منه على دفعات،
    // والكارت لازم يقول الفاضل مش الإجمالي — نفس رقم شاشة الفلوس بالحرف.
    $dueLeft = [];
    foreach (ff_dues($pdo, $farmId, 'receivables') as $dr) $dueLeft[(int)$dr['id']] = (float)$dr['amount'];
    $linesByTruck = [];
    if ($trucks) {
        $tids = array_map('intval', array_column($trucks, 'id'));
        $ph2 = implode(',', array_fill(0, count($tids), '?'));
        $li = $pdo->prepare("SELECT * FROM harvest_lines WHERE truck_id IN ($ph2) ORDER BY id ASC");
        $li->execute($tids);
        foreach ($li->fetchAll(PDO::FETCH_ASSOC) as $l) {
            $linesByTruck[(int)$l['truck_id']][] = $l;
        }
    }
    $trucksByDay = [];
    foreach ($trucks as $t) $trucksByDay[(int)$t['harvest_id']][] = $t;
    $out = [];
    foreach ($days as $d) {
        $hid = (int)$d['id'];
        $trucksOut = [];
        $dayBoxes = 0.0;
        $dayKg = 0.0;
        $dayAmount = 0.0;
        $loadedCount = 0;
        $emptyCount = 0;
        $byGrade = [];
        foreach ($trucksByDay[$hid] ?? [] as $t) {
            $tid = (int)$t['id'];
            // العربية اللي جت وما حملتش بتفضل في السجل، بس ما بتدخلش في أي مجموع
            $isEmpty = (int)($t['empty_truck'] ?? 0) === 1;
            $tBoxes = 0.0;
            $tKg = 0.0;
            $tAmount = 0.0;
            $linesOut = [];
            foreach ($linesByTruck[$tid] ?? [] as $l) {
                $boxes = (float)$l['boxes'];
                $kg = $l['kg'] !== null ? (float)$l['kg'] : ($l['box_kg'] !== null ? round($boxes * (float)$l['box_kg'], 1) : 0.0);
                $g = (string)($l['grade'] ?? '');
                if (!$isEmpty) {
                    $tBoxes += $boxes;
                    $tKg += $kg;
                }
                if (!$isEmpty && $g !== '') {
                    if (!isset($byGrade[$g])) $byGrade[$g] = ['boxes' => 0.0, 'kg' => 0.0];
                    $byGrade[$g]['boxes'] += $boxes;
                    $byGrade[$g]['kg'] += $kg;
                }
                $price = $l['price'] !== null ? (float)$l['price'] : null;
                $basis = (string)($l['price_basis'] ?? 'kg');
                if ($basis !== 'box') $basis = 'kg';
                $amount = $l['amount'] !== null
                    ? round((float)$l['amount'], 2)
                    : ($price !== null ? round($price * ($basis === 'box' ? $boxes : $kg), 2) : null);
                if (!$isEmpty && $amount !== null) $tAmount += $amount;
                $linesOut[] = [
                    'id' => (int)$l['id'],
                    'species' => (string)($l['species'] ?? ''),
                    'grade' => $g,
                    'boxes' => $boxes,
                    'boxKg' => $l['box_kg'] !== null ? (float)$l['box_kg'] : null,
                    'kg' => round($kg, 1),
                    'price' => $price,
                    'priceBasis' => $basis,
                    'amount' => $amount,
                    'note' => (string)($l['note'] ?? ''),
                ];
            }
            $commission = 0.0;
            if ($t['commission_pct'] !== null && $t['commission_pct'] !== '') {
                $commission = round($tAmount * ((float)$t['commission_pct'] / 100), 2);
            } elseif ($t['commission_flat'] !== null && $t['commission_flat'] !== '') {
                $commission = round((float)$t['commission_flat'], 2);
            }
            if ($commission > $tAmount) $commission = round($tAmount, 2);
            $trucksOut[] = [
                'id' => $tid,
                'empty' => $isEmpty,
                'owner' => (string)$t['owner_name'],
                'phone' => (string)($t['owner_phone'] ?? ''),
                'kind' => (string)$t['kind'],
                'ice' => (int)$t['ice'] === 1,
                'iceKg' => $t['ice_kg'] !== null ? (float)$t['ice_kg'] : null,
                'barrels' => $t['barrels'] !== null ? (float)$t['barrels'] : null,
                'boxesPerBarrel' => $t['boxes_per_barrel'] !== null ? (float)$t['boxes_per_barrel'] : null,
                'boxes' => $tBoxes,
                'kg' => round($tKg, 1),
                'amount' => round($tAmount, 2),
                'paid' => (int)($t['paid'] ?? 0) === 1,
                'paidOn' => $t['paid_on'] !== null ? (string)$t['paid_on'] : null,
                'paidAmount' => $t['paid_amount'] !== null ? round((float)$t['paid_amount'], 2) : 0.0,
                'receivableId' => !empty($t['receivable_id']) ? (int)$t['receivable_id'] : null,
                'left' => !empty($t['receivable_id']) && isset($dueLeft[(int)$t['receivable_id']])
                    ? round($dueLeft[(int)$t['receivable_id']], 2) : null,
                'receivableId' => $t['receivable_id'] !== null ? (int)$t['receivable_id'] : null,
                'note' => (string)($t['note'] ?? ''),
                'broker' => (string)($t['broker'] ?? ''),
                'commissionPct' => ($t['commission_pct'] !== null && $t['commission_pct'] !== '') ? (float)$t['commission_pct'] : null,
                'commissionFlat' => ($t['commission_flat'] !== null && $t['commission_flat'] !== '') ? (float)$t['commission_flat'] : null,
                // العمولة بتتحسب من الإجمالي دلوقتي، والصافي رقم لوحده عشان العمولة ما تنساش
                'commission' => $commission,
                'net' => round($tAmount - $commission, 2),
                // البيعة اللي القفل كتبها للعربية دي (لو الطلعة اتقفلت)
                'saleEntryId' => !empty($t['sale_entry_id']) ? (int)$t['sale_entry_id'] : null,
                'lines' => $linesOut,
            ];
            if ($isEmpty) {
                $emptyCount++;
                continue;
            }
            $loadedCount++;
            $dayBoxes += $tBoxes;
            $dayKg += $tKg;
            $dayAmount += $tAmount;
        }
        $gradesOut = [];
        foreach ($byGrade as $name => $v) {
            $gradesOut[] = ['grade' => $name, 'boxes' => $v['boxes'], 'kg' => round($v['kg'], 1)];
        }
        $out[] = [
            'id' => $hid,
            'date' => (string)$d['harvest_date'],
            'pondId' => (int)$d['pond_id'],
            'pond' => (string)($d['pond_name'] ?? ''),
            'note' => (string)($d['note'] ?? ''),
            'boxes' => $dayBoxes,
            'kg' => round($dayKg, 1),
            'boxKg' => (isset($d['box_kg']) && $d['box_kg'] !== null && (float)$d['box_kg'] > 0) ? (float)$d['box_kg'] : 25.0,
            'amount' => round($dayAmount, 2),
            'byGrade' => $gradesOut,
            'loadedTrucks' => $loadedCount,
            'emptyTrucks' => $emptyCount,
            // مقفولة يعني مبيعاتها اتكتبت على الدورة، ومش هتتكتب تاني
            'closed' => !empty($d['closed_at']),
            'closedAt' => !empty($d['closed_at']) ? (string)$d['closed_at'] : null,
            'trucks' => $trucksOut,
        ];
    }
    return $out;
}

// العربية اللي عليها فلوس: الفاتورة هي اللي بتتحول لاستحقاق على صاحبها. أي تعديل في سطورها
// بيظبط مبلغ الاستحقاق، لأن الاستحقاق اللي بيفضل على رقم قديم أسوأ من مفيش استحقاق.
function ff_harvest_sync_receivable(PDO $pdo, int $truckId): void {
    $st = $pdo->prepare('SELECT t.*, h.harvest_date, h.pond_id, h.farm_id FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id WHERE t.id = ?');
    $st->execute([$truckId]);
    $t = $st->fetch(PDO::FETCH_ASSOC);
    if (!$t) return;
    if ((int)($t['empty_truck'] ?? 0) === 1) return;
    $sum = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) FROM harvest_lines WHERE truck_id = ?');
    $sum->execute([$truckId]);
    $total = round((float)$sum->fetchColumn(), 2);
    $rid = !empty($t['receivable_id']) ? (int)$t['receivable_id'] : null;

    // عربية عليها حساب وملهاش حساب مسجل: يتعمل دلوقتي. من غير كده الفلوس اللي عليها
    // ما تظهرش في "ليه عند الناس" خالص، والرقم يبقى أقل من الحقيقة.
    if ($rid === null) {
        if ((int)$t['paid'] === 1 || $total <= 0) return;
        $pond = $pdo->prepare('SELECT name FROM ponds WHERE id = ?');
        $pond->execute([(int)$t['pond_id']]);
        $pondName = (string)($pond->fetchColumn() ?: '');
        $who = trim((string)$t['owner_name'] . (!empty($t['owner_phone']) ? ' · ' . $t['owner_phone'] : ''));
        $note = 'طلعة ' . $t['harvest_date'] . ($pondName !== '' ? ' · ' . $pondName : '') . ' · ' . (string)$t['owner_name'];
        $pdo->prepare('INSERT INTO receivables (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)')
            ->execute([(int)$t['farm_id'], $who, $total, 0, null, null, $note, ff_now()]);
        $newId = (int)$pdo->lastInsertId();
        $pdo->prepare('UPDATE harvest_trucks SET receivable_id = ? WHERE id = ?')->execute([$newId, $truckId]);
        return;
    }

    // عربية فضيت من السطور: الحساب بتاعها بيتشال، ما ينفعش يفضل حساب بصفر على اسم صاحبها
    if ($total <= 0) {
        $pdo->prepare('DELETE FROM receivables WHERE id = ?')->execute([$rid]);
        $pdo->prepare('UPDATE harvest_trucks SET receivable_id = NULL WHERE id = ?')->execute([$truckId]);
        return;
    }
    $pdo->prepare('UPDATE receivables SET amount = ? WHERE id = ?')->execute([$total, $rid]);
}

// البيعة اللي الطلعة كتبتها: مبلغها وكيلوها واسم مشتريها بيفضلوا متطابقين مع سطور العربية.
// لو السطور اتعدلت بعد القفل، سطر البيعة يتظبط معاها — رقمين مختلفين لنفس العربية أسوأ من مفيش رقم.
function ff_harvest_sync_sale(PDO $pdo, int $truckId): void {
    $st = $pdo->prepare('SELECT t.*, h.harvest_date FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id WHERE t.id = ?');
    $st->execute([$truckId]);
    $t = $st->fetch(PDO::FETCH_ASSOC);
    if (!$t || empty($t['sale_entry_id'])) return;
    $sum = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(CASE WHEN kg IS NOT NULL THEN kg ELSE boxes * COALESCE(box_kg, 0) END), 0) AS kg FROM harvest_lines WHERE truck_id = ?');
    $sum->execute([$truckId]);
    $row = $sum->fetch(PDO::FETCH_ASSOC);
    $amount = round((float)$row['amount'], 2);
    $kg = round((float)$row['kg'], 1);
    // العربية اللي فضيت أو ملهاش فلوس: سطر البيعة بتاعها بيتشال، عشان ما يفضلش بيع بصفر
    if ((int)($t['empty_truck'] ?? 0) === 1 || $amount <= 0) {
        $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([(int)$t['sale_entry_id']]);
        $pdo->prepare('UPDATE harvest_trucks SET sale_entry_id = NULL WHERE id = ?')->execute([$truckId]);
        return;
    }
    $title = 'طلعة ' . $t['harvest_date'] . ' · ' . (string)$t['owner_name'];
    $pdo->prepare('UPDATE entries SET amount = ?, kg = ?, unit_price = ?, party = ?, title = ? WHERE id = ?')
        ->execute([$amount, $kg, $kg > 0 ? round($amount / $kg, 2) : null, (string)$t['owner_name'], $title, (int)$t['sale_entry_id']]);
}

// قفل الطلعة: كل عربية محمّلة بتكتب بيعة على اسم مشتريها في دورة الحوض، فالفلوس تدخل
// «مبيعات» بدل ما الطلعة تفضل بره الحساب. القفل بيتعمل مرة واحدة، وبعدها السطور بتتظبط معاه.
function ff_harvest_close(PDO $pdo, int $farmId, int $harvestId, float $avgG = 0): array {
    $st = $pdo->prepare('SELECT * FROM harvests WHERE id = ? AND farm_id = ?');
    $st->execute([$harvestId, $farmId]);
    $h = $st->fetch(PDO::FETCH_ASSOC);
    if (!$h) ff_fail('الطلعة مش موجودة', 404);
    // الدورة اللي البيعة بتتسجل عليها: اللي الطلعة اتفتحت وهي شغالة، وإلا دورة الحوض الشغالة
    $cycleId = (int)($h['cycle_id'] ?? 0);
    // دورة مقفولة ما ينفعش تتكتب عليها بيعة جديدة: التقفيل بيثبّت أرقامها.
    // لو الطلعة اتفتحت على دورة قفلت، البيعة بتتسجل على دورة الحوض الشغالة دلوقتي.
    if ($cycleId > 0) {
        $chk = $pdo->prepare('SELECT status FROM cycles WHERE id = ?');
        $chk->execute([$cycleId]);
        if ((string)$chk->fetchColumn() === 'closed') $cycleId = 0;
    }
    if ($cycleId <= 0) {
        $cs = $pdo->prepare("SELECT id FROM cycles WHERE pond_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
        $cs->execute([(int)$h['pond_id']]);
        $cycleId = (int)($cs->fetchColumn() ?: 0);
    }
    if (!empty($h['closed_at'])) {
        return ['closed' => false, 'already' => true, 'sales' => [], 'harvests' => ff_harvests($pdo, $farmId), 'cycle_id' => $cycleId];
    }
    if ($cycleId <= 0) ff_fail('الطلعة دي على دورة مقفولة، ومفيش دورة شغالة على الحوض تتسجل عليها البيعة. ابدأ دورة الأول.');
    $day = null;
    foreach (ff_harvests($pdo, $farmId) as $d) {
        if ((int)$d['id'] === $harvestId) { $day = $d; break; }
    }
    // كل عربية محمّلة بتشيل سمك من الحوض: الكيلو ÷ متوسط الوزن. بنحسبهم كلهم
    // قبل أي كتابة، عشان لو الوزن مش معروف نوقف قبل ما نصّف الطلعة.
    $truckFish = [];
    // وزن اتكتب في شاشة قفل الطلعة: بيتسجل عينة قبل أي حساب
    if ($avgG > 0) ff_record_sample($pdo, $cycleId, $avgG, 'وزن اتكتب مع قفل الطلعة');
    $avgHarvest = $avgG > 0 ? $avgG : ff_avg_weight_g($pdo, $cycleId);
    foreach (($day['trucks'] ?? []) as $t) {
        if (!empty($t['empty']) || (float)$t['amount'] <= 0) continue;
        if (!empty($t['saleEntryId'])) continue;
        $kgT = (float)($t['kg'] ?? 0);
        if ($kgT <= 0) continue;
        if ($avgHarvest <= 0) {
            ff_fail('الطلعة بتشيل سمك من الحوض، ومتوسط الوزن لسه مش معروف. اكتب متوسط وزن السمكة بالجرام في الخانة اللي في الشاشة، وبعدها الطلعة تتقفل بعددها.', 409);
        }
        $truckFish[(int)$t['id']] = (int)round($kgT * 1000 / $avgHarvest);
    }
    $sales = [];
    foreach (($day['trucks'] ?? []) as $t) {
        if (!empty($t['empty']) || (float)$t['amount'] <= 0) continue;
        if (!empty($t['saleEntryId'])) continue;
        $title = 'طلعة ' . $day['date'] . ' · ' . (string)$t['owner'];
        $ins = $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, kg, unit_price, fish_count, credit, party, entry_date, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
        $ins->execute([$cycleId, 'sale', 'بيع', $title, (float)$t['amount'], (float)$t['kg'],
            (float)$t['kg'] > 0 ? round((float)$t['amount'] / (float)$t['kg'], 2) : null,
            $truckFish[(int)$t['id']] ?? null,
            0, (string)$t['owner'], $day['date'], ff_now()]);
        $eid = (int)$pdo->lastInsertId();
        $pdo->prepare('UPDATE harvest_trucks SET sale_entry_id = ? WHERE id = ?')->execute([$eid, (int)$t['id']]);
        $sales[] = ['truck_id' => (int)$t['id'], 'buyer' => (string)$t['owner'], 'amount' => round((float)$t['amount'], 2), 'kg' => round((float)$t['kg'], 1), 'entry_id' => $eid];
    }
    $pdo->prepare('UPDATE harvests SET closed_at = ?, cycle_id = ? WHERE id = ?')->execute([ff_now(), $cycleId, $harvestId]);
    return ['closed' => true, 'already' => false, 'sales' => $sales, 'harvests' => ff_harvests($pdo, $farmId), 'cycle_id' => $cycleId];
}

// مسح عربية أو مسح طلعة لازم يشيل الحسابات اللي العربية عملتها،
// وإلا يفضل في "ليه عند الناس" رقم عربية مش موجودة
function ff_harvest_drop_receivables(PDO $pdo, int $harvestId, ?int $truckId = null): void {
    if ($truckId !== null) {
        $st = $pdo->prepare('SELECT receivable_id FROM harvest_trucks WHERE id = ?');
        $st->execute([$truckId]);
        $rid = $st->fetchColumn();
        if ($rid) $pdo->prepare('DELETE FROM receivables WHERE id = ?')->execute([(int)$rid]);
        return;
    }
    $st = $pdo->prepare('SELECT receivable_id FROM harvest_trucks WHERE harvest_id = ? AND receivable_id IS NOT NULL');
    $st->execute([$harvestId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $rid) {
        $pdo->prepare('DELETE FROM receivables WHERE id = ?')->execute([(int)$rid]);
    }
}

// ---- الفلوس: دفعة بتتسجل بمين دفع، وبإيد مين وصلت، وإيصال ----------------
// السؤال اللي بيوجع الفلاح مش "كام" بس، هو "الفلوس فين وديت مين". عشان كده كل دفعة
// ليها مستلم بالاسم، والتسليم بين الأشخاص سجل لوحده، واللي في الإيد = وصل له − سلّم.
function ff_payments(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM payments WHERE farm_id = ? ORDER BY paid_on DESC, id DESC');
    $st->execute([$farmId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'payer' => (string)$r['payer'],
            'amount' => round((float)$r['amount'], 2),
            'date' => (string)$r['paid_on'],
            'method' => (string)$r['method'],
            'receivedBy' => (string)$r['received_by'],
            'receivableId' => $r['receivable_id'] !== null ? (int)$r['receivable_id'] : null,
            'payableId' => isset($r['payable_id']) && $r['payable_id'] !== null ? (int)$r['payable_id'] : null,
            'direction' => (string)($r['direction'] ?? 'in'),
            'note' => (string)($r['note'] ?? ''),
        ];
    }
    return $out;
}

function ff_handovers(PDO $pdo, int $farmId): array {
    $st = $pdo->prepare('SELECT * FROM handovers WHERE farm_id = ? ORDER BY on_date DESC, id DESC');
    $st->execute([$farmId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[] = [
            'id' => (int)$r['id'],
            'from' => (string)$r['from_person'],
            'to' => (string)$r['to_person'],
            'amount' => round((float)$r['amount'], 2),
            'date' => (string)$r['on_date'],
            'note' => (string)($r['note'] ?? ''),
        ];
    }
    return $out;
}

// اللي في إيد كل واحد: وصل له من دفعات، ناقص اللي سلّمه، وزايد اللي حد سلّمه له.
function ff_cash_hands(PDO $pdo, int $farmId): array {
    $people = [];
    $add = function (string $name) use (&$people): void {
        $n = trim($name);
        if ($n === '') return;
        if (!isset($people[$n])) $people[$n] = ['name' => $n, 'received' => 0.0, 'handedOver' => 0.0, 'taken' => 0.0, 'paid' => 0.0];
    };
    // كل دفعة بتحرك إيد واحد: اللي استلم الفلوس بتزيد إيده، واللي دفع بتقل إيده.
    // الدفعة الخارجة (سداد مورد): اللي دفع هو اللي إيده بتقل، والمورد ما يبقاش
    // صاحب إيد في المزرعة — كان بيفضل في القايمة بإيد بالسالب.
    foreach (ff_payments($pdo, $farmId) as $p) {
        if (($p['direction'] ?? 'in') === 'out') {
            $who = trim((string)($p['payer'] ?? ''));
            if ($who !== '') {
                $add($who);
                $people[$who]['paid'] = ($people[$who]['paid'] ?? 0) + $p['amount'];
            }
            continue;
        }
        $add($p['receivedBy']);
        $people[$p['receivedBy']]['received'] += $p['amount'];
    }
    foreach (ff_handovers($pdo, $farmId) as $h) {
        $add($h['from']);
        $add($h['to']);
        $people[$h['from']]['handedOver'] += $h['amount'];
        $people[$h['to']]['taken'] += $h['amount'];
    }
    // عمولة صاحب المزرعة: فلوس وصلت له فعلاً، فبتدخل إيده (مش دفعة على عميل)
    try {
        $ow = $pdo->prepare('SELECT owner FROM farms WHERE id = ?');
        $ow->execute([$farmId]);
        $ownerName = trim((string)$ow->fetchColumn());
        if ($ownerName !== '') {
            $cq = $pdo->prepare("SELECT COALESCE(SUM(e.commission),0) FROM entries e JOIN cycles c ON c.id = e.cycle_id WHERE c.farm_id = ? AND e.commission IS NOT NULL AND (e.commission_to IS NULL OR TRIM(e.commission_to) = '')");
            $cq->execute([$farmId]);
            $com = (float)$cq->fetchColumn();
            if ($com > 0) {
                $add($ownerName);
                $people[$ownerName]['received'] += $com;
            }
        }
    } catch (Throwable $e) { /* لو الحساب مش متاح، الكاش يفضل زي ما هو */ }
    $out = [];
    foreach ($people as $p) {
        $p['inHand'] = round($p['received'] + $p['taken'] - $p['handedOver'] - ($p['paid'] ?? 0), 2);
        $p['received'] = round($p['received'], 2);
        $p['paid'] = round($p['paid'] ?? 0, 2);
        $p['handedOver'] = round($p['handedOver'], 2);
        $p['taken'] = round($p['taken'], 2);
        $out[] = $p;
    }
    usort($out, function ($a, $b) { return $b['inHand'] <=> $a['inHand']; });
    return $out;
}

// ---- الموردين: رصيد واحد لكل مورد بدل صفوف ديون متفرقة -------------------------
// المورد بيتعرف بالاسم. أي دين أو نقلة علف باسمه بتتربط بيه، والرصيد =
// اللي عليه من ديون مفتوحة، مش مجموع كل حاجة اتسجلت.
function ff_supplier_id(PDO $pdo, int $farmId, string $name): ?int {
    $name = trim($name);
    if ($name === '') return null;
    $st = $pdo->prepare('SELECT id FROM suppliers WHERE farm_id = ? AND name = ?');
    $st->execute([$farmId, $name]);
    $id = $st->fetchColumn();
    if ($id) return (int)$id;
    $pdo->prepare('INSERT INTO suppliers (farm_id, name, created_at) VALUES (?,?,?)')->execute([$farmId, $name, ff_now()]);
    return (int)$pdo->lastInsertId();
}

// ربط اللي اتسجل قبل كده: ديون ونقلات بأسماء موردين
function ff_suppliers_sync(PDO $pdo, int $farmId): void {
    $pdo->prepare('SELECT 1')->execute();
    $names = [];
    $q1 = $pdo->prepare('SELECT DISTINCT who FROM payables WHERE farm_id = ? AND who IS NOT NULL AND who <> ""');
    $q1->execute([$farmId]);
    foreach ($q1->fetchAll(PDO::FETCH_COLUMN) as $n) $names[trim((string)$n)] = true;
    $q2 = $pdo->prepare('SELECT DISTINCT who FROM feed_moves WHERE farm_id = ? AND who IS NOT NULL AND who <> ""');
    $q2->execute([$farmId]);
    foreach ($q2->fetchAll(PDO::FETCH_COLUMN) as $n) $names[trim((string)$n)] = true;
    foreach (array_keys($names) as $n) {
        if ($n === '') continue;
        $sid = ff_supplier_id($pdo, $farmId, $n);
        $pdo->prepare('UPDATE payables SET supplier_id = ? WHERE farm_id = ? AND who = ? AND (supplier_id IS NULL OR supplier_id = 0)')->execute([$sid, $farmId, $n]);
        $pdo->prepare('UPDATE feed_moves SET supplier_id = ? WHERE farm_id = ? AND who = ? AND (supplier_id IS NULL OR supplier_id = 0)')->execute([$sid, $farmId, $n]);
    }
}

function ff_suppliers(PDO $pdo, int $farmId): array {
    $sup = $pdo->prepare('SELECT * FROM suppliers WHERE farm_id = ? ORDER BY name');
    $sup->execute([$farmId]);
    $rows = $sup->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) return [];
    $payBy = [];
    $st = $pdo->prepare('SELECT * FROM payables WHERE farm_id = ? ORDER BY (due_date IS NULL), due_date, id');
    $st->execute([$farmId]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $p) {
        $payBy[(int)($p['supplier_id'] ?? 0)][] = [
            'id' => (int)$p['id'],
            'amount' => round((float)$p['amount'], 2),
            'paidAmount' => round((float)$p['paid_amount'], 2),
            'remaining' => round((float)$p['amount'] - (float)$p['paid_amount'], 2),
            'due' => $p['due_date'],
            'note' => (string)($p['note'] ?? ''),
            'date' => substr((string)$p['created_at'], 0, 10),
        ];
    }
    $movBy = [];
    $st2 = $pdo->prepare('SELECT * FROM feed_moves WHERE farm_id = ? ORDER BY move_date DESC, id DESC');
    $st2->execute([$farmId]);
    foreach ($st2->fetchAll(PDO::FETCH_ASSOC) as $m) {
        $movBy[(int)($m['supplier_id'] ?? 0)][] = [
            'id' => (int)$m['id'],
            'kind' => (string)$m['kind'],
            'feed' => (string)$m['feed_name'],
            'sacks' => (float)$m['sacks'],
            'sackKg' => (float)$m['sack_kg'],
            'kg' => (float)$m['kg'],
            'price' => (float)$m['price'],
            'date' => (string)$m['move_date'],
            'payableId' => $m['payable_id'] !== null ? (int)$m['payable_id'] : null,
        ];
    }
    $out = [];
    foreach ($rows as $r) {
        $id = (int)$r['id'];
        $pays = $payBy[$id] ?? [];
        $movs = $movBy[$id] ?? [];
        $owed = 0.0; $paid = 0.0;
        foreach ($pays as $p) { $owed += $p['amount']; $paid += $p['paidAmount']; }
        $out[] = [
            'id' => $id,
            'name' => (string)$r['name'],
            'phone' => (string)($r['phone'] ?? ''),
            'owed' => round($owed, 2),
            'paid' => round($paid, 2),
            'balance' => round($owed - $paid, 2),
            'payables' => $pays,
            'moves' => $movs,
        ];
    }
    usort($out, function ($a, $b) { return $b['balance'] <=> $a['balance']; });
    return $out;
}

// قوايم المزرعة مجمّعة بالنوع. inactive بيفضل موجود عشان الشاشة تعرضه وتقدر ترجّعه
function ff_lists(PDO $pdo, int $farmId): array {
    $out = [];
    try {
        $st = $pdo->prepare('SELECT id, kind, name, sort, active FROM farm_lists WHERE farm_id = ? ORDER BY kind, sort, id');
        $st->execute([$farmId]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $out[$r['kind']][] = ['id' => (int)$r['id'], 'name' => (string)$r['name'], 'active' => (int)$r['active'] === 1];
        }
    } catch (Throwable $e) { /* الجدول لسه بيتعمل */ }
    return $out;
}


// ── المستحق كبند تكلفة: القرار في مكان واحد بس ─────────────────────────────
// FF_OBLIGATION_AS_COST = false: الدفعة على المستحق بتحرك الخزنة بس، وما بتدخلش
// في تكلفة الدورة (الوضع الحالي). = true: بتتسجل مصروف مرة واحدة في الدورة
// الشغالة وقت الدفع، وبتتشال لو الدفعة اتشالت. مفيش مكان تاني بياخد القرار ده.
const FF_OBLIGATION_AS_COST = false;

function ff_obligation_cost_apply(PDO $pdo, int $farmId, array $ob, float $amount, string $date, string $hand): ?int
{
    if (!FF_OBLIGATION_AS_COST || $amount <= 0) return null;
    $cy = $pdo->prepare("SELECT id FROM cycles WHERE farm_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1");
    $cy->execute([$farmId]);
    $cycleId = (int)$cy->fetchColumn();
    if (!$cycleId) return null; // مفيش دورة شغالة: ما نعلّقهاش على دورة مقفولة
    $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, party, note, entry_date, obligation_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        ->execute([$cycleId, 'expense', 'مستحقات', (string)$ob['title'], $amount, $hand, 'سداد: ' . $ob['title'], $date, (int)$ob['id'], ff_now()]);
    return (int)$pdo->lastInsertId();
}

function ff_obligation_cost_remove(PDO $pdo, int $farmId, int $obligationId): void
{
    if (!FF_OBLIGATION_AS_COST) return;
    $pdo->prepare('DELETE FROM entries WHERE obligation_id = ? AND cycle_id IN (SELECT id FROM cycles WHERE farm_id = ?)')
        ->execute([$obligationId, $farmId]);
}
