<?php
// Seeds the admin user and one example farm. Run: php api/seed.php
require_once __DIR__ . '/lib.php';

$c = ff_config();
$pdo = ff_db();

$st = $pdo->prepare('SELECT id FROM users WHERE username = ?');
$st->execute([$c['admin_user']]);
if (!$st->fetch()) {
    $pdo->prepare('INSERT INTO users (username, pass_hash, display_name, role, created_at) VALUES (?,?,?,?,?)')
        ->execute([$c['admin_user'], password_hash($c['admin_pass'], PASSWORD_DEFAULT), 'أسامة', 'owner', ff_now()]);
    echo "user created\n";
} else {
    echo "user exists\n";
}

$farm = $pdo->query('SELECT * FROM farms ORDER BY id LIMIT 1')->fetch(PDO::FETCH_ASSOC);
if ($farm) {
    echo "farm exists, skipping demo data\n";
    exit(0);
}

$pdo->prepare('INSERT INTO farms (name, place, created_at) VALUES (?,?,?)')
    ->execute(['مزرعة أبو عمر', 'طنطا', ff_now()]);
$farmId = (int)$pdo->lastInsertId();

$pond = $pdo->prepare('INSERT INTO ponds (farm_id, name, feddan, species, notes, created_at) VALUES (?,?,?,?,?,?)');
$pond->execute([$farmId, 'حوض ١', 5, 'بلطي', null, ff_now()]);
$p1 = (int)$pdo->lastInsertId();
$pond->execute([$farmId, 'حوض ٢', 3, 'بلطي + بوري', null, ff_now()]);
$p2 = (int)$pdo->lastInsertId();

