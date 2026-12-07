<?php
// تركيب النسخة v2: ينشئ الجداول ويحط المستخدم والمزرعة النموذجية.
// الاستخدام مرة واحدة:  /v2/api/install.php?key=المفتاح
require_once __DIR__ . '/lib2.php';

header('Content-Type: text/html; charset=utf-8');
$c = ff_config();

if (file_exists(__DIR__ . '/installed.lock')) {
    http_response_code(403);
    echo '<p dir="rtl">التركيب اتعمل خلاص. لو عايز تعيده، امسح الملف installed.lock من السيرفر.</p>';
    exit;
}
if (($_GET['key'] ?? '') !== $c['install_key'] || $c['install_key'] === 'CHANGE_ME_INSTALL_KEY') {
    http_response_code(403);
    echo '<p dir="rtl">مفتاح التركيب غلط أو مش متظبط في config.php.</p>';
    exit;
}

try {
    $pdo = ff_db();
} catch (Throwable $e) {
    http_response_code(500);
    echo '<p dir="rtl">مش عارف أوصل لقاعدة البيانات: ' . htmlspecialchars($e->getMessage()) . '</p>';
    exit;
}

$tables = ['users', 'sessions', 'farms', 'ponds', 'cycles', 'entries', 'obligations',
    'machines', 'fuel_logs', 'services', 'incidents', 'receivables', 'payables', 'partners', 'settlements'];
$missing = [];
foreach ($tables as $t) {
    try { $pdo->query("SELECT 1 FROM $t LIMIT 1"); } catch (Throwable $e) { $missing[] = $t; }
}
if ($missing) {
    http_response_code(500);
    echo '<p dir="rtl">جداول ناقصة: ' . htmlspecialchars(implode(', ', $missing)) . '</p>';
    exit;
}

$st = $pdo->prepare('SELECT id FROM users WHERE username = ?');
$st->execute([$c['admin_user']]);
if (!$st->fetch()) {
    $pdo->prepare('INSERT INTO users (username, pass_hash, display_name, role, created_at) VALUES (?,?,?,?,?)')
        ->execute([$c['admin_user'], password_hash($c['admin_pass'], PASSWORD_DEFAULT), 'أسامة', 'owner', ff_now()]);
}

$farm = $pdo->query('SELECT id FROM farms ORDER BY id LIMIT 1')->fetch(PDO::FETCH_ASSOC);
$seeded = false;
if (!$farm) {
    ob_start();
    include __DIR__ . '/seed.php';
    ob_end_clean();
    $seeded = true;
}

file_put_contents(__DIR__ . '/installed.lock', date('c'));
echo '<div dir="rtl" style="font-family:system-ui;line-height:2">'
    . '<h2>تم التركيب</h2>'
    . '<p>الجداول: ' . count($tables) . ' كلها موجودة.</p>'
    . '<p>المستخدم: <b>' . htmlspecialchars($c['admin_user']) . '</b></p>'
    . '<p>' . ($seeded ? 'المزرعة النموذجية اتزرعت بأرقام الدورة الكاملة.' : 'فيه بيانات موجودة، مضفتش مزرعة جديدة.') . '</p>'
    . '<p>افتح التطبيق من /v2/ وادخل بنفس المستخدم وكلمة السر اللي في config.php.</p>'
    . '<p style="color:#a33">امسح ملف install.php من السيرفر بعد كده.</p></div>';