$cyc = $pdo->prepare('INSERT INTO cycles (farm_id, pond_id, name, start_date, end_date, status, stocked_count, last_sample_date, last_sample_weight_g, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
$cyc->execute([$farmId, $p1, 'دورة بلطي مارس', '2026-03-08', '2026-07-12', 'closed', 15000, null, null, ff_now()]);
$c1 = (int)$pdo->lastInsertId();
$cyc->execute([$farmId, $p2, 'دورة سبتمبر', '2026-09-12', null, 'running', 9000, '2026-12-01', 250, ff_now()]);
$c2 = (int)$pdo->lastInsertId();

$e = $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, kg, unit_price, fish_count, credit, note, entry_date, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
$rows = [
    [$c1, 'stock', 'إصبعية', 'إصبعية بلطي 15 ألف', 18250, null, 1150, 15000, 0, '1150 جنيه للألف + ألف نقل', '2026-03-08'],
    [$c1, 'expense', 'إيجار', 'إيجار الموسم', 25000, null, null, null, 0, '5 فدان × 12 ألف في السنة، 5 شهور', '2026-03-01'],
    [$c1, 'feed', 'علف', 'علف 2 طن', 53000, 2000, 26.5, null, 0, null, '2026-03-15'],
    [$c1, 'expense', 'أدوية', 'أدوية وجير', 6500, null, null, null, 0, null, '2026-03-20'],
    [$c1, 'feed', 'علف', 'علف 2 طن', 54000, 2000, 27, null, 0, null, '2026-04-02'],
    [$c1, 'expense', 'سولار', 'سولار 400 لتر', 8200, 400, 20.5, null, 0, null, '2026-04-05'],
    [$c1, 'feed', 'علف', 'علف 2 طن', 55000, 2000, 27.5, null, 0, null, '2026-04-22'],
    [$c1, 'expense', 'عمالة', 'عمالة أبريل', 9000, null, null, null, 0, null, '2026-04-30'],
    [$c1, 'expense', 'صيانة', 'خراطيم وموتور', 4200, null, null, null, 0, null, '2026-05-10'],
    [$c1, 'feed', 'علف', 'علف 2 طن', 55000, 2000, 27.5, null, 0, null, '2026-05-12'],
    [$c1, 'expense', 'سولار', 'سولار 300 لتر', 6150, 300, 20.5, null, 0, null, '2026-05-18'],
    [$c1, 'loss', 'كارثة', 'نافق بعد موجة حر', 14850, null, 62, 900, 0, '900 سمكة، الوزن التقريبي 300 جرام', '2026-05-24'],
    [$c1, 'feed', 'علف', 'علف طن ونص', 42000, 1500, 28, null, 0, null, '2026-06-01'],
    [$c1, 'loss', 'كارثة', 'سرقة سولار', 1230, 60, 20.5, null, 0, '60 لتر من الموتور', '2026-06-12'],
    [$c1, 'feed', 'علف', 'علف 800 كجم', 22400, 800, 28, null, 0, null, '2026-06-18'],
    [$c1, 'expense', 'سولار', 'سولار 200 لتر', 4100, 200, 20.5, null, 0, null, '2026-06-20'],
    [$c1, 'feed', 'علف', 'علف 500 كجم', 14000, 500, 28, null, 0, null, '2026-06-28'],
    [$c1, 'sale', 'بيع', 'بيع أول', 186000, 3000, 62, 5800, 0, null, '2026-06-28'],
    [$c1, 'expense', 'عمالة', 'عمالة يونيو', 9000, null, null, null, 0, null, '2026-06-30'],
    [$c1, 'expense', 'حصاد ونقل', 'حصاد ونقل وتلج', 9500, null, null, null, 0, null, '2026-07-02'],
    [$c1, 'sale', 'بيع', 'بيع تاني', 166400, 2600, 64, 5100, 0, null, '2026-07-05'],
    [$c1, 'sale', 'بيع', 'بيع تالت', 105600, 1600, 66, 3200, 1, 'آجل على تاجر المحلة', '2026-07-12'],
    [$c2, 'expense', 'أدوية', 'جير وتعقيم', 3500, null, null, null, 0, null, '2026-09-05'],
    [$c2, 'stock', 'إصبعية', 'إصبعية بلطي 7 آلاف', 8400, null, 1200, 7000, 0, null, '2026-09-12'],
    [$c2, 'stock', 'إصبعية', 'إصبعية بوري 2 ألف', 2400, null, 1200, 2000, 0, 'بوري مع البلطي في نفس الحوض', '2026-09-12'],
    [$c2, 'feed', 'علف', 'علف 800 كجم', 22400, 800, 28, null, 0, null, '2026-09-22'],
    [$c2, 'feed', 'علف', 'علف طن', 28500, 1000, 28.5, null, 0, null, '2026-10-12'],
    [$c2, 'expense', 'عمالة', 'عمالة أكتوبر', 6000, null, null, null, 0, null, '2026-10-31'],
    [$c2, 'feed', 'علف', 'علف طن', 29000, 1000, 29, null, 0, null, '2026-11-02'],
    [$c2, 'expense', 'سولار', 'سولار 250 لتر', 5125, 250, 20.5, null, 0, null, '2026-11-15'],
    [$c2, 'feed', 'علف', 'علف 900 كجم', 26100, 900, 29, null, 0, null, '2026-11-26'],
];
foreach ($rows as $r) $e->execute(array_merge($r, [ff_now()]));

$o = $pdo->prepare('INSERT INTO obligations (farm_id, title, amount, due_date, lead_days, paid, note, created_at) VALUES (?,?,?,?,?,?,?,?)');
$o->execute([$farmId, 'قسط الموتور', 12500, '2027-02-15', 30, 0, null, ff_now()]);
$o->execute([$farmId, 'إيجار الأرض (8 أفدنة)', 60000, '2027-03-01', 60, 0, null, ff_now()]);
$o->execute([$farmId, 'رخصة المزرعة', 16000, '2027-04-30', 60, 0, null, ff_now()]);

echo "seeded: farm $farmId, ponds $p1/$p2, cycles $c1/$c2, entries " . count($rows) . "\n";

// ---- machines, diesel and service --------------------------------------------
$m = $pdo->prepare('INSERT INTO machines (farm_id, name, pond_id, hp, kind, hours, note, created_at) VALUES (?,?,?,?,?,?,?,?)');
$m->execute([$farmId, 'موتور 12 حصان', $p1, 12, 'motor', 0, null, ff_now()]);
$m1 = (int)$pdo->lastInsertId();
$m->execute([$farmId, 'موتور 8 حصان', $p2, 8, 'motor', 0, null, ff_now()]);
$m2 = (int)$pdo->lastInsertId();
$m->execute([$farmId, 'مولد كهربا', null, 0, 'generator', 0, 'للمزرعة كلها', ff_now()]);
$m3 = (int)$pdo->lastInsertId();

$f = $pdo->prepare('INSERT INTO fuel_logs (machine_id, liters, price_per_liter, amount, hours, entry_date, note, created_at) VALUES (?,?,?,?,?,?,?,?)');
$f->execute([$m1, 1500, 20.5, 30750, 620, '2026-05-01', null, ff_now()]);
$f->execute([$m1, 1480, 20.5, 30340, 620, '2026-09-01', null, ff_now()]);
$f->execute([$m2, 820, 20.5, 16810, 430, '2026-06-01', null, ff_now()]);
$f->execute([$m2, 820, 20.5, 16810, 430, '2026-10-01', null, ff_now()]);
$f->execute([$m3, 520, 20.5, 10660, 210, '2026-07-01', null, ff_now()]);

$sv = $pdo->prepare('INSERT INTO services (machine_id, kind, amount, entry_date, next_due, note, created_at) VALUES (?,?,?,?,?,?,?)');
$sv->execute([$m1, 'service', 1800, '2026-11-20', '2027-02-20', 'تغيير زيت وفلتر', ff_now()]);
$sv->execute([$m2, 'service', 2400, '2026-10-02', '2027-01-02', 'طقم كراسي', ff_now()]);
$sv->execute([$m3, 'service', 900, '2026-09-15', '2026-12-15', 'صيانة دورية', ff_now()]);

// ---- incidents: the same two losses that sit inside the closed cycle's cost ----
$i = $pdo->prepare('INSERT INTO incidents (farm_id, cycle_id, kind, title, value, detail, entry_date, created_at) VALUES (?,?,?,?,?,?,?,?)');
$i->execute([$farmId, $c1, 'نفوق', 'نفوق بعد تعقيم', 9600, 'من 900 سمكة نافقة في الدورة', '2026-04-02', ff_now()]);
$i->execute([$farmId, $c1, 'نفوق', 'نافق بعد موجة حر', 5250, 'من 900 سمكة نافقة في الدورة', '2026-05-24', ff_now()]);
$i->execute([$farmId, $c1, 'سرقة', 'سرقة سولار', 1230, '60 لتر من تنك الموتور', '2026-06-12', ff_now()]);

// ---- receivables and payables -------------------------------------------------
$r = $pdo->prepare('INSERT INTO receivables (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)');
$r->execute([$farmId, 'تاجر السوق — الحاج سيد', 105600, 0, '2026-12-20', $c1, 'آجل على تاجر المحلة', ff_now()]);
$r->execute([$farmId, 'مطعم البحيرة', 18400, 0, '2026-12-28', $c1, null, ff_now()]);

$pay = $pdo->prepare('INSERT INTO payables (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)');
$pay->execute([$farmId, 'مورد العلف — الأمل', 42000, 0, '2026-12-18', $c2, 'علف نوفمبر', ff_now()]);
$pay->execute([$farmId, 'ورشة الموتور', 6500, 0, '2026-12-30', null, 'صيانة', ff_now()]);

// ---- partner ------------------------------------------------------------------
$pt = $pdo->prepare('INSERT INTO partners (farm_id, name, share_pct, created_at) VALUES (?,?,?,?)');
$pt->execute([$farmId, 'الحاج محمود', 50, ff_now()]);
$partnerId = (int)$pdo->lastInsertId();
$pdo->prepare('INSERT INTO settlements (cycle_id, partner_id, advances, note, created_at) VALUES (?,?,?,?,?)')
    ->execute([$c1, $partnerId, 15000, 'مسحوبات على حساب نصيبه', ff_now()]);

echo "seeded modules: machines $m1/$m2/$m3, partner $partnerId\n";

