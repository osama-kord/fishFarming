<?php
// الأخطاء تروح اللوج مش على الشاشة: أي رسالة فيها مسار أو استعلام تكفي حد يشوفها
@ini_set('display_errors', '0');
@ini_set('log_errors', '1');
error_reporting(E_ALL);
// أي طلب جاي على http يتحول https قبل أي كود تاني، وكلمة السر ما تسافرش في التكلم عادي.
// بنشوف كذا إشارة قبل ما نحول، عشان السيرفر ده ورا بروكسي وممكن ما يقراش HTTPS لوحده.
$ff_secure = (($_SERVER['HTTPS'] ?? '') === 'on')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
    || ((($_SERVER['SERVER_PORT'] ?? '') == 443));
if (!$ff_secure) {
    $ff_host = $_SERVER['HTTP_HOST'] ?? 'aquapilot.nfy.fyi';
    $ff_uri = $_SERVER['REQUEST_URI'] ?? '/';
    header('Location: https://' . $ff_host . $ff_uri, true, 301);
    exit;
}
header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
require_once __DIR__ . '/lib.php';
require_once __DIR__ . '/lib2.php';

$c = ff_config();
if ($c['allowed_origin'] !== '') {
    header('Access-Control-Allow-Origin: ' . $c['allowed_origin']);
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = preg_replace('#^/index\.php#', '', $path);
$path = '/' . trim($path, '/');
$parts = $path === '/' ? [] : explode('/', trim($path, '/'));
// يعمل في أي مسار فرعي: /api/bootstrap أو /v2/api/bootstrap
$apiAt = array_search('api', $parts, true);
if ($apiAt !== false) $parts = array_slice($parts, $apiAt + 1);
$r = $parts[0] ?? '';
$id = isset($parts[1]) ? (int)$parts[1] : null;

$pdo = ff_db();

// health: بيفيد المراقبة، وبيرجع الحاجات التقنية للمستخدم المسجّل بس
if ($r === 'health') {
    ff_json(ff_current_user() ? ['ok' => true, 'time' => ff_now(), 'driver' => $c['driver']] : ['ok' => true]);
}

if ($r === 'login' && $method === 'POST') {
    $b = ff_body();
    $username = trim((string)($b['username'] ?? ''));
    $password = (string)($b['password'] ?? '');
    $st = $pdo->prepare('SELECT * FROM users WHERE username = ?');
    $st->execute([$username]);
    $u = $st->fetch(PDO::FETCH_ASSOC);
    if (!$u || !password_verify($password, $u['pass_hash'])) {
        usleep(300000);
        ff_fail('اسم المستخدم أو كلمة السر غلط', 401);
    }
    $token = bin2hex(random_bytes(24));
    $exp = gmdate('c', time() + 60 * 60 * 24 * 30);
    $pdo->prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)')
        ->execute([$token, $u['id'], ff_now(), $exp]);
    setcookie('ff_token', $token, [
        'expires' => time() + 60 * 60 * 24 * 30,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (($_SERVER['HTTPS'] ?? '') === 'on'),
    ]);
    ff_json(['token' => $token, 'user' => ['id' => (int)$u['id'], 'username' => $u['username'], 'display_name' => $u['display_name'], 'role' => $u['role']]]);
}

if ($r === 'logout' && $method === 'POST') {
    $t = ff_token_from_request();
    if ($t) $pdo->prepare('DELETE FROM sessions WHERE token = ?')->execute([$t]);
    // نفس صفات الكوكي الأصلية، وإلا المتصفح بيرفض المسح ويفضل داخل
    setcookie('ff_token', '', [
        'expires' => time() - 3600,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (($_SERVER['HTTPS'] ?? '') === 'on'),
    ]);
    ff_json(['ok' => true]);
}

if ($r === 'me') {
    ff_json(['user' => ff_require_user()]);
}

if ($r === 'bootstrap') {
    ff_require_user();
    $farm = ff_farm_row($pdo);
    // كل مزارع الحساب: عشان يبدّل بينهم من غير ما يخرج ويدخل تاني
    $farmsList = [];
    foreach ($pdo->query('SELECT f.id, f.name, f.place, (SELECT COUNT(*) FROM ponds p WHERE p.farm_id = f.id) AS pond_count FROM farms f ORDER BY f.id')->fetchAll(PDO::FETCH_ASSOC) as $fr) {
        $farmsList[] = ['id' => (int)$fr['id'], 'name' => $fr['name'], 'place' => (string)$fr['place'], 'ponds' => (int)$fr['pond_count']];
    }
    if (!$farm) ff_json(['farm' => null, 'farms' => $farmsList, 'ponds' => [], 'cycles' => [], 'obligations' => []]);
    $ponds = $pdo->prepare('SELECT * FROM ponds WHERE farm_id = ? ORDER BY id');
    $ponds->execute([$farm['id']]);
    // المتوصلين مع بعض جسم مية واحد: المجموعات بتتحسب من الأحواض نفسها،
    // ووضع المزرعة اللي بيظهر هو اللي الأحواض بتقوله مش العكس.
    $pondRows = $ponds->fetchAll(PDO::FETCH_ASSOC);
    $chainInfo = ff_pond_chains($pdo, (int)$farm['id']);
    $farm['pond_mode'] = ff_pond_mode_of($chainInfo['chains'], count($pondRows));
    $pondsOut = [];
    foreach ($pondRows as $pr) {
        $ci = $chainInfo['ponds'][(int)$pr['id']] ?? null;
        $pr['group_key'] = $ci ? (int)$ci['key'] : null;
        $pr['group_ids'] = $ci ? $ci['ids'] : [(int)$pr['id']];
        $pr['group_names'] = $ci ? $ci['names'] : [(string)$pr['name']];
        $pr['group_size'] = $ci ? (int)$ci['size'] : 1;
        $pr['open_next'] = (int)($pr['open_next'] ?? 0);
        // النوع كقايمة كمان، عشان الشاشة تعرضه شرائح مش نص
        $pr['species_list'] = array_values(array_filter(array_map('trim', explode('+', (string)$pr['species'])), function ($x) { return $x !== ''; }));
        $pondsOut[] = $pr;
    }
    $cycles = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? ORDER BY id');
    $cycles->execute([$farm['id']]);
    $obs = $pdo->prepare('SELECT * FROM obligations WHERE farm_id = ? ORDER BY due_date');
    $obs->execute([$farm['id']]);
    $cyclesOut = [];
    $closed = null;
    $running = null;
    foreach ($cycles->fetchAll(PDO::FETCH_ASSOC) as $cy) {
        $payload = ff_cycle_payload($cy);
        $cyclesOut[] = $payload;
        if ($cy['status'] === 'closed') $closed = $payload;
        else $running = $payload;
    }
    // كل مجموعة: أحواضها، والدورة الشغالة عليها لو فيه
    $groupsOut = [];
    foreach ($chainInfo['chains'] as $ckey => $ch) {
        $runCy = null;
        foreach ($cyclesOut as $cp) {
            $cy = $cp['cycle'] ?? [];
            if (($cy['status'] ?? '') !== 'running') continue;
            $byGroup = isset($cy['group_key']) && (int)$cy['group_key'] === (int)$ckey;
            $byPond = count($ch['ids']) === 1 && isset($cy['pond_id']) && (int)$cy['pond_id'] === (int)$ch['ids'][0];
            if ($byGroup || $byPond) $runCy = $cy;
        }
        $groupsOut[] = [
            'key' => (int)$ckey, 'ids' => $ch['ids'], 'names' => $ch['names'], 'size' => count($ch['ids']),
            'running_cycle_id' => $runCy['id'] ?? null, 'running_cycle_name' => $runCy['name'] ?? null,
        ];
    }
    $obligations = $obs->fetchAll(PDO::FETCH_ASSOC);
    // المستحق: اتدفع منه كام فعلاً = مجموع الدفعات المربوطة بيه، والباقي = المبلغ ناقصهم
    $obPaid = $pdo->prepare('SELECT obligation_id, COALESCE(SUM(amount), 0) AS paid FROM payments WHERE farm_id = ? AND obligation_id IS NOT NULL GROUP BY obligation_id');
    $obPaid->execute([(int)$farm['id']]);
    $obPaidMap = [];
    foreach ($obPaid->fetchAll(PDO::FETCH_ASSOC) as $obp) $obPaidMap[(int)$obp['obligation_id']] = (float)$obp['paid'];
    foreach ($obligations as $k => $ob) {
        $paidSoFar = $obPaidMap[(int)$ob['id']] ?? 0.0;
        $obligations[$k]['paid_amount'] = $paidSoFar;
        $obligations[$k]['left_amount'] = max(0, (float)$ob['amount'] - $paidSoFar);
    }
    ff_json(array_merge([
        'farm' => $farm,
        'farms' => $farmsList,
        'me' => ff_current_user(),
        'ponds' => $pondsOut,
        'groups' => $groupsOut,
        'cycles' => $cyclesOut,
        'closedCycleId' => $closed['cycle']['id'] ?? null,
        'obligations' => $obligations,
        'species' => ff_fish_types($pdo, (int)$farm['id']),
        'fishTypes' => ff_fish_types($pdo, (int)$farm['id']),
        'lists' => ff_lists($pdo, (int)$farm['id']),
    ], ff_extra($pdo, (int)$farm['id'], $closed, $running)));
}

// المزارع: تبديل المزرعة الشغالة، وإضافة مزرعة جديدة
if ($r === 'farm' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $fid = (int)($b['id'] ?? 0);
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$fid]);
    $farm = $st->fetch(PDO::FETCH_ASSOC);
    if (!$farm) ff_fail('المزرعة مش موجودة', 404);
    $t = ff_token_from_request();
    if ($t) $pdo->prepare('UPDATE sessions SET farm_id = ? WHERE token = ?')->execute([$fid, $t]);
    ff_json(['farm' => $farm]);
}

if ($r === 'farms' && !$id && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    if ($name === '') ff_fail('اكتب اسم المزرعة');
    // المزرعة الجديدة بتبدأ من غير شريك: الشريك إعداد على مستوى المزرعة، مش حاجة موروثة
    // وضع الأحواض: مستقلة، ولا مفتوحة على بعضها (السمك والفلوس على المزرعة)
    $pondMode = ((string)($b['pond_mode'] ?? '') === 'open') ? 'open' : 'separate';
    $acct = $pondMode === 'open' ? 'pooled' : 'per_pond';
    $pdo->prepare('INSERT INTO farms (name, place, owner, phone, has_partner, accounting_mode, pond_mode, created_at) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$name, trim((string)($b['place'] ?? '')), trim((string)($b['owner'] ?? '')), trim((string)($b['phone'] ?? '')), 0, $acct, $pondMode, ff_now()]);
    $newId = (int)$pdo->lastInsertId();
    // المزرعة الجديدة تبقى شغالة على طول، عشان يبدأ يضيف فيها
    $t = ff_token_from_request();
    if ($t) $pdo->prepare('UPDATE sessions SET farm_id = ? WHERE token = ?')->execute([$newId, $t]);
    // الأحواض بتيجي مع المزرعة في نفس الحفظ: اسم ومساحة ونوع لكل حوض.
    // لو حوض فيه غلطة، المزرعة كلها ما بتتعملش — نص مزرعة أسوأ من مفيش.
    $ponds = $b['ponds'] ?? [];
    $madePonds = [];
    if (is_array($ponds) && $ponds) {
        $ins = $pdo->prepare('INSERT INTO ponds (farm_id, name, feddan, species, notes, created_at) VALUES (?,?,?,?,?,?)');
        foreach ($ponds as $i => $p) {
            $pname = trim((string)($p['name'] ?? ''));
            $pfed = $p['feddan'] ?? null;
            if ($pname === '') { $pdo->prepare('DELETE FROM farms WHERE id = ?')->execute([$newId]); ff_fail('اكتب اسم الحوض رقم ' . ($i + 1)); }
            if ($pfed === null || $pfed === '' || !is_numeric($pfed) || (float)$pfed <= 0) {
                $pdo->prepare('DELETE FROM farms WHERE id = ?')->execute([$newId]);
                ff_fail('مساحة «' . $pname . '» لازم تكون أكبر من صفر فدان');
            }
            $speciesNew = ff_pond_species_in($pdo, (int)$newId, $p['species'] ?? '');
            $openNext = !empty($p['open_next']) ? 1 : 0;
            // لو المزرعة اتفتحت «مفتوحة على بعضها» من الأول، كل حوض بيتوصل باللي بعده ما عدا الأخير
            if ($pondMode === 'open' && $i < count($ponds) - 1) $openNext = 1;
            $pdo->prepare('INSERT INTO ponds (farm_id, name, feddan, species, notes, open_next, created_at) VALUES (?,?,?,?,?,?,?)')
                ->execute([$newId, $pname, (float)$pfed, $speciesNew, null, $openNext, ff_now()]);
            $madePonds[] = ['id' => (int)$pdo->lastInsertId(), 'name' => $pname, 'feddan' => (float)$pfed, 'species' => trim((string)($p['species'] ?? ''))];
        }
    }
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$newId]);
    ff_json(['farm' => $st->fetch(PDO::FETCH_ASSOC), 'ponds' => $madePonds], 201);
}

// بيانات المزرعة: الاسم والمكان وصاحبها وتليفونه — دول اللي بيطلعوا في الهيدر والفاتورة
if ($r === 'farms' && $id && $method === 'PUT') {
    ff_require_user();
    $b = ff_body();
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$id]);
    $farm = $st->fetch(PDO::FETCH_ASSOC);
    if (!$farm) ff_fail('المزرعة مش موجودة', 404);
    $name = array_key_exists('name', $b) ? trim((string)$b['name']) : (string)$farm['name'];
    if ($name === '') ff_fail('اكتب اسم المزرعة');
    $place = array_key_exists('place', $b) ? trim((string)$b['place']) : (string)$farm['place'];
    $owner = array_key_exists('owner', $b) ? trim((string)$b['owner']) : (string)($farm['owner'] ?? '');
    $phone = array_key_exists('phone', $b) ? trim((string)$b['phone']) : (string)($farm['phone'] ?? '');
    // هدف الربح: بيتبعت زي ما هو، وفاضي معناه مفيش هدف (مش صفر)
    $target = array_key_exists('profit_target', $b) ? $b['profit_target'] : ($farm['profit_target'] ?? null);
    if ($target === '' || $target === null) $target = null;
    else {
        $target = (float)$target;
        if ($target < 0) ff_fail('هدف الربح ما يكونش بالسالب');
        if ($target == 0.0) $target = null;
    }
    // طريقة الحساب: قيمتين بس، وأي حاجة تانية بترجع للافتراضي (كل حوض لوحده)
    $mode = array_key_exists('accounting_mode', $b) ? (string)$b['accounting_mode'] : (string)($farm['accounting_mode'] ?? 'per_pond');
    if (!in_array($mode, ['per_pond', 'pooled'], true)) $mode = 'per_pond';
    // وصل الأحواض بيتحدد على الحوض نفسه («مفتوح مع اللي بعده؟»).
    // الاختيار هنا اختصار بيوصّل كل الأحواض مرة واحدة أو يفصلها كلها.
    // وصل الأحواض مكتوب على الحوض نفسه بس. حفظ بيانات المزرعة هنا (الاسم، المكان،
    // التليفون، هدف الربح، طريقة الحساب) ما بيمسّش أي وصل ولا أي حوض خالص.
    // قبل كده كان الحفظ ده بيعيد كتابة وصل كل الأحواض من نفسه لما الوضع المخزّن
    // يختلف عن الواقع، فكان ممكن يوصّل أحواض محدش وصّلها.
    $chainNow = ff_pond_chains($pdo, (int)$id);
    $derivedNow = ff_pond_mode_of($chainNow['chains'], count($chainNow['ponds']));
    // المفتوح بيجبر حساب المزرعة يبقى مجموع: مفيش حوض تتقسم عليه الأرقام
    if ($derivedNow === 'open') $mode = 'pooled';
    $pondMode = $derivedNow;
    $pdo->prepare('UPDATE farms SET name = ?, place = ?, owner = ?, phone = ?, profit_target = ?, accounting_mode = ?, pond_mode = ? WHERE id = ?')
        ->execute([$name, $place, $owner, $phone, $target, $mode, $pondMode, $id]);
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$id]);
    ff_json(['farm' => $st->fetch(PDO::FETCH_ASSOC)]);
}

// وصل الأحواض أو فصلها مرة واحدة: الاختصار الوحيد اللي بيكتب أكتر من حوض.
// لازم يكون نفس المزرعة المفتوحة في الجلسة، ولازم طلب صريح بالوضع —
// ما فيش «لو مفيش وضع في الطلب، خد الوضع المخزّن» تاني.
if ($r === 'farms' && $id && ($parts[2] ?? '') === 'chain' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $want = (string)($b['mode'] ?? '');
    if (!in_array($want, ['open', 'separate'], true)) ff_fail('حدد الوضع: open أو separate', 400);
    $farmId = ff_farm_id($pdo);
    if ((int)$id !== (int)$farmId) ff_fail('المزرعة دي مش المفتوحة عندك. افتحها الأول وبعدها غيّر وصل أحواضها.', 409);
    // ما ينفعش نغيّر الوصل وفيه دورة شغالة: أرقامها هتتقسم على جسمين
    $runSt = $pdo->prepare("SELECT name FROM cycles WHERE farm_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
    $runSt->execute([$farmId]);
    $runName = $runSt->fetchColumn();
    if ($runName) ff_fail('فيه دورة شغالة (' . $runName . '). اقفلها الأول، وبعدها غيّر وصل الأحواض، أو كمّل على الوضع الحالي.', 409);
    $rowsSt = $pdo->prepare('SELECT id, open_next FROM ponds WHERE farm_id = ? ORDER BY id');
    $rowsSt->execute([$farmId]);
    $rows = $rowsSt->fetchAll(PDO::FETCH_ASSOC);
    $lastId = $rows ? (int)$rows[count($rows) - 1]['id'] : 0;
    $upd = $pdo->prepare('UPDATE ponds SET open_next = ? WHERE id = ? AND farm_id = ?');
    foreach ($rows as $r2) {
        $newFlag = ($want === 'open' && (int)$r2['id'] !== $lastId) ? 1 : 0;
        $oldFlag = (int)($r2['open_next'] ?? 0);
        if ($oldFlag === $newFlag) continue;
        $upd->execute([$newFlag, (int)$r2['id'], $farmId]);
        ff_chain_log($pdo, (int)$farmId, (int)$r2['id'], $oldFlag, $newFlag);
    }
    $chainNow = ff_pond_chains($pdo, $farmId);
    $derived = ff_pond_mode_of($chainNow['chains'], count($chainNow['ponds']));
    $pdo->prepare('UPDATE farms SET pond_mode = ? WHERE id = ?')->execute([$derived, $farmId]);
    ff_json(['ok' => true, 'pond_mode' => $derived]);
}

// مسح مزرعة: صاحب المزرعة بس، باسمها مكتوب بالظبط، وبعد ما يشوف بالأرقام اللي هيتمسح.
// الأولوية إن غلطة تتصحح، مش إن سنة شغل تروح بضغطة.
if ($r === 'farms' && $id && ($parts[2] ?? '') === 'purge' && $method === 'GET') {
    $me = ff_require_user();
    if (($me['role'] ?? '') !== 'owner') ff_fail('الحساب ده مش صاحب المزرعة', 403);
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$id]);
    $farm = $st->fetch(PDO::FETCH_ASSOC);
    if (!$farm) ff_fail('المزرعة مش موجودة', 404);
    ff_json(['farm' => ['id' => (int)$farm['id'], 'name' => $farm['name']], 'counts' => ff_farm_counts($pdo, (int)$farm['id'])]);
}

if ($r === 'farms' && $id && $method === 'DELETE') {
    $me = ff_require_user();
    if (($me['role'] ?? '') !== 'owner') ff_fail('الحساب ده مش صاحب المزرعة', 403);
    $b = ff_body();
    $typed = trim((string)($b['name'] ?? ''));
    $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
    $st->execute([$id]);
    $farm = $st->fetch(PDO::FETCH_ASSOC);
    if (!$farm) ff_fail('المزرعة مش موجودة', 404);
    if ((int)$pdo->query('SELECT COUNT(*) FROM farms')->fetchColumn() <= 1) ff_fail('دي المزرعة الوحيدة، ما ينفعش تتمسح');
    if ($typed === '') ff_fail('اكتب اسم المزرعة زي ما هو عشان تتأكد');
    if ($typed !== (string)$farm['name']) ff_fail('اسم المزرعة مش مطابق', 400);
    $removedFiles = ff_farm_purge($pdo, (int)$farm['id']);
    $tok = ff_token_from_request();
    if ($tok) $pdo->prepare('UPDATE sessions SET farm_id = NULL WHERE token = ? AND farm_id = ?')->execute([$tok, (int)$farm['id']]);
    ff_json(['ok' => true, 'photosRemoved' => $removedFiles]);
}

// تصفير النظام: مسح كل مزارع وكل اللي تحتها، والحساب بيفضل زي ما هو.
// صاحب المزرعة بس، ومحتاج تأكيد بكلمة مكتوبة عشان ما يحصلش بالغلط.
if ($r === 'reset' && $method === 'POST') {
    $me = ff_require_user();
    if (($me['role'] ?? '') !== 'owner') ff_fail('الحساب ده مش صاحب المزرعة', 403);
    $b = ff_body();
    if (trim((string)($b['confirm'] ?? '')) !== 'امسح كل حاجة') ff_fail('اكتب «امسح كل حاجة» عشان تتأكد');
    $ids = $pdo->query('SELECT id FROM farms')->fetchAll(PDO::FETCH_COLUMN);
    foreach ($ids as $fid) ff_farm_purge($pdo, (int)$fid);
    $pdo->exec('UPDATE sessions SET farm_id = NULL');
    // صفوف معلقة من مزارع اتمسحت قبل كده: مالهاش مزرعة، فبتتشال مع التصفير
    foreach (['ponds', 'cycles', 'entries', 'samples', 'stocking_lots', 'water_readings', 'water_turns',
              'pond_dryings', 'pond_fills', 'pond_transfers', 'treatments', 'feed_moves', 'harvests', 'harvest_trucks', 'harvest_lines',
              'receivables', 'payables', 'payments', 'handovers', 'suppliers', 'machines', 'fuel_logs', 'services',
              'incidents', 'workers', 'obligations', 'partners', 'partner_ledger', 'partner_periods',
              'fish_types', 'grades', 'farm_lists'] as $t) {
        try { $pdo->exec("DELETE FROM `$t` WHERE farm_id NOT IN (SELECT id FROM farms)"); } catch (Throwable $e) { /* الجدول مش موجود */ }
    }
    // دليل إن النظام فضي: عدد الصفوف في كل جدول مربوط بمزرعة بعد المسح
    $left = [];
    foreach (['farms', 'ponds', 'cycles', 'entries', 'samples', 'stocking_lots', 'water_readings', 'water_turns',
              'pond_dryings', 'pond_fills', 'pond_transfers', 'treatments', 'feed_moves', 'harvests', 'harvest_trucks', 'harvest_lines',
              'receivables', 'payables', 'payments', 'handovers', 'suppliers', 'machines', 'fuel_logs', 'services',
              'incidents', 'workers', 'obligations', 'partners', 'partner_ledger', 'partner_periods',
              'fish_types', 'grades', 'farm_lists', 'sale_boxes', 'entry_photos'] as $t) {
        try { $left[$t] = (int)$pdo->query("SELECT COUNT(*) FROM `$t`")->fetchColumn(); } catch (Throwable $e) { $left[$t] = 'no-table'; }
    }
    ff_json(['ok' => true, 'farms_removed' => array_map('intval', $ids), 'rows_left' => $left]);
}

if ($r === 'cycles' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $farm = ff_farm_row($pdo);
    if (!$farm) ff_fail('مفيش مزرعة');
    $pondId = (int)($b['pond_id'] ?? 0);
    $groupKey = (int)($b['group_key'] ?? 0);
    // جسم المية اللي الدورة بتتفتح عليه: حوض لوحده، ولا مجموعة أحواض متوصلة مع بعض
    $chains = ff_pond_chains($pdo, (int)$farm['id']);
    $chain = null;
    if ($groupKey && isset($chains['chains'][$groupKey])) {
        $chain = $chains['chains'][$groupKey];
    } elseif ($pondId && isset($chains['ponds'][$pondId])) {
        $chain = $chains['chains'][$chains['ponds'][$pondId]['key']];
    }
    if (!$chain) ff_fail('اختار الحوض');
    $isGroup = count($chain['ids']) > 1;
    $unitLabel = implode(' + ', $chain['names']);
    // جسم مية واحد بيفتح موسم واحد. التسكين على مراحل بيتسجل جوّه نفس الدورة،
    // عشان التقفيل يجمع كل الأنواع في تكلفة كيلو واحدة.
    if ($isGroup) {
        $openSt = $pdo->prepare("SELECT name FROM cycles WHERE farm_id = ? AND group_key = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
        $openSt->execute([(int)$farm['id'], (int)$chain['key']]);
    } else {
        $openSt = $pdo->prepare("SELECT name FROM cycles WHERE farm_id = ? AND pond_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
        $openSt->execute([(int)$farm['id'], (int)$chain['ids'][0]]);
    }
    $openName = $openSt->fetchColumn();
    if ($openName !== false && $openName !== null) {
        ff_fail(($isGroup ? $unitLabel . ' متوصلين مع بعض، وفيهم' : 'الحوض ده فيه') . ' دورة شغالة (' . $openName . '). سجّل التسكينة الجديدة من صفحة الحوض، عشان التقفيل يجمع كل الأنواع مع بعض.', 409);
    }
    $grade = isset($b['grade']) ? trim((string)$b['grade']) : '';
    $defName = $isGroup ? 'دورة ' . $unitLabel : 'دورة جديدة';
    $st = $pdo->prepare('INSERT INTO cycles (farm_id, pond_id, group_key, name, start_date, status, stocked_count, grade, created_at) VALUES (?,?,?,?,?,?,?,?,?)');
    $st->execute([$farm['id'], $isGroup ? null : (int)$chain['ids'][0], $isGroup ? (int)$chain['key'] : null,
        $b['name'] ?? $defName, $b['start_date'] ?? ff_today(), 'running', (int)($b['stocked_count'] ?? 0), $grade !== '' ? $grade : null, ff_now()]);
    $newId = (int)$pdo->lastInsertId();
    // تجهيز الحوض اللي لسه ما اتحملش على دورة: بيتحمل على الدورة الجديدة دي
    if (!$isGroup) {
        foreach (['pond_dryings', 'pond_fills'] as $prepTbl) {
            $pdo->prepare("UPDATE $prepTbl SET cycle_id = ? WHERE farm_id = ? AND pond_id = ? AND cycle_id IS NULL")
                ->execute([$newId, (int)$farm['id'], (int)$chain['ids'][0]]);
        }
    }
    $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ?');
    $st->execute([$newId]);
    ff_json(ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC)), 201);
}

if ($r === 'cycles' && $id) {
    // قراءة الدورة فيها فلوس المزرعة كلها، فما تنفعش من غير جلسة
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $cycle = $st->fetch(PDO::FETCH_ASSOC);
    if (!$cycle) ff_fail('الدورة مش موجودة', 404);
    if ($method === 'GET') ff_json(ff_cycle_payload($cycle));
    ff_require_user();
    $b = ff_body();
    $status = $b['status'] ?? $cycle['status'];
    $end = $b['end_date'] ?? $cycle['end_date'];
    if ($status === 'closed' && !$end) $end = ff_today();
    // ما ينفعش تقفل وفيه سمك في الحوض: تكلفة الكيلو ساعتها بتتحسب على سمك محدش حاسبه.
    // لازم يسجّل الطلعة الباقية، أو يقول إنهم نافق، وبعدها يقفل.
    if ($status === 'closed' && ($cycle['status'] ?? '') !== 'closed') {
        $cySt = $pdo->prepare('SELECT * FROM entries WHERE cycle_id = ? ORDER BY entry_date ASC, id ASC');
        $cySt->execute([(int)$cycle['id']]);
        $cyTotals = ff_totals($cycle, $cySt->fetchAll(PDO::FETCH_ASSOC), ff_cycle_extras($cycle));
        $leftKg = $cyTotals['inPondKg'];
        if ($leftKg === null) {
            ff_fail('مش معروف كام كيلو لسه في الحوض. سجّل عينة وزن الأول، عشان التقفيل يبقى على رقم حقيقي مش على تخمين.', 409);
        }
        if ((float)$leftKg > 0) {
            ff_fail('لسه فيه ' . rtrim(rtrim(number_format((float)$leftKg, 1, '.', ','), '0'), '.') . ' كجم في الحوض. سجّل الطلعة الباقية، أو انقلهم لحوض تاني من «نقل سمك»، أو قول إنهم نافق — وبعدها اقفل الدورة، عشان تكلفة الكيلو تتحسب على اللي خرج فعلاً.', 409);
        }
    }
    // نصيب الشريك وقت التقفيل بيتحفظ على الدورة: دورة قفلت من غير شريك
    // ما بتورّثش نصيب لو اتضاف شريك بعدها
    $partnerPct = $cycle['partner_pct'];
    if ($status === 'closed' && $partnerPct === null) {
        $pset = ff_partner_setting($pdo, (int)$cycle['farm_id']);
        $partnerPct = $pset['hasPartner'] ? (float)$pset['share'] : 0.0;
    }
    // درجة الدورة بتتغيّر لوحدها من غير ما تلمس باقي الحقول
    $grade = array_key_exists('grade', $b) ? trim((string)$b['grade']) : ($cycle['grade'] ?? null);
    if ($grade === '') $grade = null;
    // الحضانة بتخلص لما الحوض ينتقل للعلف العادي: التاريخ بيتسجل مرة واحدة
    $nursery = array_key_exists('nursery_closed_on', $b) ? trim((string)$b['nursery_closed_on']) : ($cycle['nursery_closed_on'] ?? null);
    if ($nursery === '') $nursery = null;
    $pdo->prepare('UPDATE cycles SET status = ?, end_date = ?, stocked_count = ?, last_sample_date = ?, last_sample_weight_g = ?, name = ?, partner_pct = ?, grade = ?, nursery_closed_on = ? WHERE id = ?')
        ->execute([
            $status, $end,
            (int)($b['stocked_count'] ?? $cycle['stocked_count']),
            $b['last_sample_date'] ?? $cycle['last_sample_date'],
            $b['last_sample_weight_g'] ?? $cycle['last_sample_weight_g'],
            $b['name'] ?? $cycle['name'],
            $partnerPct,
            $grade,
            $nursery,
            $id,
        ]);
    $st->execute([$id, $farmId]);
    ff_json(ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC)));
}

if ($r === 'entries' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $cycleId = (int)($b['cycle_id'] ?? 0);
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ? AND farm_id = ?');
    $st->execute([$cycleId, $farmId]);
    $cycle = $st->fetch(PDO::FETCH_ASSOC);
    if (!$cycle) ff_fail('الدورة مش موجودة', 404);
    $kind = (string)($b['kind'] ?? '');
    if (!in_array($kind, ['feed', 'expense', 'sale', 'loss', 'death', 'stock', 'delivery', 'custom'], true)) ff_fail('نوع الحركة غلط');
    // البيعة اللي الطلعة كتبتها مش بتتكتب باليد تاني: نفس الفلوس تتحسب مرتين
    if ($kind === 'sale') {
        $harvestRef = (int)($b['harvest_id'] ?? 0);
        if ($harvestRef > 0) {
            $hs = $pdo->prepare('SELECT h.id, h.closed_at, (SELECT COUNT(*) FROM harvest_trucks t WHERE t.harvest_id = h.id AND t.sale_entry_id IS NOT NULL) AS written FROM harvests h WHERE h.id = ? AND h.farm_id = ?');
            $hs->execute([$harvestRef, $farmId]);
            $hrow = $hs->fetch(PDO::FETCH_ASSOC);
            if (!$hrow) ff_fail('الطلعة مش موجودة', 404);
            if ((int)$hrow['written'] > 0) {
                ff_fail('الطلعة دي اتقفلت واتسجلت مبيعاتها خلاص. البيعة موجودة في السجل على اسم المشتري — عدّلها من سطر العربية في الطلعة بدل ما تتسجل تاني.');
            }
        } else {
            // شبكة أمان: نفس البيعة (نفس اليوم ونفس المشتري ونفس المبلغ) طلعت من طلعة؟
            $dup = $pdo->prepare('SELECT e.id, e.title FROM entries e JOIN harvest_trucks t ON t.sale_entry_id = e.id WHERE e.cycle_id = ? AND e.entry_date = ? AND ROUND(e.amount, 2) = ? AND e.party = ? LIMIT 1');
            $dup->execute([$cycleId, (string)($b['entry_date'] ?? ff_today()), round((float)($b['amount'] ?? 0), 2), (string)($b['party'] ?? '')]);
            $drow = $dup->fetch(PDO::FETCH_ASSOC);
            if ($drow) ff_fail('البيعة دي متسجلة خلاص من الطلعة (' . (string)$drow['title'] . '). مش هتتسجل مرتين — عدّل سطر العربية في الطلعة لو فيه حاجة غلط.');
        }
    }
    $amount = round((float)($b['amount'] ?? 0), 2);
    // يوم العلف بيتسجل كمية بس: فلوس العلف بتتسجل على النقلة، عشان ما تتعدّش مرتين
    // السجل الحر ممكن يتسجل من غير مبلغ لو هو حكاية مش فلوس
    // يوم الصيام: علف بصفر كيلو وصفر فلوس. يوم من غير علف هو يوم مسجّل، مش يوم ناقص
    $fasting = !empty($b['fasting']) && $kind === 'feed';
    if ($amount <= 0 && !($kind === 'feed' && isset($b['kg']) && (float)$b['kg'] > 0)
        && !$fasting
        && !($kind === 'custom' && trim((string)($b['title'] ?? '')) !== '')
        && !($kind === 'death' && (int)($b['fish_count'] ?? 0) > 0)) {
        ff_fail('المبلغ لازم يكون أكبر من صفر');
    }
    // الشكارة: الكيلو بيتحسب من وزن الشكارة اللي اختاره، والوزن بيتحفظ مع الحركة
    $unit = isset($b['unit']) ? (string)$b['unit'] : null;
    $qty = isset($b['qty']) ? (float)$b['qty'] : null;
    $sackKg = isset($b['sack_kg']) && (float)$b['sack_kg'] > 0 ? (float)$b['sack_kg'] : null;
    $kg = isset($b['kg']) ? (float)$b['kg'] : null;
    if ($unit === 'شكارة' && $qty && $sackKg) $kg = round($qty * $sackKg, 2);
    // البوكسة: وزن البوكسة بيتحفظ زي الشكارة، وعدد السمك في البوكسة بيدي العدد ومتوسط الوزن
    $boxKg = isset($b['box_kg']) && (float)$b['box_kg'] > 0 ? (float)$b['box_kg'] : null;
    $perBox = isset($b['fish_per_box']) && (int)$b['fish_per_box'] > 0 ? (int)$b['fish_per_box'] : null;
    // أوزان البوكسات: لو المستخدم وزن البوكسات واحدة واحدة، الكيلو هو مجموع الصافي
    // (الوزن ناقص الطرح)، والعدد هو عدد البوكسات. الطرح أكبر من الوزن مش بوكسة أصلاً.
    $boxes = [];
    if ($kind === 'sale' && isset($b['boxes']) && is_array($b['boxes'])) {
        foreach (array_values($b['boxes']) as $i => $bx) {
            $gross = round((float)($bx['gross'] ?? 0), 2);
            $tare = round((float)($bx['tare'] ?? 0), 2);
            if ($gross <= 0) continue;
            if ($tare < 0) $tare = 0;
            if ($tare >= $gross) continue;
            $boxes[] = [$i + 1, $gross, $tare, round($gross - $tare, 2)];
        }
    }
    if ($boxes) {
        $sum = 0.0;
        foreach ($boxes as $bx) $sum += $bx[3];
        $kg = round($sum, 2);
        $qty = count($boxes);
        $unit = 'بوكسة';
        $boxKg = null;
    }
    if ($unit === 'بوكسة' && $qty && $boxKg) $kg = round($qty * $boxKg, 2);
    if ($unit === 'بوكسة' && $qty && $perBox) $fishCount = (int)round($qty * $perBox);
    else $fishCount = isset($b['fish_count']) ? (int)$b['fish_count'] : null;
    // البيعة = سمك خارج من الحوض. لو العدد مش مكتوب، بيتحسب من الكيلو ÷ متوسط الوزن.
    // من غير متوسط وزن معروف بنطلب عينة وزن بدل ما نخمّن عدد.
    if ($kind === 'sale' && empty($fishCount) && $kg !== null && (float)$kg > 0) {
        $fishCount = ff_sold_fish_count($pdo, (int)$cycleId, (float)$kg, 0, (float)($b['avg_g'] ?? 0));
    }
    // المخزن: مينفعش نسحب علف أكتر من اللي فيه. الرصيد السالب معناه سمك اتغذّى على
    // علف مش موجود، وده بيطلع تكلفة غلط على الدورة.
    if ($kind === 'feed' && $kg !== null && $kg > 0) {
        $fk = (isset($b['feed_kind']) && $b['feed_kind'] === 'sabla') ? 'sabla' : 'feed';
        $store = ff_feed($pdo, (int)$cycle['farm_id']);
        // المخزن بيرجّع الأنواع في ليستة، مش مفهرسة بالاسم
        $left = null;
        foreach ((isset($store['kinds']) && is_array($store['kinds']) ? $store['kinds'] : []) as $k) {
            if ((string)($k['kind'] ?? '') === $fk) { $left = $k['leftKg'] ?? null; break; }
        }
        if ($left !== null && (float)$kg > (float)$left) {
            $name = $fk === 'sabla' ? 'السبلة' : 'العلف';
            $have = rtrim(rtrim(number_format((float)$left, 1, '.', ','), '0'), '.');
            ff_fail('المخزن فيه ' . $have . ' كجم بس من ' . $name . '. سجّل النقلة الأول، وبعدين اسحب.');
        }
    }
    // العامل اللي باع والنسبة بتاعته: البيع بمبلغه، والنصيب بيتحسب مصروف
    $workerId = !empty($b['worker_id']) ? (int)$b['worker_id'] : null;
    $workerPct = isset($b['worker_pct']) && (float)$b['worker_pct'] > 0 ? min(100, (float)$b['worker_pct']) : null;
    if ($workerPct !== null && $workerId === null) $workerPct = null;
    if ($kind !== 'sale' && $workerPct !== null) $workerPct = null;
    $species = isset($b['species']) && trim((string)$b['species']) !== '' ? trim((string)$b['species']) : null;
    if ($kind === 'sale' && isset($b['unit_price']) && (float)$b['unit_price'] > 500) {
        ff_fail('السعر مش منطقي: ' . number_format((float)$b['unit_price']) . ' جنيه للكيلو. الخانة دي سعر الكيلو الواحد.');
    }
    $stockedAvgG = isset($b['stocked_avg_g']) && (float)$b['stocked_avg_g'] > 0 ? (float)$b['stocked_avg_g'] : null;
    // العمولة: مبلغ لوحده على البيعة، ومين واخدها. فاضي = هو اللي واخدها.
    $commission = ($kind === 'sale' && isset($b['commission']) && (float)$b['commission'] > 0) ? round((float)$b['commission'], 2) : null;
    $commissionTo = $commission !== null && isset($b['commission_to']) ? trim((string)$b['commission_to']) : null;
    if ($commissionTo === '') $commissionTo = null;
    // الآجل = دين بيتسجل: البيعة الآجل بتعمل حساب في "اللي ليك"، والنقلة الآجل حساب في "اللي عليه".
    // من غير اسم صاحب الدين ما ينفعش يتسجل، لأنه مش هيتحصّل.
    $credit = !empty($b['credit']);
    $party = isset($b['party']) && trim((string)$b['party']) !== '' ? trim((string)$b['party']) : null;
    $creditKind = in_array($kind, ['sale', 'delivery'], true);
    if ($credit && $creditKind && $party === null) {
        ff_fail($kind === 'sale' ? 'اكتب اسم المشتري — الآجل لازم يبقى على اسم حد' : 'اكتب اسم اللي جبت منه — الآجل لازم يبقى على اسم حد');
    }
    // سطر مكرر: لو نفس الحركة اتحفظت في آخر دقيقتين بنفس القيم، بنرجّع اللي موجود
    // بدل ما نعمل سطر تاني — الشيت ممكن يبعت تاني لو الرد اتأخر أو الشبكة قطعت
    // بعد ما السيرفر حفظ، والمستخدم مش هيقدر يفرّق بين سطرين زي بعض.
    $dup = $pdo->prepare('SELECT id FROM entries WHERE cycle_id = ? AND kind = ? AND title = ? AND amount = ? AND COALESCE(kg, -1) = ? AND COALESCE(fish_count, -1) = ? AND entry_date = ? AND created_at >= ? ORDER BY id DESC LIMIT 1');
    $dup->execute([$cycleId, $kind, (string)($b['title'] ?? ''), $amount, $kg ?? -1, $fishCount ?? -1,
        (string)($b['entry_date'] ?? ff_today()), gmdate('c', time() - 120)]);
    if ($dupRow = $dup->fetch(PDO::FETCH_ASSOC)) {
        $st->execute([$cycleId, $farmId]);
        $payload = ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC));
        $payload['entry_id'] = (int)$dupRow['id'];
        $payload['duplicate'] = true;
        ff_json($payload, 200);
    }
    $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, kg, unit_price, fish_count, credit, transport, unit, qty, sack_kg, party, note, entry_date, created_at, worker_id, worker_pct, box_kg, fish_per_box, species, stocked_avg_g, user_id, commission, commission_to, fasting, feed_stage, protein_pct, pellet_mm) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([
            $cycleId, $kind, (string)($b['category'] ?? ''), (string)($b['title'] ?? ''),
            $amount, $kg,
            isset($b['unit_price']) ? (float)$b['unit_price'] : null,
            $fishCount,
            $credit ? 1 : 0,
            isset($b['transport']) ? (float)$b['transport'] : 0,
            $unit, $qty, $sackKg,
            $party,
            $b['note'] ?? null,
            (string)($b['entry_date'] ?? ff_today()), ff_now(),
            $workerId, $workerPct, $boxKg, $perBox, $species, $stockedAvgG, ff_uid(), $commission, $commissionTo,
            $fasting ? 1 : 0,
            (isset($b['feed_stage']) && trim((string)$b['feed_stage']) !== '') ? trim((string)$b['feed_stage']) : null,
            (isset($b['protein_pct']) && (float)$b['protein_pct'] > 0) ? (float)$b['protein_pct'] : null,
            (isset($b['pellet_mm']) && (float)$b['pellet_mm'] > 0) ? (float)$b['pellet_mm'] : null,
        ]);
    $newId = (int)$pdo->lastInsertId();
    foreach ($boxes as $bx) {
        $pdo->prepare('INSERT INTO sale_boxes (entry_id, seq, gross_kg, tare_kg, net_kg, created_at) VALUES (?,?,?,?,?,?)')
            ->execute([$newId, $bx[0], $bx[1], $bx[2], $bx[3], ff_now()]);
    }
    // عدد الإصبعية ومتوسط وزنها بيتحسبوا من التسكينات كلها، عشان النمو ومعامل التحويل ما يغلطوش
    if ($kind === 'stock') ff_cycle_stock_sync($pdo, $cycleId);
    // الحركة الآجل بتعمل حساب مفتوح على اسم الطرف، مربوط بالحركة عشان الاتنين ما يفترقوش
    $transport = isset($b['transport']) ? (float)$b['transport'] : 0.0;
    if ($credit && $creditKind) {
        $debt = $kind === 'sale' ? $amount : round($amount + $transport, 2);
        if ($debt > 0) {
            $tbl = $kind === 'sale' ? 'receivables' : 'payables';
            $note = ($kind === 'sale' ? 'بيعة آجل: ' : 'نقلة آجل: ') . (string)($b['title'] ?? '');
            $pdo->prepare("INSERT INTO $tbl (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at, entry_id) VALUES (?,?,?,?,?,?,?,?,?)")
                ->execute([(int)$cycle['farm_id'], $party, $debt, 0,
                    isset($b['due_date']) && $b['due_date'] !== '' ? (string)$b['due_date'] : null,
                    $cycleId, $note, ff_now(), $newId]);
            $col = $kind === 'sale' ? 'receivable_id' : 'payable_id';
            $pdo->prepare("UPDATE entries SET $col = ? WHERE id = ?")->execute([(int)$pdo->lastInsertId(), $newId]);
        }
    }
    // حركة العلف اليومية بتقول العلف كان نوعه إيه، عشان المخزن يخصم من رصيد النوع الصح
    if ($kind === 'feed' && isset($b['feed_kind'])) {
        $pdo->prepare('UPDATE entries SET feed_kind = ? WHERE id = ?')
            ->execute([($b['feed_kind'] === 'sabla' ? 'sabla' : 'feed'), $newId]);
    }
    $st->execute([$cycleId, $farmId]);
    $payload = ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC));
    $payload['entry_id'] = $newId;
    ff_json($payload, 201);
}

if ($r === 'entries' && $id && ($method === 'DELETE' || $method === 'PUT')) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT e.* FROM entries e JOIN cycles c ON c.id = e.cycle_id WHERE e.id = ? AND c.farm_id = ?');
    $st->execute([$id, $farmId]);
    $entry = $st->fetch(PDO::FETCH_ASSOC);
    if (!$entry) ff_fail('الحركة مش موجودة', 404);
    if ($method === 'DELETE') {
        // الحركة اللي عملت دين: الدين بيتشال معاها. بس لو عليه دفعات، ما ينفعش،
        // وإلا الفلوس اللي اتدفعت بتضيع من الحساب.
        foreach ([['receivable_id', 'receivables'], ['payable_id', 'payables']] as $pair) {
            $debtId = (int)($entry[$pair[0]] ?? 0);
            if (!$debtId) continue;
            $ds = $pdo->prepare('SELECT paid_amount FROM ' . $pair[1] . ' WHERE id = ?');
            $ds->execute([$debtId]);
            $paid = $ds->fetchColumn();
            if ($paid !== false && (float)$paid > 0) {
                ff_fail('الحساب اللي الحركة دي عملته عليه دفعات. اقفله أو شيل الدفعة الأول', 409);
            }
            $pdo->prepare('DELETE FROM ' . $pair[1] . ' WHERE id = ?')->execute([$debtId]);
        }
        // صور الحركة تمسح معاها من الديسك كمان، عشان المساحة ما تتاكلش
        $ph = $pdo->prepare('SELECT filename, thumb FROM entry_photos WHERE entry_id = ?');
        $ph->execute([$id]);
        foreach ($ph->fetchAll(PDO::FETCH_ASSOC) as $row) {
            @unlink(dirname(__DIR__) . '/uploads/' . $row['filename']);
            if (!empty($row['thumb'])) @unlink(dirname(__DIR__) . '/uploads/' . $row['thumb']);
        }
        $pdo->prepare('DELETE FROM entry_photos WHERE entry_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM sale_boxes WHERE entry_id = ?')->execute([$id]);
        // الحادثة اللي الحركة دي طلعت منها تمسح معاها، وإلا تفضل في شاشة الكوارث لوحدها
        $pdo->prepare('DELETE FROM incidents WHERE entry_id = ? AND farm_id = ?')->execute([$id, $farmId]);
        $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([$id]);
        // (الحساب المفتوح بيتشال فوق، قبل ما الحركة تتشال)
        if ($entry['kind'] === 'stock') {
            // تسكينة اتسجلت في لوط: الحركة واللوط يمسحوا مع بعض
            $pdo->prepare('DELETE FROM stocking_lots WHERE entry_id = ?')->execute([$id]);
            ff_cycle_stock_sync($pdo, (int)$entry['cycle_id']);
        }
    } else {
        $b = ff_body();
        // نفس حماية المخزن على التعديل: حركة علف قديمة اتعدّلت لكمية أكبر من الرصيد
        // بتخلي المخزن بالسالب، والتكلفة تطلع غلط.
        if ((string)$entry['kind'] === 'feed') {
            $newKg = isset($b['kg']) ? (float)$b['kg'] : (float)($entry['kg'] ?? 0);
            $fkOld = (($entry['feed_kind'] ?? 'feed') === 'sabla') ? 'sabla' : 'feed';
            $fkNew = isset($b['feed_kind']) ? (($b['feed_kind'] === 'sabla') ? 'sabla' : 'feed') : $fkOld;
            if ($newKg > 0) {
                $store = ff_feed($pdo, $farmId);
                $left = null;
                foreach ((isset($store['kinds']) && is_array($store['kinds']) ? $store['kinds'] : []) as $k) {
                    if ((string)($k['kind'] ?? '') === $fkNew) { $left = $k['leftKg'] ?? null; break; }
                }
                if ($left !== null) {
                    // الرصيد فيه الحركة دي محسوبة، فبنرجّع كميتها قبل ما نقارن
                    $oldKg = ($fkOld === $fkNew) ? (float)($entry['kg'] ?? 0) : 0.0;
                    $available = round((float)$left + $oldKg, 2);
                    if ($newKg > $available) {
                        $name = $fkNew === 'sabla' ? 'السبلة' : 'العلف';
                        $have = rtrim(rtrim(number_format($available, 1, '.', ','), '0'), '.');
                        ff_fail('المخزن فيه ' . $have . ' كجم بس من ' . $name . '. الكمية الجديدة أكبر من الرصيد.');
                    }
                }
            }
        }
        // تعديل كيلو بيعة بيغيّر عدد السمك اللي خرج معاها: نفس قاعدة الإضافة
        $fishNew = array_key_exists('fish_count', $b) ? $b['fish_count'] : $entry['fish_count'];
        if ((string)$entry['kind'] === 'sale' && !array_key_exists('fish_count', $b)
            && array_key_exists('kg', $b) && (float)$b['kg'] !== (float)($entry['kg'] ?? 0)) {
            $fishNew = (float)$b['kg'] > 0 ? ff_sold_fish_count($pdo, (int)$entry['cycle_id'], (float)$b['kg'], 0, (float)($b['avg_g'] ?? 0)) : null;
        }
        $pdo->prepare('UPDATE entries SET title = ?, category = ?, amount = ?, kg = ?, unit_price = ?, fish_count = ?, credit = ?, transport = ?, note = ?, entry_date = ?, commission = ?, commission_to = ? WHERE id = ?')
            ->execute([
                $b['title'] ?? $entry['title'], $b['category'] ?? $entry['category'],
                round((float)($b['amount'] ?? $entry['amount']), 2),
                $b['kg'] ?? $entry['kg'], $b['unit_price'] ?? $entry['unit_price'],
                $fishNew,
                // الآجل بيتغير بس لو الطلب قاله صريح. التعديل العادي (مبلغ/تاريخ) ما يلغيش آجل حركة
                // كانت آجل، وإلا الحساب المفتوح يفضل معلق والحركة تبقى كاش — رقمين بيتناقضوا.
                array_key_exists('credit', $b) ? (!empty($b['credit']) ? 1 : 0) : (int)($entry['credit'] ?? 0),
                array_key_exists('transport', $b) ? (float)$b['transport'] : ($entry['transport'] ?? 0),
                $b['note'] ?? $entry['note'], $b['entry_date'] ?? $entry['entry_date'],
                array_key_exists('commission', $b) ? ((float)$b['commission'] > 0 ? round((float)$b['commission'], 2) : null) : ($entry['commission'] ?? null),
                array_key_exists('commission_to', $b) ? (trim((string)$b['commission_to']) !== '' ? trim((string)$b['commission_to']) : null) : ($entry['commission_to'] ?? null),
                $id,
            ]);
        if (isset($b['feed_kind'])) {
            $pdo->prepare('UPDATE entries SET feed_kind = ? WHERE id = ?')
                ->execute([($b['feed_kind'] === 'sabla' ? 'sabla' : 'feed'), $id]);
        }
        // المبلغ اتعدّل: الحساب المفتوح بيتعدّل معاه، وإلا الدين يفضل بالمبلغ القديم
        $newAmount = round((float)($b['amount'] ?? $entry['amount']), 2);
        $newTransport = array_key_exists('transport', $b) ? (float)$b['transport'] : (float)($entry['transport'] ?? 0);
        foreach ([['receivable_id', 'receivables', 0.0], ['payable_id', 'payables', $newTransport]] as $pair) {
            $debtId = (int)($entry[$pair[0]] ?? 0);
            if (!$debtId) continue;
            $ds = $pdo->prepare('SELECT amount, paid_amount FROM ' . $pair[1] . ' WHERE id = ?');
            $ds->execute([$debtId]);
            $drow = $ds->fetch(PDO::FETCH_ASSOC);
            if (!$drow) continue;
            if ((float)$drow['paid_amount'] > 0) continue;
            $pdo->prepare('UPDATE ' . $pair[1] . ' SET amount = ? WHERE id = ?')
                ->execute([round($newAmount + $pair[2], 2), $debtId]);
        }
        // الآجل اتشال من الحركة: الحساب المفتوح لازم يتشال معاها، وإلا تبقى بيعة كاش
        // وعليها دين — رقمين بيتناقضوا في نفس الشاشة. ولو عليه دفعات ما ينفعش،
        // لأن الفلوس اللي اتدفعت كانت هتضيع من الحساب.
        $creditBefore = (int)($entry['credit'] ?? 0) === 1;
        $creditAfter = array_key_exists('credit', $b) ? !empty($b['credit']) : $creditBefore;
        $creditKind = in_array((string)$entry['kind'], ['sale', 'delivery'], true);
        if ($creditKind && $creditBefore && !$creditAfter) {
            foreach ([['receivable_id', 'receivables'], ['payable_id', 'payables']] as $pair) {
                $debtId = (int)($entry[$pair[0]] ?? 0);
                if (!$debtId) continue;
                $ds = $pdo->prepare('SELECT paid_amount FROM ' . $pair[1] . ' WHERE id = ?');
                $ds->execute([$debtId]);
                $paidSoFar = $ds->fetchColumn();
                if ($paidSoFar !== false && (float)$paidSoFar > 0) {
                    ff_fail('الحساب اللي الحركة دي عملته عليه دفعات. اقفله أو شيل الدفعة الأول', 409);
                }
                $pdo->prepare('DELETE FROM ' . $pair[1] . ' WHERE id = ?')->execute([$debtId]);
                $pdo->prepare('UPDATE entries SET ' . $pair[0] . ' = NULL WHERE id = ?')->execute([$id]);
            }
        }
        // والعكس: حركة اتظبطت آجل من غير حساب مفتوح = دين مش مسجّل. بنفتحه زي وقت الإضافة بالظبط.
        if ($creditKind && !$creditBefore && $creditAfter) {
            $partyName = trim((string)($entry['party'] ?? ''));
            $debt = $entry['kind'] === 'sale' ? $newAmount : round($newAmount + $newTransport, 2);
            if ($partyName !== '' && $debt > 0) {
                $tbl = $entry['kind'] === 'sale' ? 'receivables' : 'payables';
                $note = ($entry['kind'] === 'sale' ? 'بيعة آجل: ' : 'نقلة آجل: ') . (string)($b['title'] ?? $entry['title']);
                $pdo->prepare("INSERT INTO $tbl (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at, entry_id) VALUES (?,?,?,?,?,?,?,?,?)")
                    ->execute([$farmId, $partyName, $debt, 0, null, (int)$entry['cycle_id'], $note, ff_now(), $id]);
                $col = $entry['kind'] === 'sale' ? 'receivable_id' : 'payable_id';
                $pdo->prepare("UPDATE entries SET $col = ? WHERE id = ?")->execute([(int)$pdo->lastInsertId(), $id]);
            }
        }
    }
    $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ?');
    $st->execute([$entry['cycle_id']]);
    ff_json(ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC)));
}

if ($r === 'ponds' && !$id && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $farm = ff_farm_row($pdo);
    if (!$farm) ff_fail('مفيش مزرعة');
    if (trim((string)($b['name'] ?? '')) === '') ff_fail('اسم الحوض مطلوب');
    // المساحة لازم تكون رقم أكبر من صفر: حوض بصفر فدان بيلخبط كل الأرقام اللي بعد كده
    $feddan = $b['feddan'] ?? null;
    if ($feddan === null || $feddan === '' || !is_numeric($feddan) || (float)$feddan <= 0) ff_fail('مساحة الحوض لازم تكون أكبر من صفر فدان');
    // «مفتوح مع اللي بعده؟»: الحوض الجديد بيتوصل بالحوض اللي قبله في الترتيب
    $openNext = !empty($b['open_next']) ? 1 : 0;
    if ($openNext) {
        $lastSt = $pdo->prepare('SELECT id FROM ponds WHERE farm_id = ? ORDER BY id DESC LIMIT 1');
        $lastSt->execute([(int)$farm['id']]);
        $prevId = (int)($lastSt->fetchColumn() ?: 0);
        if ($prevId) {
            $prevCy = ff_unit_cycle($pdo, (int)$farm['id'], $prevId);
            if ($prevCy) ff_fail('الحوض اللي قبله فيه دورة شغالة (' . (string)$prevCy['name'] . '). اقفلها الأول، وبعدها وصّله بالحوض الجديد.', 409);
        }
    }
    $speciesIn = ff_pond_species_in($pdo, (int)$farm['id'], $b['species'] ?? '');
    $pdo->prepare('INSERT INTO ponds (farm_id, name, feddan, species, notes, open_next, created_at) VALUES (?,?,?,?,?,?,?)')
        ->execute([$farm['id'], trim((string)$b['name']), (float)$feddan, $speciesIn, $b['notes'] ?? null, $openNext, ff_now()]);
    $newPondId = (int)$pdo->lastInsertId();
    if ($openNext) ff_chain_log($pdo, (int)$farm['id'], $newPondId, 0, 1);
    ff_json(['id' => $newPondId], 201);
}

if ($r === 'ponds' && $id && ($method === 'PUT' || $method === 'POST')) {
    ff_require_user();
    $b = ff_body();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM ponds WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC);
    if (!$p) ff_fail('الحوض مش موجود', 404);
    $name = trim((string)($b['name'] ?? $p['name']));
    if ($name === '') ff_fail('اسم الحوض مطلوب');
    $feddan = $b['feddan'] ?? $p['feddan'];
    if ($feddan === null || $feddan === '' || !is_numeric($feddan) || (float)$feddan <= 0) ff_fail('مساحة الحوض لازم تكون أكبر من صفر فدان');
    // وصل الحوض باللي بعده: ما يتغيّرش وفيه دورة شغالة على الحوض أو على مجموعته
    $openNext = array_key_exists('open_next', $b) ? (!empty($b['open_next']) ? 1 : 0) : (int)($p['open_next'] ?? 0);
    if ($openNext !== (int)($p['open_next'] ?? 0)) {
        $runCy = ff_unit_cycle($pdo, (int)$farmId, (int)$id);
        if ($runCy) ff_fail('فيه دورة شغالة (' . (string)$runCy['name'] . '). اقفلها الأول، وبعدها غيّر وصل الحوض، أو سيبها زي ما هي لحد ما تقفل.', 409);
        // الحوض اللي قبله كمان: وصله بيتغيّر لما ده يتوصل
        $prevSt = $pdo->prepare('SELECT id FROM ponds WHERE farm_id = ? AND id < ? ORDER BY id DESC LIMIT 1');
        $prevSt->execute([(int)$farmId, (int)$id]);
        $prevId = (int)($prevSt->fetchColumn() ?: 0);
        if ($prevId) {
            $prevCy = ff_unit_cycle($pdo, (int)$farmId, $prevId);
            if ($prevCy) ff_fail('الحوض اللي قبله (' . $prevId . ') فيه دورة شغالة (' . (string)$prevCy['name'] . '). اقفلها الأول، وبعدها غيّر الوصل.', 409);
        }
    }
    $speciesUpd = array_key_exists('species', $b) ? ff_pond_species_in($pdo, (int)$farmId, $b['species']) : (string)$p['species'];
    $pdo->prepare('UPDATE ponds SET name = ?, feddan = ?, species = ?, notes = ?, open_next = ? WHERE id = ? AND farm_id = ?')
        ->execute([$name, (float)$feddan, $speciesUpd, $b['notes'] ?? $p['notes'], $openNext, $id, $farmId]);
    if ((int)($p['open_next'] ?? 0) !== (int)$openNext) ff_chain_log($pdo, (int)$farmId, (int)$id, (int)($p['open_next'] ?? 0), (int)$openNext);
    ff_json(['ok' => true]);
}

// حذف حوض: بس الحوض اللي لسه ما اتسجلش عليه أي دورة أو حركة.
// حوض عليه بيانات بيتقفل من شاشة الحوض، مش بيتمسح — عشان ما نضيعش أرقامه.
if ($r === 'ponds' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id, name FROM ponds WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC);
    if (!$p) ff_fail('الحوض مش موجود', 404);
    $runCy = ff_unit_cycle($pdo, (int)$farmId, (int)$id);
    if ($runCy) {
        $chainsDel = ff_pond_chains($pdo, (int)$farmId);
        $grp = $chainsDel['ponds'][(int)$id] ?? null;
        $grpLabel = $grp && $grp['size'] > 1 ? implode(' + ', $grp['names']) : (string)$p['name'];
        ff_fail($grpLabel . ' فيه دورة شغالة (' . (string)$runCy['name'] . '). اقفلها الأول، وبعدها امسح الحوض.', 409);
    }
    $chk = $pdo->prepare('SELECT (SELECT COUNT(*) FROM cycles WHERE farm_id = ? AND pond_id = ?) + (SELECT COUNT(*) FROM entries WHERE farm_id = ? AND cycle_id IN (SELECT id FROM cycles WHERE farm_id = ? AND pond_id = ?))');
    $chk->execute([$farmId, $id, $farmId, $farmId, $id]);
    if ((int)$chk->fetchColumn() > 0) ff_fail('الحوض عليه بيانات، مينفعش يتمسح', 409);
    $pdo->prepare('DELETE FROM ponds WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['ok' => true]);
}

// !$id مهم: مسار التعديل تحت بياخد POST كمان (زرار "اتدفع")، ولو الشرط ده خد الـ id الأول بيبلع الرد
if ($r === 'obligations' && !$id && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $farm = ff_farm_row($pdo);
    if (!$farm) ff_fail('مفيش مزرعة');
    if (trim((string)($b['title'] ?? '')) === '' || empty($b['due_date'])) ff_fail('البيان والتاريخ مطلوبين');
    $okKinds = ['land', 'license', 'insurance', 'loan', 'fry', 'machine', 'other'];
    $kind = in_array((string)($b['kind'] ?? ''), $okKinds, true) ? (string)$b['kind'] : 'other';
    $pdo->prepare('INSERT INTO obligations (farm_id, title, kind, amount, due_date, lead_days, paid, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        ->execute([$farm['id'], $b['title'], $kind, (float)($b['amount'] ?? 0), $b['due_date'], (int)($b['lead_days'] ?? 60), !empty($b['paid']) ? 1 : 0, $b['note'] ?? null, ff_now()]);
    ff_json(['id' => (int)$pdo->lastInsertId()], 201);
}

// ملاحظة: unpay ليها راوت لوحدها تحت، فالمسار العام ما ياخدهاش
if ($r === 'obligations' && $id && ($method === 'PUT' || $method === 'POST') && ($parts[2] ?? '') !== 'unpay') {
    ff_require_user();
    $b = ff_body();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM obligations WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $o = $st->fetch(PDO::FETCH_ASSOC);
    if (!$o) ff_fail('المستحق مش موجود', 404);
    $okKinds2 = ['land', 'license', 'insurance', 'loan', 'fry', 'machine', 'other'];
    $kind2 = array_key_exists('kind', $b)
        ? (in_array((string)$b['kind'], $okKinds2, true) ? (string)$b['kind'] : 'other')
        : (string)($o['kind'] ?? 'other');
    $pdo->prepare('UPDATE obligations SET title = ?, kind = ?, amount = ?, due_date = ?, lead_days = ?, paid = ?, note = ? WHERE id = ?')
        ->execute([
            $b['title'] ?? $o['title'], $kind2, $b['amount'] ?? $o['amount'], $b['due_date'] ?? $o['due_date'],
            $b['lead_days'] ?? $o['lead_days'],
            array_key_exists('paid', $b) ? (!empty($b['paid']) ? 1 : 0) : $o['paid'],
            $b['note'] ?? $o['note'], $id,
        ]);
    ff_json(['ok' => true]);
}

// استحقاق اتسجل بالغلط أو خلص خلاص: يتشال من القايمة، ما يفضلش يزن على اللي عليه
if ($r === 'obligations' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id FROM obligations WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetchColumn()) ff_fail('المستحق مش موجود', 404);
    // عليه دفعات مسجلة: ما ينفعش يتشال، وإلا الفلوس اللي اتدفعت بتضيع من غير أثر
    $pc = $pdo->prepare('SELECT COUNT(*) FROM payments WHERE obligation_id = ?');
    $pc->execute([$id]);
    if ((int)$pc->fetchColumn() > 0) ff_fail('على المستحق ده دفعات مسجلة. ارجع عن السداد الأول', 409);
    $pdo->prepare('DELETE FROM obligations WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['ok' => true]);
}

// تراجع عن سداد مستحق: الدفعات المربوطة بيه بتتشال، والمستحق يرجّع غير مدفوع
if ($r === 'obligations' && $id && ($parts[2] ?? '') === 'unpay' && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM obligations WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $ob = $st->fetch(PDO::FETCH_ASSOC);
    if (!$ob) ff_fail('المستحق مش موجود', 404);
    ff_obligation_cost_remove($pdo, $farmId, (int)$id);
    $pdo->prepare('DELETE FROM payments WHERE obligation_id = ? AND farm_id = ?')->execute([$id, $farmId]);
    $pdo->prepare('UPDATE obligations SET paid = 0 WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['ok' => true]);
}


// ---- قطع الكهربا ---------------------------------------------------------------
if ($r === 'power' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        $minutes = (int)($b['duration_min'] ?? 0);
        if ($minutes <= 0) ff_fail('اكتب مدة القطعة بالدقايق');
        $pdo->prepare('INSERT INTO power_cuts (farm_id, pond_id, cut_date, start_time, duration_min, note, created_at, user_id) VALUES (?,?,?,?,?,?,?,?)')
            ->execute([$farmId, !empty($b['pond_id']) ? (int)$b['pond_id'] : null, (string)($b['cut_date'] ?? ff_today()),
                ($b['start_time'] ?? '') !== '' ? (string)$b['start_time'] : null, $minutes, $b['note'] ?? null, ff_now(), ff_uid()]);
        ff_json(['powerCuts' => ff_power_cuts($pdo, $farmId)], 201);
    }
    ff_json(['powerCuts' => ff_power_cuts($pdo, $farmId)]);
}

if ($r === 'power' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $pdo->prepare('DELETE FROM power_cuts WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['powerCuts' => ff_power_cuts($pdo, $farmId)]);
}

// ---- صور الحركات ---------------------------------------------------------------
if ($r === 'photos' && !$id && $method === 'POST') {
    $u = ff_require_user();
    $farmId = ff_farm_id($pdo);
    $entryId = (int)($_POST['entry_id'] ?? 0);
    if ($entryId <= 0) ff_fail('الحركة مش معروفة', 400);
    $st = $pdo->prepare('SELECT e.id FROM entries e JOIN cycles c ON c.id = e.cycle_id WHERE e.id = ? AND c.farm_id = ?');
    $st->execute([$entryId, $farmId]);
    if (!$st->fetch()) ff_fail('الحركة مش موجودة', 404);
    $cnt = $pdo->prepare('SELECT COUNT(*) FROM entry_photos WHERE entry_id = ?');
    $cnt->execute([$entryId]);
    if ((int)$cnt->fetchColumn() >= 3) ff_fail('الحركة ليها 3 صور خلاص', 400);
    if (empty($_FILES['file']) || (int)($_FILES['file']['error'] ?? 1) !== UPLOAD_ERR_OK) ff_fail('الصورة ما وصلتش', 400);
    $f = $_FILES['file'];
    if ((int)$f['size'] <= 0) ff_fail('الملف فاضي', 400);
    if ((int)$f['size'] > 2 * 1024 * 1024) ff_fail('الصورة كبيرة، خليها أصغر من 2 ميجا', 400);
    $info = @getimagesize($f['tmp_name']);
    $mimes = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    $mime = $info['mime'] ?? '';
    if (!$info || !isset($mimes[$mime])) ff_fail('الملف مش صورة', 400);
    $dir = dirname(__DIR__) . '/uploads';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $name = 'p' . $entryId . '-' . bin2hex(random_bytes(6)) . '.' . $mimes[$mime];
    if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $name)) ff_fail('مش قادر أحفظ الصورة', 500);
    // الصورة الصغيرة اللي الصف بيعرضها: بترفع مع نفس الطلب، ولو ما وصلتش الصف بيعرض الكبيرة
    $thumbName = null;
    $tf = $_FILES['thumb'] ?? null;
    if ($tf && (int)($tf['error'] ?? 1) === UPLOAD_ERR_OK && (int)($tf['size'] ?? 0) > 0 && (int)$tf['size'] <= 512 * 1024) {
        $tinfo = @getimagesize($tf['tmp_name']);
        $tmime = $tinfo['mime'] ?? '';
        if ($tinfo && isset($mimes[$tmime])) {
            $tryName = 'p' . $entryId . '-' . bin2hex(random_bytes(6)) . '-t.' . $mimes[$tmime];
            if (move_uploaded_file($tf['tmp_name'], $dir . '/' . $tryName)) $thumbName = $tryName;
        }
    }
    $pdo->prepare('INSERT INTO entry_photos (entry_id, filename, thumb, mime, bytes, width, height, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        ->execute([$entryId, $name, $thumbName, $mime, (int)$f['size'], (int)$info[0], (int)$info[1], (int)$u['id'], ff_now()]);
    $st = $pdo->prepare('SELECT id, filename, thumb, mime, bytes FROM entry_photos WHERE entry_id = ? ORDER BY id ASC');
    $st->execute([$entryId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $ph) {
        $out[] = [
            'id' => (int)$ph['id'],
            'url' => '/uploads/' . $ph['filename'],
            'thumb' => $ph['thumb'] ? '/uploads/' . $ph['thumb'] : null,
            'mime' => $ph['mime'],
            'bytes' => (int)$ph['bytes'],
        ];
    }
    ff_json(['photos' => $out], 201);
}

if ($r === 'photos' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT p.* FROM entry_photos p JOIN entries e ON e.id = p.entry_id JOIN cycles c ON c.id = e.cycle_id WHERE p.id = ? AND c.farm_id = ?');
    $st->execute([$id, $farmId]);
    $ph = $st->fetch(PDO::FETCH_ASSOC);
    if (!$ph) ff_fail('الصورة مش موجودة', 404);
    @unlink(dirname(__DIR__) . '/uploads/' . $ph['filename']);
    if (!empty($ph['thumb'])) @unlink(dirname(__DIR__) . '/uploads/' . $ph['thumb']);
    $pdo->prepare('DELETE FROM entry_photos WHERE id = ?')->execute([$id]);
    ff_json(['ok' => true]);
}

// ---- صورة المزرعة --------------------------------------------------------------
if ($r === 'farm-photo' && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if (empty($_FILES['file']) || (int)($_FILES['file']['error'] ?? 1) !== UPLOAD_ERR_OK) ff_fail('الصورة ما وصلتش', 400);
    $f = $_FILES['file'];
    if ((int)$f['size'] <= 0) ff_fail('الملف فاضي', 400);
    if ((int)$f['size'] > 3 * 1024 * 1024) ff_fail('الصورة كبيرة، خليها أصغر من 3 ميجا', 400);
    $info = @getimagesize($f['tmp_name']);
    $mimes = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    $mime = $info['mime'] ?? '';
    if (!$info || !isset($mimes[$mime])) ff_fail('الملف مش صورة', 400);
    $dir = dirname(__DIR__) . '/uploads';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $name = 'farm' . $farmId . '-' . bin2hex(random_bytes(6)) . '.' . $mimes[$mime];
    if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $name)) ff_fail('مش قادر أحفظ الصورة', 500);
    $old = $pdo->prepare('SELECT photo FROM farms WHERE id = ?');
    $old->execute([$farmId]);
    $prev = (string)$old->fetchColumn();
    $pdo->prepare('UPDATE farms SET photo = ? WHERE id = ?')->execute([$name, $farmId]);
    // الصورة القديمة بتتشال بعد ما الجديدة اتحفظت، عشان ما نفضلش من غير صورة لو الحفظ فشل
    if ($prev !== '' && $prev !== $name && strpos($prev, 'farm' . $farmId . '-') === 0) @unlink($dir . '/' . $prev);
    ff_json(['photo' => '/uploads/' . $name]);
}

if ($r === 'farm-photo' && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $old = $pdo->prepare('SELECT photo FROM farms WHERE id = ?');
    $old->execute([$farmId]);
    $prev = (string)$old->fetchColumn();
    $pdo->prepare('UPDATE farms SET photo = NULL WHERE id = ?')->execute([$farmId]);
    if ($prev !== '' && strpos($prev, 'farm' . $farmId . '-') === 0) @unlink(dirname(__DIR__) . '/uploads/' . $prev);
    ff_json(['photo' => null]);
}

// ---- كشف حساب طرف واحد ---------------------------------------------------------
// كل اللي بين المزرعة والطرف ده من أول يوم لحد النهاردة، بالترتيب، والرصيد في الآخر.
if ($r === 'statement' && !$id && $method === 'GET') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $who = trim((string)($_GET['who'] ?? ''));
    if ($who === '') ff_fail('اكتب اسم الطرف');
    $lines = [];
    $add = function ($date, $label, $note, $debit, $credit, $kind) use (&$lines) {
        $lines[] = ['date' => (string)$date, 'label' => $label, 'note' => (string)$note,
            'debit' => round((float)$debit, 2), 'credit' => round((float)$credit, 2), 'kind' => $kind];
    };
    // البيوع باسمه: الآجل بيزود اللي ليه، والكاش بيتقفل في نفس اليوم
    $st = $pdo->prepare('SELECT e.id, e.entry_date, e.kind, e.amount, e.kg, e.credit, e.note FROM entries e JOIN cycles c ON c.id = e.cycle_id WHERE c.farm_id = ? AND e.party = ? AND e.kind = ? ORDER BY e.entry_date, e.id');
    $st->execute([$farmId, $who, 'sale']);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $e) {
        $amt = (float)$e['amount'];
        if ($amt <= 0) continue;
        $note = trim((string)$e['note']);
        if ((float)$e['kg'] > 0) $note = rtrim(rtrim(number_format((float)$e['kg'], 2, '.', ''), '0'), '.') . ' كجم' . ($note !== '' ? ' · ' . $note : '');
        if ((int)$e['credit'] === 1) {
            $add($e['entry_date'], 'بيعة آجل', $note, $amt, 0, 'sale');
        } else {
            $add($e['entry_date'], 'بيعة كاش', $note, $amt, $amt, 'sale-cash');
        }
    }
    // حسابات اتفتحت لوحدها من غير حركة
    $st = $pdo->prepare('SELECT * FROM receivables WHERE farm_id = ? AND who = ? AND (entry_id IS NULL OR entry_id = 0) ORDER BY created_at, id');
    $st->execute([$farmId, $who]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r0) {
        $add(substr((string)$r0['created_at'], 0, 10), 'حساب مفتوح', (string)$r0['note'], (float)$r0['amount'], 0, 'recv');
    }
    // اللي اتقبض منه
    $st = $pdo->prepare('SELECT p.paid_on, p.amount, p.note, p.method FROM payments p JOIN receivables r ON r.id = p.receivable_id WHERE p.farm_id = ? AND r.who = ? ORDER BY p.paid_on, p.id');
    $st->execute([$farmId, $who]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $pm) {
        $add($pm['paid_on'], 'دفعة اتقبضت', (string)$pm['note'], 0, (float)$pm['amount'], 'payment');
    }
    // اللي عليه هو (مورد): ديونه واللي اتدفع منها
    $st = $pdo->prepare('SELECT * FROM payables WHERE farm_id = ? AND who = ? ORDER BY created_at, id');
    $st->execute([$farmId, $who]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $pv) {
        $note = trim((string)$pv['note']);
        $add(substr((string)$pv['created_at'], 0, 10), 'دين عليه', $note, (float)$pv['amount'], 0, 'payable');
        if ((float)$pv['paid_amount'] > 0) {
            $add(substr((string)$pv['created_at'], 0, 10), 'اتدفع من الدين', $note, 0, (float)$pv['paid_amount'], 'payable-paid');
        }
    }
    // نقلات علف مدفوعة كاش من غير دين
    $st = $pdo->prepare('SELECT * FROM feed_moves WHERE farm_id = ? AND who = ? AND (payable_id IS NULL OR payable_id = 0) ORDER BY move_date, id');
    $st->execute([$farmId, $who]);
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $fm) {
        $amt = (float)$fm['price'];
        if ($amt <= 0) continue;
        $label = 'نقلة علف كاش — ' . rtrim(rtrim(number_format((float)$fm['sacks'], 2, '.', ''), '0'), '.') . ' شوال';
        $add($fm['move_date'], $label, (string)$fm['note'], $amt, $amt, 'feed-cash');
    }
    // الترتيب بالتاريخ، والأقدم الأول
    usort($lines, function ($a, $b) { return strcmp($a['date'], $b['date']); });
    $bal = 0.0; $td = 0.0; $tc = 0.0; $hasIn = false; $hasOut = false;
    foreach ($lines as $i => $l) {
        $bal += $l['debit'] - $l['credit'];
        $td += $l['debit']; $tc += $l['credit'];
        $lines[$i]['balance'] = round($bal, 2);
        if (in_array($l['kind'], ['sale', 'sale-cash', 'payment', 'recv'], true)) $hasIn = true;
        if (in_array($l['kind'], ['payable', 'payable-paid', 'feed-cash'], true)) $hasOut = true;
    }
    $side = ($hasOut && !$hasIn) ? 'out' : 'in';
    $fq = $pdo->prepare('SELECT name, owner FROM farms WHERE id = ?');
    $fq->execute([ff_farm_id($pdo)]);
    $fr = $fq->fetch(PDO::FETCH_ASSOC) ?: ['name' => '', 'owner' => ''];
    ff_json(['who' => $who, 'side' => $side, 'farm' => $fr['name'], 'owner' => $fr['owner'], 'lines' => $lines,
        'totalDebit' => round($td, 2), 'totalCredit' => round($tc, 2), 'balance' => round($bal, 2)]);
}

// ---- مخزن العلف ---------------------------------------------------------------
if ($r === 'feed' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        $kind = (($b['kind'] ?? 'in') === 'out') ? 'out' : 'in';
        // نوع العلف: علف مصنّع أو سبلة. السبلة بتتجاب بالعربية مش بالشوال،
        // فالنقلة بتتسجل بعدد النقلات، والوزن والسعر اختياريين.
        $fk = in_array(($b['feed_kind'] ?? 'feed'), ['sabla', 'kona'], true) ? (string)$b['feed_kind'] : 'feed';
        $loads = round((float)($b['loads'] ?? 0), 2);
        $sacks = round((float)($b['sacks'] ?? 0), 2);
        $sackKg = (float)($b['sack_kg'] ?? 25);
        $kg = round((float)($b['kg'] ?? 0), 2);
        if ($sacks <= 0 && $kg <= 0 && $loads <= 0) ff_fail($fk === 'sabla' ? 'اكتب عدد النقلات' : 'اكتب عدد الشوالات');
        if ($sacks > 0 && $sackKg <= 0) ff_fail('وزن الشوال لازم يكون أكبر من صفر');
        if ($sacks > 0) $kg = round($sacks * $sackKg, 2);
        $name = trim((string)($b['feed'] ?? ''));
        if ($name === '') $name = ($fk === 'sabla') ? 'سبلة' : 'علف';
        $price = round((float)($b['price'] ?? 0), 2);
        $who = trim((string)($b['who'] ?? ''));
        $sid = $who !== '' ? ff_supplier_id($pdo, $farmId, $who) : null;
        $pdo->prepare('INSERT INTO feed_moves (farm_id, kind, feed_kind, loads, feed_name, sacks, sack_kg, kg, price, who, supplier_id, move_date, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $kind, $fk, $loads, $name, $sacks, $sackKg, $kg, $price,
                $who !== '' ? $who : null, $sid,
                (string)($b['date'] ?? ff_today()), $b['note'] ?? null, ff_uid(), ff_now()]);
        $moveId = (int)$pdo->lastInsertId();
        // نقلة علف على الحساب: الدين بيتسجل مرة واحدة، مربوط بالنقلة من الناحيتين
        if ($kind === 'in' && !empty($b['credit']) && $price > 0) {
            $payerName = $who !== '' ? $who : 'مورد العلف';
            if ($sid === null) $sid = ff_supplier_id($pdo, $farmId, $payerName);
            $pdo->prepare('INSERT INTO payables (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at, supplier_id) VALUES (?,?,?,?,?,?,?,?,?)')
                ->execute([$farmId, $payerName, $price, 0, null, null,
                    ff_move_label($fk, $name, $sacks, $loads), ff_now(), $sid]);
            $pid = (int)$pdo->lastInsertId();
            $pdo->prepare('UPDATE feed_moves SET payable_id = ?, supplier_id = ? WHERE id = ?')->execute([$pid, $sid, $moveId]);
        }
        ff_json(['feed' => ff_feed($pdo, $farmId), 'move_id' => $moveId, 'suppliers' => (function () use ($pdo, $farmId) { ff_suppliers_sync($pdo, $farmId); return ff_suppliers($pdo, $farmId); })()], 201);
    }
    ff_json(ff_feed($pdo, $farmId));
}

// مورد جديد بالاسم. الاسم هو المفتاح، والاسم المتكرر بيترفض بدل ما يعمل صفين لنفس المورد.
if ($r === 'suppliers' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    if ($name === '') ff_fail('اكتب اسم المورد');
    $st = $pdo->prepare('SELECT id FROM suppliers WHERE farm_id = ? AND name = ?');
    $st->execute([$farmId, $name]);
    if ($st->fetchColumn()) ff_fail('فيه مورد بالاسم ده بالفعل', 409);
    $pdo->prepare('INSERT INTO suppliers (farm_id, name, created_at) VALUES (?,?,?)')->execute([$farmId, $name, ff_now()]);
    ff_suppliers_sync($pdo, $farmId);
    ff_json(['suppliers' => ff_suppliers($pdo, $farmId)], 201);
}

// تغيير اسم مورد: الاسم هو المفتاح، فالتصحيح بيمشي على الديون والنقلات اللي باسمه كمان،
// وإلا المزامنة كانت هترجّع الاسم القديم أول ما تشتغل.
if ($r === 'suppliers' && $id && $method === 'PUT') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id, name FROM suppliers WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $sup = $st->fetch(PDO::FETCH_ASSOC);
    if (!$sup) ff_fail('المورد مش موجود', 404);
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    if ($name === '') ff_fail('اكتب اسم المورد');
    if ($name === (string)$sup['name']) ff_json(['suppliers' => ff_suppliers($pdo, $farmId)]);
    $dup = $pdo->prepare('SELECT id FROM suppliers WHERE farm_id = ? AND name = ? AND id <> ?');
    $dup->execute([$farmId, $name, $id]);
    if ($dup->fetchColumn()) ff_fail('فيه مورد تاني بالاسم ده، اختار اسم مختلف', 409);
    $old = (string)$sup['name'];
    $pdo->prepare('UPDATE suppliers SET name = ? WHERE id = ? AND farm_id = ?')->execute([$name, $id, $farmId]);
    $pdo->prepare('UPDATE payables SET who = ? WHERE farm_id = ? AND (supplier_id = ? OR who = ?)')->execute([$name, $farmId, $id, $old]);
    $pdo->prepare('UPDATE feed_moves SET who = ? WHERE farm_id = ? AND (supplier_id = ? OR who = ?)')->execute([$name, $farmId, $id, $old]);
    ff_suppliers_sync($pdo, $farmId);
    ff_json(['suppliers' => ff_suppliers($pdo, $farmId), 'payables' => ff_dues($pdo, $farmId, 'payables')]);
}

// مورد اتكتب بالغلط: يتشال بس لو مفيش عليه ديون ولا نقلات
if ($r === 'suppliers' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id, name FROM suppliers WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $sup = $st->fetch(PDO::FETCH_ASSOC);
    if (!$sup) ff_fail('المورد مش موجود', 404);
    $chk = $pdo->prepare('SELECT (SELECT COUNT(*) FROM payables WHERE farm_id = ? AND (supplier_id = ? OR who = ?)) + (SELECT COUNT(*) FROM feed_moves WHERE farm_id = ? AND (supplier_id = ? OR who = ?))');
    $chk->execute([$farmId, $id, $sup['name'], $farmId, $id, $sup['name']]);
    if ((int)$chk->fetchColumn() > 0) ff_fail('عليه ديون أو نقلات — شيلهم الأول وبعدين امسح المورد', 409);
    $pdo->prepare('DELETE FROM suppliers WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['suppliers' => ff_suppliers($pdo, $farmId)]);
}

// تعديل نقلة علف: نفس حساب الإضافة. الدين المربوط بالنقلة بيتظبط معاها،
// وما بيتلمسش لو اتصرف منه حاجة أو لو المبلغ الجديد أقل من اللي اتصرف.
if ($r === 'feed' && $id && $method === 'PUT') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM feed_moves WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $mv = $st->fetch(PDO::FETCH_ASSOC);
    if (!$mv) ff_fail('النقلة مش موجودة', 404);
    $b = ff_body();
    $kind = (($b['kind'] ?? $mv['kind']) === 'out') ? 'out' : 'in';
    $fk = (($b['feed_kind'] ?? $mv['feed_kind'] ?? 'feed') === 'sabla') ? 'sabla' : 'feed';
    $loads = round((float)($b['loads'] ?? $mv['loads'] ?? 0), 2);
    $sacks = round((float)($b['sacks'] ?? $mv['sacks']), 2);
    $sackKg = (float)($b['sack_kg'] ?? $mv['sack_kg']);
    $kg = round((float)($b['kg'] ?? $mv['kg'] ?? 0), 2);
    if ($sacks <= 0 && $kg <= 0 && $loads <= 0) ff_fail($fk === 'sabla' ? 'اكتب عدد النقلات' : 'اكتب عدد الشوالات');
    if ($sacks > 0 && $sackKg <= 0) ff_fail('وزن الشوال لازم يكون أكبر من صفر');
    if ($sacks > 0) $kg = round($sacks * $sackKg, 2);
    $name = trim((string)($b['feed'] ?? $mv['feed_name']));
    if ($name === '') $name = ($fk === 'sabla') ? 'سبلة' : 'علف';
    $price = round((float)($b['price'] ?? $mv['price']), 2);
    $who = array_key_exists('who', $b) ? trim((string)$b['who']) : trim((string)$mv['who']);
    $sid = $who !== '' ? ff_supplier_id($pdo, $farmId, $who) : null;
    $date = (string)($b['date'] ?? $mv['move_date']);
    $note = array_key_exists('note', $b) ? ($b['note'] ?: null) : $mv['note'];
    $pid = (int)($mv['payable_id'] ?? 0);
    $wantCredit = $kind === 'in' && !empty($b['credit']) && $price > 0;
    if ($pid) {
        $pp = $pdo->prepare('SELECT paid_amount FROM payables WHERE id = ? AND farm_id = ?');
        $pp->execute([$pid, $farmId]);
        $paid = $pp->fetchColumn();
        if ($paid !== false && (float)$paid > 0 && (!$wantCredit || $price + 0.001 < (float)$paid)) {
            ff_fail('النقلة دي عليها سداد متسجل، ما ينفعش تتعدل للمبلغ ده', 409);
        }
    }
    $pdo->prepare('UPDATE feed_moves SET kind = ?, feed_kind = ?, loads = ?, feed_name = ?, sacks = ?, sack_kg = ?, kg = ?, price = ?, who = ?, supplier_id = ?, move_date = ?, note = ? WHERE id = ? AND farm_id = ?')
        ->execute([$kind, $fk, $loads, $name, $sacks, $sackKg, $kg, $price,
            $who !== '' ? $who : null, $sid, $date, $note, $id, $farmId]);
    if ($pid && $wantCredit) {
        $pdo->prepare('UPDATE payables SET who = ?, amount = ?, note = ?, supplier_id = ? WHERE id = ? AND farm_id = ?')
            ->execute([$who !== '' ? $who : 'مورد العلف', $price, ff_move_label($fk, $name, $sacks, $loads), $sid, $pid, $farmId]);
    } elseif ($pid && !$wantCredit) {
        $pdo->prepare('DELETE FROM payables WHERE id = ? AND farm_id = ?')->execute([$pid, $farmId]);
        $pdo->prepare('UPDATE feed_moves SET payable_id = NULL WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    } elseif (!$pid && $wantCredit) {
        $payerName = $who !== '' ? $who : 'مورد العلف';
        if ($sid === null) $sid = ff_supplier_id($pdo, $farmId, $payerName);
        $pdo->prepare('INSERT INTO payables (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at, supplier_id) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $payerName, $price, 0, null, null, ff_move_label($fk, $name, $sacks, $loads), ff_now(), $sid]);
        $newPid = (int)$pdo->lastInsertId();
        $pdo->prepare('UPDATE feed_moves SET payable_id = ?, supplier_id = ? WHERE id = ? AND farm_id = ?')->execute([$newPid, $sid, $id, $farmId]);
    }
    ff_suppliers_sync($pdo, $farmId);
    ff_json(['feed' => ff_feed($pdo, $farmId), 'payables' => ff_dues($pdo, $farmId, 'payables'), 'suppliers' => ff_suppliers($pdo, $farmId)]);
}

if ($r === 'feed' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT payable_id FROM feed_moves WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $pid = $st->fetchColumn();
    if ($pid) $pdo->prepare('DELETE FROM payables WHERE id = ?')->execute([(int)$pid]);
    $pdo->prepare('DELETE FROM feed_moves WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['feed' => ff_feed($pdo, $farmId), 'payables' => ff_dues($pdo, $farmId, 'payables')]);
}

// ---- قراءات المية اليومية لكل حوض ----------------------------------------------
if ($r === 'water' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        $pondId = (int)($b['pond_id'] ?? 0);
        if (!$pondId) ff_fail('اختار الحوض');
        $num = function ($v) { return ($v === null || $v === '') ? null : (float)$v; };
        $do = $num($b['do_mg'] ?? null); $temp = $num($b['temp_c'] ?? null);
        $ph = $num($b['ph'] ?? null); $am = $num($b['ammonia'] ?? null);
        if ($do === null && $temp === null && $ph === null && $am === null
            && $num($b['water_change_pct'] ?? null) === null && $num($b['aerator_hours'] ?? null) === null) {
            ff_fail('اكتب قراية واحدة على الأقل');
        }
        // القراية على الحوض، والفلوس على جسم المية اللي الحوض متوصل معاه
        $unitCy = ff_unit_cycle($pdo, (int)$farmId, (int)$pondId);
        $cycleId = $unitCy ? (int)$unitCy['id'] : null;
        // القراية ممكن تتعلّق بمناوبة المية، فالقراية الوحشة يبقى ليها سبب مكتوب
        $turnId = (int)($b['turn_id'] ?? 0) ?: null;
        if ($turnId) {
            $ts = $pdo->prepare('SELECT id FROM water_turns WHERE id = ? AND farm_id = ?');
            $ts->execute([$turnId, $farmId]);
            if (!$ts->fetchColumn()) $turnId = null;
        }
        $pdo->prepare('INSERT INTO water_readings (farm_id, pond_id, cycle_id, turn_id, reading_date, do_mg, temp_c, ph, ammonia, water_change_pct, aerator_hours, note, created_at, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $pondId, $cycleId, $turnId, (string)($b['reading_date'] ?? ff_today()), $do, $temp, $ph, $am,
                $num($b['water_change_pct'] ?? null), $num($b['aerator_hours'] ?? null), $b['note'] ?? null, ff_now(), ff_uid()]);
        ff_json(['water' => ff_water($pdo, $farmId)], 201);
    }
    ff_json(['water' => ff_water($pdo, $farmId)]);
}

if ($r === 'water' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $pdo->prepare('DELETE FROM water_readings WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['water' => ff_water($pdo, $farmId)]);
}

// ---- مناوبة المية: تاريخ ووقت من/إلى، والرد عليها بضغطة، ومناوبة عدّت من غير رد تفضل من غير رد ----
if ($r === 'water-turns' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        $date = trim((string)($b['date'] ?? ''));
        $from = trim((string)($b['from'] ?? ''));
        $to = trim((string)($b['to'] ?? ''));
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) ff_fail('اكتب تاريخ المناوبة');
        $okTime = function ($t) { return preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $t) === 1; };
        if (!$okTime($from) || !$okTime($to)) ff_fail('اختار وقت المناوبة من وإلى');
        if (strcmp($to, $from) <= 0) ff_fail('وقت النهاية لازم يكون بعد البداية');
        $kind = (($b['kind'] ?? 'turn') === 'none') ? 'none' : 'turn';
        $wkr = isset($b['worker_id']) && $b['worker_id'] !== '' ? (int)$b['worker_id'] : null;
        if ($wkr !== null) {
            $chk = $pdo->prepare('SELECT id FROM workers WHERE id = ? AND farm_id = ?');
            $chk->execute([$wkr, $farmId]);
            if (!$chk->fetchColumn()) $wkr = null;
        }
        $pdo->prepare('INSERT INTO water_turns (farm_id, kind, turn_date, from_time, to_time, source, note, created_at, user_id, worker_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $kind, $date, $from, $to, trim((string)($b['source'] ?? '')), ($b['note'] ?? null), ff_now(), ff_uid(), $wkr]);
        ff_json(['waterTurns' => ff_water_turns($pdo, $farmId)], 201);
    }
    ff_json(['waterTurns' => ff_water_turns($pdo, $farmId)]);
}

if ($r === 'water-turns' && $id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id FROM water_turns WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetchColumn()) ff_fail('المناوبة مش موجودة', 404);
    if ($method === 'POST') {
        $b = ff_body();
        $a = $b['answer'] ?? null;
        if ($a === null || $a === '') {
            // رجوع عن الرد: المناوبة ترجع "محدش قال" بدل ما تفضل وصلت أو ماوصلتش
            $pdo->prepare('UPDATE water_turns SET answer = NULL, answered_at = NULL, answered_by = NULL WHERE id = ? AND farm_id = ?')
                ->execute([$id, $farmId]);
        } else {
            if (!in_array($a, ['arrived', 'missed'], true)) ff_fail('الرد مش معروف');
            $pdo->prepare('UPDATE water_turns SET answer = ?, answered_at = ?, answered_by = ? WHERE id = ? AND farm_id = ?')
                ->execute([$a, ff_now(), ff_uid(), $id, $farmId]);
        }
        ff_json(['waterTurns' => ff_water_turns($pdo, $farmId)]);
    }
    if ($method === 'DELETE') {
        $pdo->prepare('UPDATE water_readings SET turn_id = NULL WHERE turn_id = ? AND farm_id = ?')->execute([$id, $farmId]);
        $pdo->prepare('DELETE FROM water_turns WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
        ff_json(['waterTurns' => ff_water_turns($pdo, $farmId), 'water' => ff_water($pdo, $farmId)]);
    }
}

// ---- التجفيف: الحوض بين دورة ودورة ----------------------------------------------
if ($r === 'dryings' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        $pondId = (int)($b['pond_id'] ?? 0);
        if (!$pondId) ff_fail('اختار الحوض');
        $ps = $pdo->prepare('SELECT id FROM ponds WHERE id = ? AND farm_id = ?');
        $ps->execute([$pondId, $farmId]);
        if (!$ps->fetchColumn()) ff_fail('الحوض مش موجود', 404);
        $from = trim((string)($b['from_date'] ?? ''));
        if ($from === '') ff_fail('اكتب من إمتى الحوض قافل');
        $to = trim((string)($b['to_date'] ?? ''));
        $ready = trim((string)($b['ready_date'] ?? ''));
        if ($to !== '' && $to < $from) ff_fail('آخر يوم تجفيف قبل أول يوم');
        if ($ready !== '' && $ready < $from) ff_fail('يوم الجاهزية قبل القفلة');
        $note = trim((string)($b['note'] ?? ''));
        $pdo->prepare('INSERT INTO pond_dryings (farm_id, pond_id, from_date, to_date, ready_date, treatments, note, cost, created_at, user_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $pondId, $from, $to !== '' ? $to : null, $ready !== '' ? $ready : null,
                trim((string)($b['treatments'] ?? '')), $note !== '' ? $note : null,
                isset($b['cost']) ? round((float)$b['cost'], 2) : 0.0, ff_now(), ff_uid()]);
        $dry = ff_dryings($pdo, $farmId);
        ff_json(['dryings' => $dry, 'emptyPonds' => ff_empty_ponds_all($pdo, $farmId, $dry)], 201);
    }
    $dry = ff_dryings($pdo, $farmId);
    ff_json(['dryings' => $dry, 'emptyPonds' => ff_empty_ponds_all($pdo, $farmId, $dry)]);
}

// ---- تعبئة الحوض: المية اللي بتدخل قبل الدورة، ومصاريفها ----------------------
if ($r === 'fills' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        $pondId = (int)($b['pond_id'] ?? 0);
        if (!$pondId) ff_fail('اختار الحوض');
        $ps = $pdo->prepare('SELECT id FROM ponds WHERE id = ? AND farm_id = ?');
        $ps->execute([$pondId, $farmId]);
        if (!$ps->fetchColumn()) ff_fail('الحوض مش موجود', 404);
        $date = trim((string)($b['fill_date'] ?? ''));
        if ($date === '') $date = ff_today();
        $pdo->prepare('INSERT INTO pond_fills (farm_id, pond_id, fill_date, source, m3, hours, cost, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $pondId, $date, trim((string)($b['source'] ?? '')),
                (isset($b['m3']) && $b['m3'] !== '') ? (float)$b['m3'] : null,
                (isset($b['hours']) && $b['hours'] !== '') ? (float)$b['hours'] : null,
                round((float)($b['cost'] ?? 0), 2), $b['note'] ?? null, ff_uid(), ff_now()]);
        ff_json(['fills' => ff_fills($pdo, $farmId), 'id' => (int)$pdo->lastInsertId()], 201);
    }
    ff_json(['fills' => ff_fills($pdo, $farmId)]);
}

if ($r === 'fills' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id FROM pond_fills WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetchColumn()) ff_fail('التعبئة مش موجودة', 404);
    $pdo->prepare('DELETE FROM pond_fills WHERE id = ?')->execute([$id]);
    ff_json(['fills' => ff_fills($pdo, $farmId)]);
}

// القفلة المفتوحة بتتقفل بتاريخ جاهزية، أو بتتعدل، أو بتتشال. أي حقل مش مبعوت يفضل زي ما هو.
if ($r === 'dryings' && $id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM pond_dryings WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) ff_fail('التجفيف مش موجود', 404);
    if ($method === 'DELETE') {
        $pdo->prepare('UPDATE stocking_lots SET drying_id = NULL WHERE drying_id = ? AND farm_id = ?')->execute([$id, $farmId]);
        $pdo->prepare('DELETE FROM pond_dryings WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
        $dry = ff_dryings($pdo, $farmId);
        ff_json(['dryings' => $dry, 'emptyPonds' => ff_empty_ponds_all($pdo, $farmId, $dry), 'stockingLots' => ff_stocking_lots($pdo, $farmId)]);
    }
    if ($method === 'POST' || $method === 'PUT') {
        $b = ff_body();
        $pick = function (string $k, $cur) use ($b) {
            if (!array_key_exists($k, $b)) return $cur === null ? '' : (string)$cur;
            return $b[$k] === null ? '' : trim((string)$b[$k]);
        };
        $from = $pick('from_date', $row['from_date']);
        if ($from === '') ff_fail('اكتب من إمتى الحوض قافل');
        $to = $pick('to_date', $row['to_date']);
        $ready = $pick('ready_date', $row['ready_date']);
        if ($to !== '' && $to < $from) ff_fail('آخر يوم تجفيف قبل أول يوم');
        if ($ready !== '' && $ready < $from) ff_fail('يوم الجاهزية قبل القفلة');
        $note = $pick('note', $row['note']);
        $pdo->prepare('UPDATE pond_dryings SET from_date = ?, to_date = ?, ready_date = ?, treatments = ?, note = ?, cost = ? WHERE id = ? AND farm_id = ?')
            ->execute([$from, $to !== '' ? $to : null, $ready !== '' ? $ready : null, $pick('treatments', $row['treatments']),
                $note !== '' ? $note : null,
                array_key_exists('cost', $b) ? round((float)$b['cost'], 2) : (float)$row['cost'], $id, $farmId]);
        $dry = ff_dryings($pdo, $farmId);
        ff_json(['dryings' => $dry, 'emptyPonds' => ff_empty_ponds_all($pdo, $farmId, $dry), 'stockingLots' => ff_stocking_lots($pdo, $farmId)]);
    }
}

// ---- عينات الوزن: سجل، ومتوسط الوزن الأخير هو اللي الحسابات بتمشي عليه --------
if ($r === 'samples' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $cycleId = (int)($b['cycle_id'] ?? 0);
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ? AND farm_id = ?');
    $st->execute([$cycleId, $farmId]);
    $cycle = $st->fetch(PDO::FETCH_ASSOC);
    if (!$cycle) ff_fail('الدورة مش موجودة', 404);
    $avg = round((float)($b['avg_g'] ?? 0), 1);
    if ($avg <= 0) ff_fail('وزن السمكة لازم يكون أكبر من صفر');
    $date = (string)($b['sample_date'] ?? ff_today());
    $pdo->prepare('INSERT INTO samples (cycle_id, pond_id, sample_date, avg_g, fish_count, note, created_at, user_id) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$cycleId, $cycle['pond_id'] === null ? null : (int)$cycle['pond_id'], $date, $avg, (int)($b['fish_count'] ?? 0), $b['note'] ?? null, ff_now(), ff_uid()]);
    ff_samples_sync($pdo, $cycleId);
    $st->execute([$cycleId, $farmId]);
    ff_json(ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC)), 201);
}

if ($r === 'samples' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT s.* FROM samples s JOIN cycles c ON c.id = s.cycle_id WHERE s.id = ? AND c.farm_id = ?');
    $st->execute([$id, $farmId]);
    $smp = $st->fetch(PDO::FETCH_ASSOC);
    if (!$smp) ff_fail('العينة مش موجودة', 404);
    $pdo->prepare('DELETE FROM samples WHERE id = ?')->execute([$id]);
    ff_samples_sync($pdo, (int)$smp['cycle_id']);
    $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ?');
    $st->execute([(int)$smp['cycle_id']]);
    ff_json(ff_cycle_payload($st->fetch(PDO::FETCH_ASSOC)));
}

// ---- سجل العلاج: الدوا اللي اتحط، وجرعته، وتكلفته لو اتسجلت ---------------
if ($r === 'treatments' && !$id && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $farmId = ff_farm_id($pdo);
    $pondId = (int)($b['pond_id'] ?? 0);
    $product = trim((string)($b['product'] ?? ''));
    if (!$pondId) ff_fail('اختار الحوض');
    if ($product === '') ff_fail('اكتب اسم الدوا');
    $st = $pdo->prepare('SELECT id FROM ponds WHERE id = ? AND farm_id = ?');
    $st->execute([$pondId, $farmId]);
    if (!$st->fetchColumn()) ff_fail('الحوض مش موجود', 404);
    $cycleId = (int)($b['cycle_id'] ?? 0);
    if (!$cycleId) {
        $unitCy = ff_unit_cycle($pdo, (int)$farmId, (int)$pondId);
        $cycleId = $unitCy ? (int)$unitCy['id'] : 0;
    }
    $date = (string)($b['treat_date'] ?? ff_today());
    $cost = (float)($b['cost'] ?? 0);
    $entryId = null;
    // تكلفة الدوا مصروف حقيقي: بتتسجل حركة في السجل عشان الحسابات تفضل في مكان واحد.
    if ($cost > 0 && $cycleId) {
        $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, entry_date, created_at) VALUES (?,?,?,?,?,?,?)')
            ->execute([$cycleId, 'expense', 'أدوية', 'علاج: ' . $product, $cost, $date, ff_now()]);
        $entryId = (int)$pdo->lastInsertId();
    }
    $pdo->prepare('INSERT INTO treatments (farm_id, pond_id, cycle_id, treat_date, product, dose, unit, reason, note, cost, entry_id, created_at, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$farmId, $pondId, $cycleId ?: null, $date, $product, $b['dose'] ?? null, $b['unit'] ?? null,
            $b['reason'] ?? null, $b['note'] ?? null, $cost, $entryId, ff_now(), ff_uid()]);
    ff_json(['treatments' => ff_treatments($pdo, $farmId)], 201);
}

if ($r === 'treatments' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM treatments WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $t = $st->fetch(PDO::FETCH_ASSOC);
    if (!$t) ff_fail('السجل مش موجود', 404);
    // الحركة اللي اتولدت من السجل ده تمسح معاه، وإلا التكلفة تفضل في الحسابات لوحدها.
    if (!empty($t['entry_id'])) $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([(int)$t['entry_id']]);
    $pdo->prepare('DELETE FROM treatments WHERE id = ?')->execute([$id]);
    ff_json(['treatments' => ff_treatments($pdo, $farmId)]);
}

// ---- لوطات التسكين: كل نوع بيتسجل لوحده بعدده ووزنه وسعره ومفرخه -------------
if ($r === 'lots' && !$id && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $farmId = ff_farm_id($pdo);
    $pondId = (int)($b['pond_id'] ?? 0);
    $species = trim((string)($b['species'] ?? ''));
    $count = (int)($b['fish_count'] ?? 0);
    // المزرعة المفتوحة: التسكين على المزرعة كلها، مفيش حوض
    // التسكين على جسم المية: حوض لوحده، ولا مجموعة أحواض متوصلة مع بعض (مفيش حوض)
    $chainsLots = ff_pond_chains($pdo, (int)$farmId);
    $chainLots = $pondId ? ($chainsLots['ponds'][$pondId] ?? null) : null;
    $isGroupLots = $chainLots && $chainLots['size'] > 1;
    if ($isGroupLots) $pondId = 0;
    if (!$pondId && !$isGroupLots && !(int)($b['cycle_id'] ?? 0)) ff_fail('اختار الحوض');
    if ($species === '') ff_fail('اكتب نوع السمك');
    if ($count <= 0) ff_fail('عدد الإصبعية لازم يكون أكبر من صفر');
    if ($pondId) {
        $st = $pdo->prepare('SELECT id FROM ponds WHERE id = ? AND farm_id = ?');
        $st->execute([$pondId, $farmId]);
        if (!$st->fetchColumn()) ff_fail('الحوض مش موجود', 404);
    }
    $cycleId = (int)($b['cycle_id'] ?? 0);
    if (!$cycleId && $isGroupLots) {
        $st = $pdo->prepare("SELECT id FROM cycles WHERE farm_id = ? AND group_key = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
        $st->execute([(int)$farmId, (int)$chainLots['key']]);
        $cycleId = (int)($st->fetchColumn() ?: 0);
    }
    if (!$cycleId && $pondId) {
        $st = $pdo->prepare("SELECT id FROM cycles WHERE pond_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
        $st->execute([$pondId]);
        $cycleId = (int)($st->fetchColumn() ?: 0);
    }
    if (!$cycleId) ff_fail('مفيش دورة شغالة على ' . ($isGroupLots ? implode(' + ', $chainLots['names']) : 'الحوض'), 404);
    // لو الدورة دورة مجموعة، التسكينة بتتسجل عليها من غير حوض
    $cyLotsSt = $pdo->prepare('SELECT group_key, pond_id FROM cycles WHERE id = ? AND farm_id = ?');
    $cyLotsSt->execute([$cycleId, (int)$farmId]);
    $cyLotsRow = $cyLotsSt->fetch(PDO::FETCH_ASSOC);
    if (!$cyLotsRow) ff_fail('الدورة مش موجودة', 404);
    if (!empty($cyLotsRow['group_key']) || empty($cyLotsRow['pond_id'])) $pondId = 0;
    $avgG = isset($b['avg_g']) && (float)$b['avg_g'] > 0 ? (float)$b['avg_g'] : null;
    $perThousand = isset($b['unit_price']) && (float)$b['unit_price'] > 0 ? (float)$b['unit_price'] : null;
    // نوع التسكين: هبوش أو زريعة أو زريعة محضنة. أي حاجة تانية بترجع لزريعة
    $stockKind = (string)($b['stock_kind'] ?? 'زريعة');
    if (!in_array($stockKind, ['هبوش', 'زريعة', 'زريعة محضنة'], true)) $stockKind = 'زريعة';
    // حماية: الخانة دي سعر الألف، مش سعر السمكة ولا إجمالي التسكينة
    if ($perThousand !== null && $perThousand > 10000) {
        ff_fail('السعر مش منطقي: ' . number_format($perThousand) . ' جنيه للألف يعني ' . round($perThousand / 1000, 2) . ' جنيه للسمكة. الخانة دي سعر الألف إصبعية.');
    }
    $cost = isset($b['cost']) && (float)$b['cost'] > 0 ? round((float)$b['cost'], 2)
        : ($perThousand !== null ? round(($count / 1000) * $perThousand, 2) : 0.0);
    $date = (string)($b['lot_date'] ?? ff_today());
    $supplier = isset($b['supplier']) && trim((string)$b['supplier']) !== '' ? trim((string)$b['supplier']) : null;
    // التسكينة ممكن تتعلّم على القفلة اللي قبلها، فبداية الدورة الحقيقية تبان
    $dryingId = (int)($b['drying_id'] ?? 0);
    if ($dryingId) {
        $ds = $pdo->prepare('SELECT id FROM pond_dryings WHERE id = ? AND farm_id = ? AND pond_id = ?');
        $ds->execute([$dryingId, $farmId, $pondId]);
        if (!$ds->fetchColumn()) $dryingId = 0;
    }
    // الفلوس في مكان واحد: اللوط بيكتب حركة إصبعية في السجل، والاتنين مربوطين بـ entry_id
    $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, fish_count, party, note, entry_date, created_at, species, stocked_avg_g, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$cycleId, 'stock', 'إصبعية', $stockKind . ' ' . $species, $cost, $count, $supplier, $b['note'] ?? null, $date, ff_now(), $species, $avgG, ff_uid()]);
    $entryId = (int)$pdo->lastInsertId();
    $pdo->prepare('INSERT INTO stocking_lots (farm_id, pond_id, cycle_id, species, fish_count, avg_g, unit_price, cost, supplier, lot_date, note, entry_id, created_at, user_id, drying_id, stock_kind) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$farmId, $pondId ?: null, $cycleId, $species, $count, $avgG, $perThousand, $cost, $supplier, $date, $b['note'] ?? null, $entryId, ff_now(), ff_uid(), $dryingId ?: null, $stockKind]);
    ff_cycle_stock_sync($pdo, $cycleId);
    ff_json(['stockingLots' => ff_stocking_lots($pdo, $farmId), 'lot_id' => (int)$pdo->lastInsertId()], 201);
}

if ($r === 'lots' && $id && ($method === 'PUT' || $method === 'DELETE')) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM stocking_lots WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $lot = $st->fetch(PDO::FETCH_ASSOC);
    if (!$lot) ff_fail('التسكينة مش موجودة', 404);
    if ($method === 'PUT') {
        // النوع بس هو اللي يتعدل: التسكينات القديمة اتسجلت قبل اللوطات،
        // ونوعها "غير محدد" لحد ما هو يقول.
        $b = ff_body();
        $species = trim((string)($b['species'] ?? ''));
        // فاضي = رجّعها غير محدد. التسمية مش اتجاه واحد: لو اختار غلط لازم يرجع من الموبايل
        $pdo->prepare('UPDATE stocking_lots SET species = ? WHERE id = ?')->execute([$species !== '' ? $species : null, $id]);
        if (!empty($lot['entry_id'])) {
            $pdo->prepare('UPDATE entries SET species = ?, category = ?, title = ? WHERE id = ?')
                ->execute([$species !== '' ? $species : null, 'إصبعية', $species !== '' ? 'إصبعية ' . $species : 'إصبعية', (int)$lot['entry_id']]);
        }
        // السعر: التسكينة اللي اتسجلت من غير سعر بتسيب تكلفة الدورة ناقصة، فالسعر
        // يتحدد بعدين على نفس التسكينة، وحركة الإصبعية المربوطة بيها تتظبط معاها،
        // وإلا كان السعر هيتكتب في مكان والتكلفة تتقرأ من مكان تاني.
        if (array_key_exists('unit_price', $b)) {
            $perThousand = round((float)$b['unit_price'], 2);
            if ($perThousand < 0) ff_fail('السعر لازم يكون صفر أو أكبر');
            if ($perThousand > 10000) ff_fail('السعر مش منطقي: الخانة دي سعر الألف إصبعية، مش سعر السمكة.');
            $cost = $perThousand > 0 ? round(((int)$lot['fish_count'] / 1000) * $perThousand, 2) : 0.0;
            $pdo->prepare('UPDATE stocking_lots SET unit_price = ?, cost = ? WHERE id = ?')
                ->execute([$perThousand > 0 ? $perThousand : null, $cost, $id]);
            if (!empty($lot['entry_id'])) {
                $pdo->prepare('UPDATE entries SET amount = ? WHERE id = ?')->execute([$cost, (int)$lot['entry_id']]);
            }
            ff_cycle_stock_sync($pdo, (int)$lot['cycle_id']);
        }
        ff_json(['stockingLots' => ff_stocking_lots($pdo, $farmId)]);
    }
    if (!empty($lot['entry_id'])) $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([(int)$lot['entry_id']]);
    $pdo->prepare('DELETE FROM stocking_lots WHERE id = ?')->execute([$id]);
    ff_cycle_stock_sync($pdo, (int)$lot['cycle_id']);
    ff_json(['stockingLots' => ff_stocking_lots($pdo, $farmId)]);
}

// ---- المستخدمين: كل واحد بحسابه، وكل حركة بتتكتب باسم اللي سجلها -------------
if ($r === 'users' && !$id && $method === 'GET') {
    $me = ff_require_user();
    $out = [];
    foreach ($pdo->query('SELECT id, username, display_name, role, created_at FROM users ORDER BY id')->fetchAll(PDO::FETCH_ASSOC) as $u) {
        $out[] = ['id' => (int)$u['id'], 'username' => $u['username'], 'name' => $u['display_name'], 'role' => $u['role']];
    }
    ff_json(['users' => $out, 'me' => ['id' => (int)$me['id'], 'role' => $me['role']]]);
}

if ($r === 'users' && !$id && $method === 'POST') {
    $me = ff_require_user();
    if ($me['role'] !== 'owner') ff_fail('الحساب ده مش صاحب المزرعة', 403);
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    $username = trim((string)($b['username'] ?? ''));
    $password = (string)($b['password'] ?? '');
    if ($name === '') ff_fail('اكتب اسم صاحب الحساب');
    if (!preg_match('/^[a-zA-Z0-9._-]{3,32}$/', $username)) ff_fail('اسم المستخدم حروف إنجليزي وأرقام بس، 3 على الأقل');
    if (strlen($password) < 8) ff_fail('كلمة السر 8 حروف على الأقل');
    $st = $pdo->prepare('SELECT id FROM users WHERE username = ?');
    $st->execute([$username]);
    if ($st->fetchColumn()) ff_fail('اسم المستخدم محجوز', 409);
    $role = ($b['role'] ?? 'member') === 'owner' ? 'owner' : 'member';
    $pdo->prepare('INSERT INTO users (username, pass_hash, display_name, role, created_at) VALUES (?,?,?,?,?)')
        ->execute([$username, password_hash($password, PASSWORD_DEFAULT), $name, $role, ff_now()]);
    ff_json(['ok' => true, 'id' => (int)$pdo->lastInsertId()], 201);
}

if ($r === 'users' && $id && $method === 'DELETE') {
    $me = ff_require_user();
    if ($me['role'] !== 'owner') ff_fail('الحساب ده مش صاحب المزرعة', 403);
    if ((int)$me['id'] === (int)$id) ff_fail('مش هتقدر تمسح حسابك وانت داخل بيه', 400);
    $st = $pdo->prepare('SELECT role FROM users WHERE id = ?');
    $st->execute([$id]);
    $role = $st->fetchColumn();
    if ($role === false) ff_fail('الحساب مش موجود', 404);
    if ($role === 'owner') {
        $owners = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'owner'")->fetchColumn();
        if ($owners <= 1) ff_fail('لازم يفضل صاحب مزرعة واحد على الأقل', 400);
    }
    $pdo->prepare('DELETE FROM sessions WHERE user_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    ff_json(['ok' => true]);
}

// ---- فيه شريك ولا لأ: إعداد على المزرعة --------------------------------------
if ($r === 'partner-setting' && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $has = !empty($b['has_partner']) ? 1 : 0;
    $pdo->prepare('UPDATE farms SET has_partner = ? WHERE id = ?')->execute([$has, $farmId]);
    if ($has) {
        $share = max(0, min(100, (float)($b['share'] ?? 50)));
        $name = trim((string)($b['name'] ?? '')) ?: 'الشريك';
        $st = $pdo->prepare('SELECT id FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
        $st->execute([$farmId]);
        $pid = $st->fetchColumn();
        if ($pid) $pdo->prepare('UPDATE partners SET name = ?, share_pct = ? WHERE id = ?')->execute([$name, $share, $pid]);
        else $pdo->prepare('INSERT INTO partners (farm_id, name, share_pct, created_at) VALUES (?,?,?,?)')->execute([$farmId, $name, $share, ff_now()]);
    }
    ff_json(['partnerSetting' => ff_partner_setting($pdo, $farmId)]);
}

// ---- workers: a name, a monthly salary, and what he was paid -------------------
if ($r === 'workers' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST' && !$id) {
        $b = ff_body();
        $name = trim((string)($b['name'] ?? ''));
        if ($name === '') ff_fail('اسم العامل مطلوب');
        $role = in_array((string)($b['role'] ?? ''), ['عامل', 'غفير', 'فني'], true) ? (string)$b['role'] : 'عامل';
        $payKind = in_array((string)($b['pay_kind'] ?? ''), ['month', 'day', 'sale_pct'], true) ? (string)$b['pay_kind'] : 'month';
        $pdo->prepare('INSERT INTO workers (farm_id, name, salary, hired_on, active, role, phone, pay_kind, created_at) VALUES (?,?,?,?,1,?,?,?,?)')
            ->execute([$farmId, $name, round((float)($b['salary'] ?? 0), 2), (string)($b['hired_on'] ?? '') !== '' ? (string)$b['hired_on'] : ff_today(),
                $role, trim((string)($b['phone'] ?? '')), $payKind, ff_now()]);
        ff_json(['workers' => ff_workers($pdo, $farmId), 'id' => (int)$pdo->lastInsertId()], 201);
    }
    ff_json(['workers' => ff_workers($pdo, $farmId)]);
}

if ($r === 'workers' && $id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM workers WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $w = $st->fetch(PDO::FETCH_ASSOC);
    if (!$w) ff_fail('العامل مش موجود', 404);
    $sub = $parts[2] ?? '';
    if ($sub === 'pay' && $method === 'POST') {
        $b = ff_body();
        $amount = round((float)($b['amount'] ?? 0), 2);
        if ($amount <= 0) ff_fail('المبلغ لازم يكون أكبر من صفر');
        $cycleId = (int)($b['cycle_id'] ?? 0);
        if (!$cycleId) {
            $cs = $pdo->prepare("SELECT id FROM cycles WHERE farm_id = ? AND status = 'running' ORDER BY id DESC LIMIT 1");
            $cs->execute([$farmId]);
            $cycleId = (int)($cs->fetchColumn() ?: 0);
        }
        if (!$cycleId) ff_fail('مفيش دورة شغالة تتسجل عليها الدفعة');
        $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, worker_id, party, note, entry_date, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
            ->execute([
                $cycleId, 'expense', 'عمالة', 'مرتب ' . $w['name'], $amount, $id, $w['name'],
                $b['note'] ?? null, (string)($b['entry_date'] ?? ff_today()), ff_now(),
            ]);
        $entryId = (int)$pdo->lastInsertId();
        $st2 = $pdo->prepare('SELECT * FROM cycles WHERE id = ?');
        $st2->execute([$cycleId]);
        ff_json(['workers' => ff_workers($pdo, $farmId), 'entry_id' => $entryId, 'cycle' => ff_cycle_payload($st2->fetch(PDO::FETCH_ASSOC))], 201);
    }
    if ($method === 'DELETE') {
        // الحساب لازم يفضل مظبوط: عامل عليه دفعات بيتوقف مش بيتسحل
        $chk = $pdo->prepare('SELECT COUNT(*) FROM entries WHERE worker_id = ?');
        $chk->execute([$id]);
        if ((int)$chk->fetchColumn() > 0) ff_fail('العامل عليه دفعات مسجّلة. وقّفه بدل ما تمسحه', 409);
        $pdo->prepare('DELETE FROM workers WHERE id = ?')->execute([$id]);
        ff_json(['workers' => ff_workers($pdo, $farmId)]);
    }
    $b = ff_body();
    $role = array_key_exists('role', $b) && in_array((string)$b['role'], ['عامل', 'غفير', 'فني'], true) ? (string)$b['role'] : (string)($w['role'] ?? 'عامل');
    $payKind = array_key_exists('pay_kind', $b) && in_array((string)$b['pay_kind'], ['month', 'day', 'sale_pct'], true) ? (string)$b['pay_kind'] : (string)($w['pay_kind'] ?? 'month');
    $pdo->prepare('UPDATE workers SET name = ?, salary = ?, hired_on = ?, active = ?, role = ?, phone = ?, pay_kind = ? WHERE id = ?')
        ->execute([
            trim((string)($b['name'] ?? $w['name'])) ?: $w['name'],
            round((float)($b['salary'] ?? $w['salary']), 2),
            (string)($b['hired_on'] ?? $w['hired_on']),
            array_key_exists('active', $b) ? (!empty($b['active']) ? 1 : 0) : (int)$w['active'],
            $role,
            array_key_exists('phone', $b) ? trim((string)$b['phone']) : (string)($w['phone'] ?? ''),
            $payKind,
            $id,
        ]);
    ff_json(['workers' => ff_workers($pdo, $farmId)]);
}

// أنواع السمك بيكتبها هو، مش قايمة ثابتة
if ($r === 'fish-types' && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    if ($name === '') ff_fail('اسم النوع مطلوب');
    $chk = $pdo->prepare('SELECT COUNT(*) FROM fish_types WHERE farm_id = ? AND name = ?');
    $chk->execute([$farmId, $name]);
    if ((int)$chk->fetchColumn() === 0) {
        $pdo->prepare('INSERT INTO fish_types (farm_id, name, created_at) VALUES (?,?,?)')->execute([$farmId, $name, ff_now()]);
    }
    ff_json(['fishTypes' => ff_fish_types($pdo, $farmId)], 201);
}

// تعديل موتور: الاسم والحوض والحصان والملاحظة. السولار والصيانة ليهم سجلاتهم، مش بيتلمسوا.
if ($r === 'machines' && $id && $method === 'PUT') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM machines WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $m = $st->fetch(PDO::FETCH_ASSOC);
    if (!$m) ff_fail('الموتور مش موجود', 404);
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    if ($name === '') ff_fail('اسم الموتور مطلوب');
    $pdo->prepare('UPDATE machines SET name = ?, pond_id = ?, hp = ?, hours = ?, note = ? WHERE id = ? AND farm_id = ?')
        ->execute([$name, !empty($b['pond_id']) ? (int)$b['pond_id'] : null,
            isset($b['hp']) ? (float)$b['hp'] : (float)$m['hp'],
            isset($b['hours']) && $b['hours'] !== '' ? (float)$b['hours'] : (float)$m['hours'],
            array_key_exists('note', $b) ? ($b['note'] === '' ? null : $b['note']) : $m['note'],
            $id, $farmId]);
    ff_json(['machines' => ff_machines($pdo, $farmId)]);
}

// مسح موتور: بس الموتور اللي لسه عليه سولار أو صيانة متسجلين بيتقفل، مش بيتمسح —
// عشان ما نضيعش تكلفة اتسجلت ولا نكسر سجل الصيانة.
if ($r === 'machines' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id, name FROM machines WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetchColumn()) ff_fail('الموتور مش موجود', 404);
    $chk = $pdo->prepare('SELECT (SELECT COUNT(*) FROM fuel_logs WHERE machine_id = ?) + (SELECT COUNT(*) FROM services WHERE machine_id = ?)');
    $chk->execute([$id, $id]);
    if ((int)$chk->fetchColumn() > 0) ff_fail('الموتور عليه سولار أو صيانة متسجلين، مينفعش يتمسح', 409);
    $pdo->prepare('DELETE FROM machines WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['ok' => true]);
}

// ---- machines, diesel, service ------------------------------------------------
if ($r === 'machines') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        if (trim((string)($b['name'] ?? '')) === '') ff_fail('اسم الموتور مطلوب');
        $pdo->prepare('INSERT INTO machines (farm_id, name, pond_id, hp, kind, hours, note, created_at) VALUES (?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $b['name'], !empty($b['pond_id']) ? (int)$b['pond_id'] : null,
                (float)($b['hp'] ?? 0), (string)($b['kind'] ?? 'motor'), (float)($b['hours'] ?? 0), $b['note'] ?? null, ff_now()]);
    }
    ff_json(['machines' => ff_machines($pdo, $farmId)]);
}

if ($r === 'fuel' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $machineId = (int)($b['machine_id'] ?? 0);
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM machines WHERE id = ? AND farm_id = ?');
    $st->execute([$machineId, $farmId]);
    if (!$st->fetch()) ff_fail('الموتور مش موجود', 404);
    $liters = (float)($b['liters'] ?? 0);
    $price = (float)($b['price_per_liter'] ?? 0);
    $amount = isset($b['amount']) ? (float)$b['amount'] : round($liters * $price, 2);
    if ($liters <= 0) ff_fail('عدد اللترات لازم يكون أكبر من صفر');
    if ($price <= 0) ff_fail('سعر اللتر لازم يكون أكبر من صفر — من غيره التعبئة بتتحسب صفر ومش بتظهر في تكلفة الدورة.');
    if ($price > 50) ff_fail('السعر مش منطقي: ' . number_format($price) . ' جنيه للتر. الخانة دي سعر اللتر الواحد، مش إجمالي التعبئة.');
    $pdo->prepare('INSERT INTO fuel_logs (machine_id, liters, price_per_liter, amount, hours, entry_date, note, created_at) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$machineId, $liters, $price, $amount, (float)($b['hours'] ?? 0), (string)($b['entry_date'] ?? ff_today()), $b['note'] ?? null, ff_now()]);
    ff_json(['machines' => ff_machines($pdo, ff_farm_id($pdo)), 'fuel_id' => (int)$pdo->lastInsertId()], 201);
}

// تعبئة اتسجلت غلط: القيد السريع بيسجّل السطر على طول، فلازم يكون فيه طريق يترجع منه
if ($r === 'fuel' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT f.id FROM fuel_logs f JOIN machines m ON m.id = f.machine_id WHERE f.id = ? AND m.farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetchColumn()) ff_fail('التعبئة مش موجودة', 404);
    $pdo->prepare('DELETE FROM fuel_logs WHERE id = ?')->execute([$id]);
    ff_json(['machines' => ff_machines($pdo, ff_farm_id($pdo))]);
}

if ($r === 'services' && $method === 'POST') {
    ff_require_user();
    $b = ff_body();
    $machineId = (int)($b['machine_id'] ?? 0);
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM machines WHERE id = ? AND farm_id = ?');
    $st->execute([$machineId, $farmId]);
    if (!$st->fetch()) ff_fail('الموتور مش موجود', 404);
    $pdo->prepare('INSERT INTO services (machine_id, kind, amount, entry_date, next_due, note, created_at) VALUES (?,?,?,?,?,?,?)')
        ->execute([$machineId, (string)($b['kind'] ?? 'service'), (float)($b['amount'] ?? 0),
            (string)($b['entry_date'] ?? ff_today()), $b['next_due'] ?? null, $b['note'] ?? null, ff_now()]);
    ff_json(['machines' => ff_machines($pdo, ff_farm_id($pdo))], 201);
}

// ---- incidents ----------------------------------------------------------------
// !$id مهم: مسار التعيين تحت، ولو الشرط ده خد الـ id الأول بيبلع POST /api/incidents/{id}
if ($r === 'incidents' && !$id) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    if ($method === 'POST') {
        $b = ff_body();
        if (trim((string)($b['title'] ?? '')) === '') ff_fail('اكتب نوع الحادثة');
        // الحادثة لازم تكون على اسم عامل: حادثة من غير صاحب مش بتتحاسب ومش بتتفتكر
        $workerId = (int)($b['worker_id'] ?? 0);
        if (!$workerId) ff_fail('اختار العامل اللي الحادثة على اسمه');
        $ws = $pdo->prepare('SELECT id, name FROM workers WHERE id = ? AND farm_id = ?');
        $ws->execute([$workerId, $farmId]);
        $wk = $ws->fetch(PDO::FETCH_ASSOC);
        if (!$wk) ff_fail('العامل مش موجود', 404);
        $value = (float)($b['value'] ?? 0);
        $cycleId = !empty($b['cycle_id']) ? (int)$b['cycle_id'] : null;
        $pdo->prepare('INSERT INTO incidents (farm_id, cycle_id, kind, title, value, detail, entry_date, created_at, worker_id) VALUES (?,?,?,?,?,?,?,?,?)')
            ->execute([$farmId, $cycleId, (string)($b['kind'] ?? ''), $b['title'], $value, $b['detail'] ?? null,
                (string)($b['entry_date'] ?? ff_today()), ff_now(), $workerId]);
        $incId = (int)$pdo->lastInsertId();
        if ($cycleId && $value > 0) {
            $pdo->prepare('INSERT INTO entries (cycle_id, kind, category, title, amount, note, entry_date, created_at, worker_id, party) VALUES (?,?,?,?,?,?,?,?,?,?)')
                ->execute([$cycleId, 'loss', 'كارثة', $b['title'], $value, $b['detail'] ?? null,
                    (string)($b['entry_date'] ?? ff_today()), ff_now(), $workerId, (string)$wk['name']]);
            $pdo->prepare('UPDATE incidents SET entry_id = ? WHERE id = ?')->execute([(int)$pdo->lastInsertId(), $incId]);
        }
    }
    ff_json(['incidents' => ff_incidents($pdo, $farmId)]);
}

// حادثة قديمة من غير عامل: بتتعيّن على اسم واحد من العمال، مش بتخترع عامل جديد
if ($r === 'incidents' && $id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $workerId = (int)($b['worker_id'] ?? 0);
    // صفر معناها شيل الاسم (غلط في التعيين مثلاً)، مش اختار عامل
    if ($workerId === 0 && array_key_exists('worker_id', $b)) {
        $st0 = $pdo->prepare('SELECT id, entry_id FROM incidents WHERE id = ? AND farm_id = ?');
        $st0->execute([$id, $farmId]);
        $inc0 = $st0->fetch(PDO::FETCH_ASSOC);
        if (!$inc0) ff_fail('الحادثة مش موجودة', 404);
        $pdo->prepare('UPDATE incidents SET worker_id = NULL WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
        if (!empty($inc0['entry_id'])) {
            $pdo->prepare('UPDATE entries SET worker_id = NULL WHERE id = ?')->execute([(int)$inc0['entry_id']]);
        }
        ff_json(['incidents' => ff_incidents($pdo, $farmId), 'workers' => ff_workers($pdo, $farmId)]);
    }
    if (!$workerId) ff_fail('اختار العامل');
    $ws = $pdo->prepare('SELECT id, name FROM workers WHERE id = ? AND farm_id = ?');
    $ws->execute([$workerId, $farmId]);
    $wk = $ws->fetch(PDO::FETCH_ASSOC);
    if (!$wk) ff_fail('العامل مش موجود', 404);
    $st = $pdo->prepare('SELECT id, entry_id FROM incidents WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $inc = $st->fetch(PDO::FETCH_ASSOC);
    if (!$inc) ff_fail('الحادثة مش موجودة', 404);
    $pdo->prepare('UPDATE incidents SET worker_id = ? WHERE id = ? AND farm_id = ?')->execute([$workerId, $id, $farmId]);
    // الحركة اللي في السجل بتتعلّم على نفس العامل، عشان الاسم يبان في الاتنين
    if (!empty($inc['entry_id'])) {
        $pdo->prepare('UPDATE entries SET worker_id = ?, party = ? WHERE id = ?')->execute([$workerId, (string)$wk['name'], (int)$inc['entry_id']]);
    }
    ff_json(['incidents' => ff_incidents($pdo, $farmId), 'workers' => ff_workers($pdo, $farmId)]);
}

// ---- الفلوس: دفعة بمستلم، وتسليم بين الأشخاص، واللي في إيد كل واحد ------------
// المستلم مطلوب: دفعة من غير مستلم هي فلوس ضايعة في التطبيق، ومش ممكن نحسب مين شايلها.
if ($r === 'payments' && !$id && $method === 'GET') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    ff_json(['payments' => ff_payments($pdo, $farmId), 'cashHands' => ff_cash_hands($pdo, $farmId)]);
}

if ($r === 'payments' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $payer = trim((string)($b['payer'] ?? ''));
    if ($payer === '') ff_fail('مين اللي دفع؟');
    $amount = round((float)($b['amount'] ?? 0), 2);
    if ($amount <= 0) ff_fail('المبلغ لازم يكون أكبر من صفر');
    $receivedBy = trim((string)($b['received_by'] ?? ''));
    if ($receivedBy === '') ff_fail('مين اللي استلم الفلوس؟ الحقل ده مطلوب');
    $date = trim((string)($b['paid_on'] ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $date = substr(ff_now(), 0, 10);
    $method = (string)($b['method'] ?? 'cash');
    if (!in_array($method, ['cash', 'wallet', 'bank', 'other'], true)) $method = 'cash';
    $rid = !empty($b['receivable_id']) ? (int)$b['receivable_id'] : null;
    $pid2 = !empty($b['payable_id']) ? (int)$b['payable_id'] : null;
    $oid = !empty($b['obligation_id']) ? (int)$b['obligation_id'] : null;
    $obg = null;
    $paidOnObl = 0.0;
    if ($oid !== null) {
        $chk3 = $pdo->prepare('SELECT * FROM obligations WHERE id = ? AND farm_id = ?');
        $chk3->execute([$oid, $farmId]);
        $obg = $chk3->fetch(PDO::FETCH_ASSOC);
        if (!$obg) ff_fail('المستحق مش موجود', 404);
        if ((int)$obg['paid'] === 1) ff_fail('المستحق ده متسجل مدفوع خلاص', 409);
        // الباقي على المستحق = المبلغ ناقص اللي اتدفع منه قبل كده.
        // التحقق قبل الإدخال، وإلا الدفعة المرفوضة بتفضل صف يتيم في السجل.
        $ps = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) FROM payments WHERE obligation_id = ?');
        $ps->execute([$oid]);
        $paidOnObl = (float)$ps->fetchColumn();
        $leftOnObl = (float)$obg['amount'] - $paidOnObl;
        if ($amount > $leftOnObl + 0.009) {
            ff_fail('المبلغ أكبر من الباقي على المستحق (' . number_format($leftOnObl, 0) . ' جنيه)', 422);
        }
    }
    $direction = ($pid2 !== null || $oid !== null) ? 'out' : 'in';
    $pav = null;
    if ($pid2 !== null) {
        $chk2 = $pdo->prepare('SELECT * FROM payables WHERE id = ? AND farm_id = ?');
        $chk2->execute([$pid2, $farmId]);
        $pav = $chk2->fetch(PDO::FETCH_ASSOC);
        if (!$pav) ff_fail('الدين مش موجود', 404);
        $leftOnPay = (float)$pav['amount'] - (float)$pav['paid_amount'];
        if ($amount > $leftOnPay + 0.009) {
            ff_fail('المبلغ أكبر من الباقي على المورد (' . number_format($leftOnPay, 0) . ' جنيه)', 422);
        }
    }
    if ($rid !== null) {
        $chk = $pdo->prepare('SELECT * FROM receivables WHERE id = ? AND farm_id = ?');
        $chk->execute([$rid, $farmId]);
        $rec = $chk->fetch(PDO::FETCH_ASSOC);
        if (!$rec) ff_fail('الحساب مش موجود', 404);
        // التحقق قبل ما الدفعة تتسجل: لو رفضنا بعد الإدخال بتفضل دفعة يتيمة في السجل
        $leftOnRec = (float)$rec['amount'] - (float)$rec['paid_amount'];
        if ($amount > $leftOnRec + 0.009) {
            ff_fail('المبلغ أكبر من الباقي على الحساب (' . number_format($leftOnRec, 0) . ' جنيه)', 422);
        }
    }
    $note = isset($b['note']) && trim((string)$b['note']) !== '' ? trim((string)$b['note']) : null;
    $pdo->prepare('INSERT INTO payments (farm_id, payer, amount, paid_on, method, received_by, receivable_id, payable_id, obligation_id, direction, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$farmId, $payer, $amount, $date, $method, $receivedBy, $rid, $pid2, $oid, $direction, $note, ff_uid(), ff_now()]);
    // المستحق بيتعلّم مدفوع لما الدفعات تغطيه كله، وإلا بيفضل فاضل منه
    if ($oid !== null && $obg) {
        if ($paidOnObl + $amount >= (float)$obg['amount'] - 0.009) {
            $pdo->prepare('UPDATE obligations SET paid = 1 WHERE id = ?')->execute([$oid]);
        }
        // لو القرار إن المستحق بند تكلفة: الحركة بتتسجل من هنا، من مكان واحد
        ff_obligation_cost_apply($pdo, $farmId, $obg, $amount, $date, $payer);
    }
    // دفعة لمورد: نفس القاعدة — مبلغ أكبر من الباقي بيترفض بدل ما يتسقّف في صمت
    if ($pid2 !== null && $pav) {
        $newPaid2 = (float)$pav['paid_amount'] + $amount;
        $pdo->prepare('UPDATE payables SET paid_amount = ? WHERE id = ?')->execute([$newPaid2, $pid2]);
    }
    // دفعة على حساب مفتوح بتقلل اللي عليه. السقف هو إجمالي الحساب مش الباقي منه،
    // وإلا الدفعة الكبيرة بتمسح اللي اتقبض قبلها بدل ما تتضاف عليه.
    if ($rid !== null) {
        // في الداتا: amount هو إجمالي الحساب، والباقي = الإجمالي ناقص المقبوض
        $newPaid = (float)$rec['paid_amount'] + $amount;
        $pdo->prepare('UPDATE receivables SET paid_amount = ? WHERE id = ?')->execute([$newPaid, $rid]);
    }
    ff_json(['payments' => ff_payments($pdo, $farmId), 'cashHands' => ff_cash_hands($pdo, $farmId), 'receivables' => ff_dues($pdo, $farmId, 'receivables'), 'payables' => ff_dues($pdo, $farmId, 'payables')], 201);
}

if ($r === 'payments' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM payments WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $pay = $st->fetch(PDO::FETCH_ASSOC);
    if (!$pay) ff_fail('الدفعة مش موجودة', 404);
    // مسح الدفعة بيرجّع الحساب اللي كانت عليه زي ما كان
    if (!empty($pay['receivable_id'])) {
        $rec = $pdo->prepare('SELECT * FROM receivables WHERE id = ?');
        $rec->execute([(int)$pay['receivable_id']]);
        $r = $rec->fetch(PDO::FETCH_ASSOC);
        if ($r) {
            $newPaid = max(0, (float)$r['paid_amount'] - (float)$pay['amount']);
            $pdo->prepare('UPDATE receivables SET paid_amount = ? WHERE id = ?')->execute([$newPaid, (int)$r['id']]);
        }
    }
    // مسح دفعة مورد بيرجّع اللي عليه زي ما كان
    if (!empty($pay['payable_id'])) {
        $pv = $pdo->prepare('SELECT * FROM payables WHERE id = ?');
        $pv->execute([(int)$pay['payable_id']]);
        $p = $pv->fetch(PDO::FETCH_ASSOC);
        if ($p) {
            $newPaid = max(0, (float)$p['paid_amount'] - (float)$pay['amount']);
            $pdo->prepare('UPDATE payables SET paid_amount = ? WHERE id = ?')->execute([$newPaid, (int)$p['id']]);
        }
    }
    // مسح دفعة على مستحق بيرجّع حالته: مدفوع لو الدفعات الباقية لسه بتغطيه
    if (!empty($pay['obligation_id'])) {
        $ob2 = $pdo->prepare('SELECT * FROM obligations WHERE id = ?');
        $ob2->execute([(int)$pay['obligation_id']]);
        $o2 = $ob2->fetch(PDO::FETCH_ASSOC);
        if ($o2) {
            $rest = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) FROM payments WHERE obligation_id = ? AND id <> ?');
            $rest->execute([(int)$o2['id'], (int)$pay['id']]);
            $left2 = (float)$rest->fetchColumn();
            $pdo->prepare('UPDATE obligations SET paid = ? WHERE id = ?')
                ->execute([$left2 >= (float)$o2['amount'] - 0.009 ? 1 : 0, (int)$o2['id']]);
            ff_obligation_cost_remove($pdo, $farmId, (int)$o2['id']);
        }
    }
    $pdo->prepare('DELETE FROM payments WHERE id = ?')->execute([$id]);
    ff_json(['payments' => ff_payments($pdo, $farmId), 'cashHands' => ff_cash_hands($pdo, $farmId), 'receivables' => ff_dues($pdo, $farmId, 'receivables'), 'payables' => ff_dues($pdo, $farmId, 'payables')]);
}

// تصحيح اسم خزنة: الخزنة مش صف في الداتا، هي اسم مكتوب على الدفعات والتحويلات.
// فتصحيح الاسم الغلط معناه تنقل كل حركاته للاسم الصح — مفيش مسح، ومفيش حركة بتضيع.
// بنداء preview بيرجّع كام حركة وكام جنيه قبل ما يتنفذ.
if ($r === 'cash-hands' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $from = trim((string)($b['from'] ?? ''));
    $to = trim((string)($b['to'] ?? ''));
    if ($from === '') ff_fail('اختار الخزنة اللي عايز تغيّر اسمها');
    if ($to === '') ff_fail('اكتب الاسم الصح');
    if ($from === $to) ff_fail('الاسمين زي بعض، مفيش حاجة تتغير');
    $payQ = $pdo->prepare('SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total FROM payments WHERE farm_id = ? AND (received_by = ? OR payer = ?)');
    $payQ->execute([$farmId, $from, $from]);
    $payRow = $payQ->fetch(PDO::FETCH_ASSOC) ?: ['n' => 0, 'total' => 0];
    $hovQ = $pdo->prepare('SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total FROM handovers WHERE farm_id = ? AND (from_person = ? OR to_person = ?)');
    $hovQ->execute([$farmId, $from, $from]);
    $hovRow = $hovQ->fetch(PDO::FETCH_ASSOC) ?: ['n' => 0, 'total' => 0];
    $moves = (int)$payRow['n'] + (int)$hovRow['n'];
    if ($moves === 0) ff_fail('مفيش أي حركة بالاسم ده', 404);
    if (!empty($b['preview'])) {
        ff_json(['preview' => [
            'moves' => $moves,
            'payments' => (int)$payRow['n'],
            'handovers' => (int)$hovRow['n'],
            'amount' => round((float)$payRow['total'] + (float)$hovRow['total'], 2),
        ]]);
    }
    $pdo->prepare('UPDATE payments SET received_by = ? WHERE farm_id = ? AND received_by = ?')->execute([$to, $farmId, $from]);
    $pdo->prepare('UPDATE payments SET payer = ? WHERE farm_id = ? AND payer = ?')->execute([$to, $farmId, $from]);
    $pdo->prepare('UPDATE handovers SET from_person = ? WHERE farm_id = ? AND from_person = ?')->execute([$to, $farmId, $from]);
    $pdo->prepare('UPDATE handovers SET to_person = ? WHERE farm_id = ? AND to_person = ?')->execute([$to, $farmId, $from]);
    ff_json([
        'cashHands' => ff_cash_hands($pdo, $farmId),
        'payments' => ff_payments($pdo, $farmId),
        'handovers' => ff_handovers($pdo, $farmId),
    ]);
}

if ($r === 'handovers' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $from = trim((string)($b['from_person'] ?? ''));
    $to = trim((string)($b['to_person'] ?? ''));
    if ($from === '' || $to === '') ff_fail('مين سلّم ومين استلم؟');
    if ($from === $to) ff_fail('مينفعش سلّم لنفسه');
    $amount = round((float)($b['amount'] ?? 0), 2);
    if ($amount <= 0) ff_fail('المبلغ لازم يكون أكبر من صفر');
    $date = trim((string)($b['on_date'] ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $date = substr(ff_now(), 0, 10);
    $note = isset($b['note']) && trim((string)$b['note']) !== '' ? trim((string)$b['note']) : null;
    $pdo->prepare('INSERT INTO handovers (farm_id, from_person, to_person, amount, on_date, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$farmId, $from, $to, $amount, $date, $note, ff_uid(), ff_now()]);
    ff_json(['handovers' => ff_handovers($pdo, $farmId), 'cashHands' => ff_cash_hands($pdo, $farmId)], 201);
}

if ($r === 'handovers' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id FROM handovers WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetch(PDO::FETCH_ASSOC)) ff_fail('التسليم مش موجود', 404);
    $pdo->prepare('DELETE FROM handovers WHERE id = ?')->execute([$id]);
    ff_json(['handovers' => ff_handovers($pdo, $farmId), 'cashHands' => ff_cash_hands($pdo, $farmId)]);
}

// ---- receivables and payables -------------------------------------------------
if ($r === 'receivables' || $r === 'payables') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $table = $r;
    if ($method === 'POST' && $id === null) {
        $b = ff_body();
        if (trim((string)($b['who'] ?? '')) === '') ff_fail('اكتب اسم الطرف');
        $amount = (float)($b['amount'] ?? 0);
        if ($amount <= 0) ff_fail('المبلغ لازم يكون أكبر من صفر');
        $pdo->prepare("INSERT INTO $table (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)")
            ->execute([$farmId, $b['who'], $amount, 0, $b['due_date'] ?? null,
                !empty($b['cycle_id']) ? (int)$b['cycle_id'] : null, $b['note'] ?? null, ff_now()]);
        $newDueId = (int)$pdo->lastInsertId();
    } elseif ($method === 'DELETE' && $id !== null) {
        // حساب اتسجل بالغلط لازم يتشال، وإلا بيفضل في قايمة الفلوس بصفّر ويكدب على اللي بيقراها
        $st = $pdo->prepare("SELECT id FROM $table WHERE id = ? AND farm_id = ?");
        $st->execute([$id, $farmId]);
        if (!$st->fetch(PDO::FETCH_ASSOC)) ff_fail('الحساب مش موجود', 404);
        $pdo->prepare("DELETE FROM $table WHERE id = ?")->execute([$id]);
    } elseif ($method === 'POST' && $id !== null) {
        $b = ff_body();
        $st = $pdo->prepare("SELECT * FROM $table WHERE id = ?");
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) ff_fail('الحساب مش موجود', 404);
        $pay = isset($b['paid_amount']) ? (float)$b['paid_amount'] : (float)$row['amount'] - (float)$row['paid_amount'];
        $newPaid = min((float)$row['amount'], (float)$row['paid_amount'] + max(0, $pay));
        $pdo->prepare("UPDATE $table SET paid_amount = ? WHERE id = ?")->execute([$newPaid, $id]);
    }
    ff_json(array_merge([$table => ff_dues($pdo, $farmId, $table)], isset($newDueId) ? ['id' => $newDueId] : []));
}

// ---- partner ------------------------------------------------------------------
if ($r === 'partner') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? AND status = ? ORDER BY end_date DESC, id DESC LIMIT 1');
    $st->execute([$farmId, 'closed']);
    $cy = $st->fetch(PDO::FETCH_ASSOC);
    $closed = $cy ? ff_cycle_payload($cy) : null;
    if ($method === 'POST') {
        $b = ff_body();
        $st = $pdo->prepare('SELECT * FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
        $st->execute([$farmId]);
        $p = $st->fetch(PDO::FETCH_ASSOC);
        if (!$p) ff_fail('مفيش شريك مسجّل', 404);
        if (!$closed) ff_fail('مفيش دورة مقفولة', 400);
        $pdo->prepare('INSERT INTO settlements (cycle_id, partner_id, advances, note, created_at) VALUES (?,?,?,?,?)')
            ->execute([$closed['cycle']['id'], $p['id'], (float)($b['advances'] ?? 0), $b['note'] ?? null, ff_now()]);
    }
    ff_json(['partner' => ff_partner($pdo, $farmId, $closed)]);
}

// ---- دفتر الشريك: فلوس حطّها، بضاعة عينية، ومسحوبات، وإقفال فترة بتوقيع ------
if ($r === 'partner-ledger' && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $st = $pdo->prepare('SELECT * FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
    $st->execute([$farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC);
    if (!$p) ff_fail('مفيش شريك مسجّل', 404);
    $kind = (string)($b['kind'] ?? '');
    if (!in_array($kind, ['cash', 'inkind', 'withdraw'], true)) ff_fail('نوع الحركة غلط');
    $amount = round((float)($b['amount'] ?? 0), 2);
    if ($amount <= 0) ff_fail('المبلغ لازم يكون أكبر من صفر');
    $item = trim((string)($b['item'] ?? ''));
    if ($kind === 'inkind' && $item === '') ff_fail('اكتب الشريك حطّ إيه');
    $date = (string)($b['entry_date'] ?? ff_today());
    $pdo->prepare('INSERT INTO partner_ledger (farm_id, partner_id, cycle_id, kind, amount, item, entry_date, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        ->execute([$farmId, (int)$p['id'], !empty($b['cycle_id']) ? (int)$b['cycle_id'] : null, $kind, $amount, $item !== '' ? $item : null, $date, $b['note'] ?? null, ff_uid(), ff_now()]);
    ff_json(['ok' => true, 'id' => (int)$pdo->lastInsertId()], 201);
}

if ($r === 'partner-ledger' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM partner_ledger WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) ff_fail('الحركة مش موجودة', 404);
    // حركة جوّه فترة موقّعة: تتعدّل بعد ما الفترة تترجع، مش تتمسح من تحت التوقيع
    if ($row['period_id'] !== null) {
        $ps = $pdo->prepare('SELECT reversed_at FROM partner_periods WHERE id = ?');
        $ps->execute([(int)$row['period_id']]);
        $rev = $ps->fetchColumn();
        if ($rev === false || $rev === null || $rev === '') ff_fail('الحركة دي جوّه فترة موقّعة. ارجع الفترة الأول', 409);
    }
    $pdo->prepare('DELETE FROM partner_ledger WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['ok' => true]);
}

// رجوع عن فترة موقّعة: الفترة تفضل في التاريخ، بتتعلّم مرجّعة بسبب ومين وامتى،
// والحركات اللي جوّاها تبقى مفتوحة تاني عشان تتصحح وتتقفل من جديد
if ($r === 'partner-periods' && $id && ($parts[2] ?? '') === 'reverse' && $method === 'POST') {
    $me = ff_require_user();
    if (($me['role'] ?? '') !== 'owner') ff_fail('الحساب ده مش صاحب المزرعة', 403);
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $reason = trim((string)($b['reason'] ?? ''));
    if ($reason === '') ff_fail('اكتب سبب الرجوع');
    $st = $pdo->prepare('SELECT * FROM partner_periods WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $period = $st->fetch(PDO::FETCH_ASSOC);
    if (!$period) ff_fail('الفترة مش موجودة', 404);
    if (!empty($period['reversed_at'])) ff_fail('الفترة دي مرجّعة خلاص', 409);
    $pdo->prepare('UPDATE partner_periods SET reversed_at = ?, reversed_by = ?, reverse_reason = ? WHERE id = ?')
        ->execute([ff_now(), (int)$me['id'], $reason, $id]);
    $pdo->prepare('UPDATE partner_ledger SET period_id = NULL WHERE period_id = ? AND farm_id = ?')->execute([$id, $farmId]);
    ff_json(['ok' => true, 'id' => $id, 'reason' => $reason]);
}

// إقفال فترة: بياخد أرقام الحركات اللي جوّاها ونصيبه من الدورات اللي قفلت فيها،
// ويحفظهم بتوقيع. الحركات بتتعلّم بالفترة عشان تبان مقفولة.
if ($r === 'partner-periods' && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $st = $pdo->prepare('SELECT * FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
    $st->execute([$farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC);
    if (!$p) ff_fail('مفيش شريك مسجّل', 404);
    $from = (string)($b['from'] ?? '');
    $to = (string)($b['to'] ?? '');
    if ($from === '' || $to === '') ff_fail('حدّد الفترة');
    if ($from > $to) ff_fail('بداية الفترة بعد نهايتها');
    $signedBy = trim((string)($b['signed_by'] ?? ''));
    if ($signedBy === '') ff_fail('اكتب اسم اللي وقّع');
    $sum = $pdo->prepare('SELECT kind, COALESCE(SUM(amount),0) AS s FROM partner_ledger WHERE farm_id = ? AND entry_date >= ? AND entry_date <= ? GROUP BY kind');
    $sum->execute([$farmId, $from, $to]);
    $cash = 0.0; $inkind = 0.0; $withdraw = 0.0;
    foreach ($sum->fetchAll(PDO::FETCH_ASSOC) as $row) {
        if ($row['kind'] === 'cash') $cash = (float)$row['s'];
        elseif ($row['kind'] === 'inkind') $inkind = (float)$row['s'];
        elseif ($row['kind'] === 'withdraw') $withdraw = (float)$row['s'];
    }
    $share = 0.0;
    $setting = ff_partner_setting($pdo, $farmId);
    $cs = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? AND status = ? AND end_date >= ? AND end_date <= ?');
    $cs->execute([$farmId, 'closed', $from, $to]);
    foreach ($cs->fetchAll(PDO::FETCH_ASSOC) as $cc) {
        $pct = $cc['partner_pct'] !== null ? (float)$cc['partner_pct'] : (float)$setting['share'];
        if ($pct <= 0) continue;
        $cp = ff_cycle_payload($cc);
        $share += (float)$cp['totals']['profit'] * $pct / 100;
    }
    $balance = round($share + $cash + $inkind - $withdraw, 2);
    $pdo->prepare('INSERT INTO partner_periods (farm_id, partner_id, from_date, to_date, cash, inkind, withdraw, share, balance, note, signed_by, signed_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$farmId, (int)$p['id'], $from, $to, $cash, $inkind, $withdraw, $share, $balance, $b['note'] ?? null, $signedBy, ff_now(), ff_now()]);
    $periodId = (int)$pdo->lastInsertId();
    $pdo->prepare('UPDATE partner_ledger SET period_id = ? WHERE farm_id = ? AND entry_date >= ? AND entry_date <= ? AND period_id IS NULL')
        ->execute([$periodId, $farmId, $from, $to]);
    ff_json(['ok' => true, 'id' => $periodId, 'balance' => $balance], 201);
}

// ---- reports: نفس الأرقام بتطلع PDF من المتصفح أو CSV لـExcel ----------------
// مصروفات المزرعة: كل فلوس خرجت على المزرعة في مكان واحد، مفصولة عن حساب الدورة.
// المستحقات المدفوعة (إيجار، رخصة، تأمين، أقساط…) + دفعات الموردين + مصروفات الدورات،
// عشان مفيش مبلغ يخرج من التطبيق من غير أثر.
if ($r === 'farm-expenses' && !$id && $method === 'GET') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $kindLabel = ['land' => 'إيجار أرض', 'license' => 'رخصة', 'insurance' => 'تأمين', 'loan' => 'قسط', 'fry' => 'زريعة', 'machine' => 'موتور', 'other' => 'حاجة تانية'];

    // 1) المستحقات اللي اتدفعت فعلًا (كل دفعة صف)
    $op = $pdo->prepare('SELECT p.id, p.amount, p.paid_on, p.payer, p.note, o.title, o.kind FROM payments p JOIN obligations o ON o.id = p.obligation_id WHERE p.farm_id = ? ORDER BY p.paid_on DESC, p.id DESC');
    $op->execute([$farmId]);
    $paid = [];
    $byKind = [];
    $byYear = [];
    foreach ($op->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $k = (string)($row['kind'] ?: 'other');
        $y = substr((string)$row['paid_on'], 0, 4);
        $paid[] = [
            'id' => (int)$row['id'], 'date' => $row['paid_on'], 'amount' => round((float)$row['amount'], 2),
            'who' => (string)$row['payer'], 'title' => (string)$row['title'], 'kind' => $k,
            'kindLabel' => $kindLabel[$k] ?? 'حاجة تانية', 'note' => $row['note'], 'year' => $y,
        ];
        $byKind[$k] = ($byKind[$k] ?? 0) + (float)$row['amount'];
        $byYear[$y] = ($byYear[$y] ?? 0) + (float)$row['amount'];
    }

    // 2) كل الفلوس اللي خرجت: مستحقات + موردين + مصروفات مسجلة على الدورات
    $out = [];
    foreach ($paid as $row) {
        $out[] = ['date' => $row['date'], 'amount' => $row['amount'], 'who' => $row['who'], 'what' => $row['title'],
            'source' => 'obligation', 'sourceLabel' => 'مستحق', 'kind' => $row['kind'], 'kindLabel' => $row['kindLabel']];
    }
    $pp = $pdo->prepare("SELECT p.amount, p.paid_on, p.payer, v.who FROM payments p JOIN payables v ON v.id = p.payable_id WHERE p.farm_id = ? ORDER BY p.paid_on DESC, p.id DESC");
    $pp->execute([$farmId]);
    foreach ($pp->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $out[] = ['date' => $row['paid_on'], 'amount' => round((float)$row['amount'], 2), 'who' => (string)$row['payer'],
            'what' => (string)$row['who'], 'source' => 'supplier', 'sourceLabel' => 'مورد', 'kind' => 'supplier', 'kindLabel' => 'مورد'];
    }
    $ex = $pdo->prepare("SELECT e.amount, e.entry_date, e.category, e.title, e.party, e.note FROM entries e JOIN cycles c ON c.id = e.cycle_id WHERE c.farm_id = ? AND e.kind = 'expense' ORDER BY e.entry_date DESC, e.id DESC");
    $ex->execute([$farmId]);
    foreach ($ex->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $what = trim((string)$row['title']) !== '' ? (string)$row['title'] : (string)$row['category'];
        $out[] = ['date' => $row['entry_date'], 'amount' => round((float)$row['amount'], 2), 'who' => (string)($row['party'] ?? ''),
            'what' => $what, 'source' => 'cycle', 'sourceLabel' => 'مصروف دورة', 'kind' => (string)$row['category'], 'kindLabel' => (string)$row['category']];
    }
    usort($out, function ($a, $b) { return strcmp((string)$b['date'], (string)$a['date']); });

    $bySource = [];
    foreach ($out as $row) {
        $bySource[$row['source']] = ($bySource[$row['source']] ?? 0) + (float)$row['amount'];
    }

    // مستحقات متعلّمة مدفوع من غير أي دفعة مسجلة (زي الرخصة والقرض القديمين).
    // بتتعرض بعلامة واضحة عشان مفيش فلوس مدفوعة تختفي، وما بتتحسبش في الإجماليات كأنها دفعة.
    $lg = $pdo->prepare('SELECT o.id, o.title, o.kind, o.amount, o.due_date, o.note FROM obligations o WHERE o.farm_id = ? AND o.paid = 1 AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.obligation_id = o.id) ORDER BY o.due_date DESC');
    $lg->execute([$farmId]);
    $legacy = [];
    $legacyTotal = 0.0;
    foreach ($lg->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $k = (string)($row['kind'] ?: 'other');
        $legacy[] = [
            'id' => (int)$row['id'], 'title' => (string)$row['title'], 'kind' => $k,
            'kindLabel' => $kindLabel[$k] ?? 'حاجة تانية', 'amount' => round((float)$row['amount'], 2),
            'date' => $row['due_date'], 'note' => $row['note'],
        ];
        $legacyTotal += (float)$row['amount'];
    }

    ff_json([
        'obligationsPaid' => $paid,
        'legacyPaid' => $legacy,
        'outflows' => $out,
        'totals' => [
            'obligationsPaid' => round(array_sum(array_map(function ($r) { return $r['amount']; }, $paid)), 2),
            'obligationsPaidCount' => count($paid),
            'byKind' => array_map(function ($k, $v) use ($kindLabel) { return ['kind' => $k, 'kindLabel' => $kindLabel[$k] ?? 'حاجة تانية', 'amount' => round($v, 2)]; }, array_keys($byKind), array_values($byKind)),
            'byYear' => array_map(function ($y, $v) { return ['year' => $y, 'amount' => round($v, 2)]; }, array_keys($byYear), array_values($byYear)),
            'outflows' => round(array_sum(array_map(function ($r) { return $r['amount']; }, $out)), 2),
            'bySource' => $bySource,
            'legacyPaidTotal' => round($legacyTotal, 2),
            'legacyPaidCount' => count($legacy),
        ],
    ]);
}

if ($r === 'reports') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $key = $parts[1] ?? '';
    $format = $_GET['format'] ?? 'csv';
    $cycleId = (int)($_GET['cycle_id'] ?? 0);

    // نسخة كاملة من كل بيانات المزرعة في ملف واحد: لو الاستضافة وقعت يبقى عنده كل حاجة
    if ($key === 'backup') {
        $out = [
            'app' => 'Aquapilot',
            'farm_id' => $farmId,
            'exported_at' => date('c'),
            'note' => 'نسخة كاملة من بيانات المزرعة، الأرقام زي ما هي في قاعدة البيانات.',
        ];
        $st = $pdo->prepare('SELECT * FROM farms WHERE id = ?');
        $st->execute([$farmId]);
        $out['farm'] = $st->fetch(PDO::FETCH_ASSOC) ?: null;

        // الجداول اللي مش مربوطة بالمزرعة على طول، بنوصلها من اللي فوقها
        $extra = [
            'entries' => 'cycle_id IN (SELECT id FROM cycles WHERE farm_id = ?)',
            'samples' => 'cycle_id IN (SELECT id FROM cycles WHERE farm_id = ?)',
            'settlements' => 'cycle_id IN (SELECT id FROM cycles WHERE farm_id = ?)',
            'entry_photos' => 'entry_id IN (SELECT id FROM entries WHERE cycle_id IN (SELECT id FROM cycles WHERE farm_id = ?))',
            'fuel_logs' => 'machine_id IN (SELECT id FROM machines WHERE farm_id = ?)',
            'services' => 'machine_id IN (SELECT id FROM machines WHERE farm_id = ?)',
            'harvest_trucks' => 'harvest_id IN (SELECT id FROM harvests WHERE farm_id = ?)',
            'harvest_lines' => 'truck_id IN (SELECT id FROM harvest_trucks WHERE harvest_id IN (SELECT id FROM harvests WHERE farm_id = ?))',
        ];
        $out['tables'] = [];
        $counts = [];
        foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $t) {
            if (in_array($t, ['sessions', 'users'], true)) continue; // كلمات السر مش بتطلع في نسخة
            $cols = array_column($pdo->query("SHOW COLUMNS FROM `$t`")->fetchAll(PDO::FETCH_ASSOC), 'Field');
            if (in_array('farm_id', $cols, true)) {
                $q = "SELECT * FROM `$t` WHERE farm_id = ? ORDER BY id";
            } elseif (isset($extra[$t])) {
                $q = "SELECT * FROM `$t` WHERE " . $extra[$t] . ' ORDER BY id';
            } else {
                continue;
            }
            $st = $pdo->prepare($q);
            $st->execute([$farmId]);
            $rows = $st->fetchAll(PDO::FETCH_ASSOC);
            if (!$rows) continue;
            $out['tables'][$t] = $rows;
            $counts[$t] = count($rows);
        }
        $out['counts'] = $counts;
        $out['total_rows'] = array_sum($counts);
        $name = 'aquapilot-farm' . $farmId . '-' . (new DateTime('now', new DateTimeZone('Africa/Cairo')))->format('Ymd-His') . '.json';
        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $name . '"');
        echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        exit;
    }

    // تقارير المزرعة كلها: مش مربوطة بدورة، فبتنزل حتى لو مفيش دورة مقفولة
    $kindAr = ['land' => 'أرض', 'license' => 'رخصة', 'insurance' => 'تأمين', 'loan' => 'قسط', 'fry' => 'زريعة', 'machine' => 'موتور', 'other' => 'استحقاق'];

    $fst = $pdo->prepare('SELECT name, owner, phone FROM farms WHERE id = ?');
    $fst->execute([$farmId]);
    $farmRow = $fst->fetch(PDO::FETCH_ASSOC) ?: ['name' => '', 'owner' => '', 'phone' => ''];
    $meta = [['المزرعة', $farmRow['name']]];
    if (trim((string)$farmRow['owner']) !== '') $meta[] = ['صاحبها', $farmRow['owner']];
    if (trim((string)$farmRow['phone']) !== '') $meta[] = ['تليفون', $farmRow['phone']];

    $doc = null;
    $cy = null;
    if ($key === 'cycles') {
        $st = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? ORDER BY start_date ASC, id ASC');
        $st->execute([$farmId]);
        $rows = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $t = ff_cycle_payload($c)['totals'];
            $rows[] = [$c['name'], $c['status'] === 'closed' ? 'مقفولة' : 'شغالة', $c['start_date'], $c['end_date'] ?? '',
                $t['cost'], $t['revenue'], $t['profit'], $t['kgSold'],
                // الرقم الشغال على وزن الحوض، والفعلي على كيلو الإنتاج. عمودين عشان ما يتلخبطوش
                $t['costPerKgPond'] ?? (($t['costPerKgPondWhy'] ?? '') === 'no_cost' ? 'لسه مفيش مصروف' : 'مش معروف'),
                $t['costPerKg'] ?? (($t['costPerKgWhy'] ?? '') === 'no_cost' ? 'لسه مفيش مصروف' : 'مش معروف'),
                $t['fcr'] ?? ''];
        }
        $doc = ['file' => 'cycles.csv', 'title' => 'كل الدورات مع بعض',
            'columns' => ['الدورة', 'الحالة', 'البداية', 'النهاية', 'التكلفة', 'المبيعات', 'الربح', 'كيلو مباع', 'تكلفة الكيلو على وزن الحوض', 'تكلفة الكيلو الفعلية', 'معامل التحويل'],
            'rows' => $rows, 'totals' => []];
    } elseif ($key === 'dues') {
        $rows = [];
        $rem = 0;
        foreach (ff_dues($pdo, $farmId, 'receivables') as $d) {
            $rows[] = ['ليه', $d['who'], $d['total'], $d['paid'], $d['amount'], $d['due'] ?? '', $d['note'] ?? ''];
            $rem += (float)$d['amount'];
        }
        foreach (ff_dues($pdo, $farmId, 'payables') as $d) {
            $rows[] = ['عليه', $d['who'], $d['total'], $d['paid'], $d['amount'], $d['due'] ?? '', $d['note'] ?? ''];
            $rem -= (float)$d['amount'];
        }
        $doc = ['file' => 'dues.csv', 'title' => 'اللي ليك واللي عليك',
            'columns' => ['النوع', 'الطرف', 'المبلغ', 'المدفوع', 'الفاضل', 'الاستحقاق', 'ملاحظة'],
            'rows' => $rows, 'totals' => [['صافي الفاضل', round($rem, 2)]]];
    } elseif ($key === 'money') {
        $rows = [];
        $in = 0;
        $out = 0;
        foreach (ff_payments($pdo, $farmId) as $pm) {
            $dir = ($pm['direction'] ?? 'in') === 'out' ? 'صادرة' : 'واردة';
            $rows[] = [$pm['date'], 'دفعة', $pm['payer'], $pm['receivedBy'], $dir, $pm['amount'], $pm['note'] ?? ''];
            if ($dir === 'صادرة') $out += (float)$pm['amount']; else $in += (float)$pm['amount'];
        }
        foreach (ff_handovers($pdo, $farmId) as $h) {
            $rows[] = [$h['date'], 'تسليم', $h['from'], $h['to'], '', $h['amount'], $h['note'] ?? ''];
        }
        $doc = ['file' => 'money.csv', 'title' => 'الدفعات والتسليمات',
            'columns' => ['التاريخ', 'النوع', 'من', 'إلى', 'الاتجاه', 'المبلغ', 'ملاحظة'],
            'rows' => $rows, 'totals' => [['وارد', $in], ['صادر', $out]]];
    } elseif ($key === 'obligations') {
        $st = $pdo->prepare('SELECT * FROM obligations WHERE farm_id = ? ORDER BY due_date ASC, id ASC');
        $st->execute([$farmId]);
        $rows = [];
        $left = 0;
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $o) {
            $rows[] = [$o['title'], $kindAr[$o['kind'] ?? 'other'] ?? 'استحقاق', $o['amount'], $o['due_date'],
                (int)$o['paid'] === 1 ? 'اتسدد' : 'مستني', $o['note'] ?? ''];
            if ((int)$o['paid'] !== 1) $left += (float)$o['amount'];
        }
        $doc = ['file' => 'obligations.csv', 'title' => 'الالتزامات بمواعيدها',
            'columns' => ['البيان', 'النوع', 'المبلغ', 'الاستحقاق', 'الحالة', 'ملاحظة'],
            'rows' => $rows, 'totals' => [['الباقي غير مسدد', $left]]];
    } else {
        if ($cycleId) {
            $st = $pdo->prepare('SELECT * FROM cycles WHERE id = ? AND farm_id = ?');
            $st->execute([$cycleId, $farmId]);
        } else {
            $st = $pdo->prepare('SELECT * FROM cycles WHERE farm_id = ? AND status = ? ORDER BY end_date DESC, id DESC LIMIT 1');
            $st->execute([$farmId, 'closed']);
        }
        $cy = $st->fetch(PDO::FETCH_ASSOC);
        if (!$cy) ff_fail('مفيش دورة', 404);
        // اسم الحوض في الهيدر: الورقة بتتطبع وتتقدم لعميل، فلازم تعرف الحوض من أول نظرة
        if (!empty($cy['pond_id'])) {
            $pn = $pdo->prepare('SELECT name FROM ponds WHERE id = ?');
            $pn->execute([(int)$cy['pond_id']]);
            $pname = (string)($pn->fetchColumn() ?: '');
            if ($pname !== '') $meta[] = ['الحوض', $pname];
        }
        $meta[] = ['الدورة', $cy['name'] . ($cy['status'] === 'closed' ? ' (مقفولة)' : ' (شغالة)')];
        // التواريخ بتتبعت خام (Y-m-d) والورقة بتحوّلها عربي: «9 ديسمبر 2026»
        $dmy = static function ($d) { return $d ? substr((string)$d, 0, 10) : ''; };
        $meta[] = ['من', $dmy($cy['start_date'])];
        $meta[] = ['إلى', $cy['end_date'] ? $dmy($cy['end_date']) : 'لسه شغالة'];
        $payload = ff_cycle_payload($cy);
        $t = $payload['totals'];

        if ($key === 'cycle') {
            $rows = [
                ['المبيعات', $t['revenue']], ['التكلفة', $t['cost']], ['الربح', $t['profit']],
                ['الكيلو اللي اتباع', $t['kgSold']],
                // الدورة الشغالة رقمها على وزن الحوض، والمقفولة رقمها الفعلي على كيلو الإنتاج
                [($cy['status'] ?? 'running') === 'closed' ? 'تكلفة الكيلو الفعلية' : 'تكلفة الكيلو على وزن الحوض',
                    (($cy['status'] ?? 'running') === 'closed'
                        ? ($t['costPerKg'] ?? (($t['costPerKgWhy'] ?? '') === 'no_cost' ? 'لسه مفيش مصروف' : 'مش معروف'))
                        : ($t['costPerKgPond'] ?? (($t['costPerKgPondWhy'] ?? '') === 'no_cost' ? 'لسه مفيش مصروف' : 'مش معروف')))],
                ['متوسط سعر البيع', $t['avgPrice']], ['معامل التحويل', $t['fcr']],
                ['نافق (عدد)', $t['diedCount']], ['قيمة الخساير', $t['disasterCost']],
            ];
            $doc = ['file' => 'cycle-' . $cy['id'] . '.csv', 'title' => 'تقرير الدورة',
                'columns' => ['البيان', 'القيمة'], 'rows' => $rows, 'totals' => []]; 
        } elseif ($key === 'cost') {
            $rows = [];
            foreach ($t['byCategory'] as $c) $rows[] = [$c['category'], $c['amount'], $t['cost'] > 0 ? round($c['amount'] / $t['cost'] * 100, 1) . '%' : '0%'];
            $doc = ['file' => 'cost-' . $cy['id'] . '.csv', 'title' => 'المصاريف حسب البند',
                'columns' => ['البند', 'المبلغ', 'النسبة'], 'rows' => $rows, 'totals' => [['إجمالي التكلفة', $t['cost']]]];
        } elseif ($key === 'log') {
            $rows = [];
            $sales = 0;
            $spend = 0;
            foreach ($payload['entries'] as $e) {
                $rows[] = [$e['entry_date'], $e['title'] !== '' ? $e['title'] : $e['category'], $e['kind'] === 'sale' ? 'بيع' : 'مصروف', $e['amount'], $e['kg'] ?? '', $e['note'] ?? ''];
                if ($e['kind'] === 'sale') $sales += (float)$e['amount']; else $spend += (float)$e['amount'];
            }
            $doc = ['file' => 'log-' . $cy['id'] . '.csv', 'title' => 'سجل الحركات',
                'columns' => ['التاريخ', 'البيان', 'النوع', 'المبلغ', 'كجم', 'ملاحظات'],
                'rows' => $rows, 'totals' => [['المبيعات', $sales], ['المصروف', $spend]]];
        } elseif ($key === 'partner') {
            $pr = ff_partner($pdo, $farmId, $payload);
            $rows = $pr ? [
                ['الشريك', $pr['name']], ['نسبته', $pr['share'] . '%'], ['ربح الدورة', $pr['profit']],
                ['نصيبه', $pr['his']], ['المسحوبات', $pr['advances']], ['المتبقي ليه', $pr['settle']],
            ] : [['مفيش شريك مسجّل', '']];
            $doc = ['file' => 'partner-' . $cy['id'] . '.csv', 'title' => 'كشف الشريك',
                'columns' => ['البيان', 'القيمة'], 'rows' => $rows, 'totals' => []];
        }
    }
    if (!$doc) ff_fail('تقرير مش معروف', 404);
    if ($format === 'json') {
        ff_json([
            'key' => $key,
            'title' => $doc['title'],
            'meta' => $meta,
            'columns' => $doc['columns'],
            'rows' => $doc['rows'],
            'totals' => $doc['totals'],
            'cycle_id' => $cy ? (int)$cy['id'] : null,
            'printed_at' => (new DateTime('now', new DateTimeZone('Africa/Cairo')))->format('d-m-Y H:i'),
        ]);
    }
    ff_csv($doc['file'], $doc['columns'], $doc['rows']);
}

// ---- الطلعة: الدرجات اللي بيكتبها هو -----------------------------------------
// الدرجة مش قايمة عندنا: هو بيضيفها ويغيّر وزنها ويمسحها، زي أنواع السمك بالظبط.
// ---- القوايم: كل مزرعة ليها بنودها، بتتزود وتتعدل وتتمسح (مسح ناعم) ----------
if ($r === 'lists' && !$id && $method === 'GET') {
    ff_require_user();
    ff_json(['lists' => ff_lists($pdo, ff_farm_id($pdo))]);
}

if ($r === 'lists' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $kind = trim((string)($b['kind'] ?? ''));
    $name = trim((string)($b['name'] ?? ''));
    if (!array_key_exists($kind, ff_list_defaults())) ff_fail('نوع القايمة مش معروف');
    if ($name === '') ff_fail('الاسم مطلوب');
    $chk = $pdo->prepare('SELECT COUNT(*) FROM farm_lists WHERE farm_id = ? AND kind = ? AND name = ?');
    $chk->execute([$farmId, $kind, $name]);
    if ((int)$chk->fetchColumn() > 0) ff_fail('البند ده موجود بالفعل');
    $nx = $pdo->prepare('SELECT COALESCE(MAX(sort), -1) + 1 FROM farm_lists WHERE farm_id = ? AND kind = ?');
    $nx->execute([$farmId, $kind]);
    $pdo->prepare('INSERT INTO farm_lists (farm_id, kind, name, sort, active, created_at) VALUES (?,?,?,?,1,?)')
        ->execute([$farmId, $kind, $name, (int)$nx->fetchColumn(), ff_now()]);
    ff_json(['lists' => ff_lists($pdo, $farmId)], 201);
}

if ($r === 'lists' && $id && ($method === 'PUT' || $method === 'DELETE')) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM farm_lists WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) ff_fail('البند مش موجود', 404);
    if ($method === 'DELETE') {
        // مسح ناعم: بيختفي من الاختيار، والحركات القديمة بتفضل باسمها
        $pdo->prepare('UPDATE farm_lists SET active = 0 WHERE id = ?')->execute([$id]);
        ff_json(['lists' => ff_lists($pdo, $farmId)]);
    }
    $b = ff_body();
    $name = array_key_exists('name', $b) ? trim((string)$b['name']) : (string)$row['name'];
    if ($name === '') ff_fail('الاسم مطلوب');
    $active = array_key_exists('active', $b) ? (!empty($b['active']) ? 1 : 0) : (int)$row['active'];
    $pdo->prepare('UPDATE farm_lists SET name = ?, active = ? WHERE id = ?')->execute([$name, $active, $id]);
    ff_json(['lists' => ff_lists($pdo, $farmId)]);
}

if ($r === 'grades' && !$id && $method === 'GET') {
    ff_require_user();
    ff_json(['grades' => ff_grades($pdo, ff_farm_id($pdo))]);
}

if ($r === 'grades' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $name = trim((string)($b['name'] ?? ''));
    if ($name === '') ff_fail('اسم الدرجة مطلوب');
    $min = (isset($b['min_g']) && $b['min_g'] !== '' && $b['min_g'] !== null) ? (float)$b['min_g'] : null;
    $max = (isset($b['max_g']) && $b['max_g'] !== '' && $b['max_g'] !== null) ? (float)$b['max_g'] : null;
    if ($min !== null && $max !== null && $max <= $min) ff_fail('أكبر وزن لازم يكون أكبر من أصغر وزن');
    $chk = $pdo->prepare('SELECT COUNT(*) FROM grades WHERE farm_id = ? AND name = ?');
    $chk->execute([$farmId, $name]);
    if ((int)$chk->fetchColumn() > 0) ff_fail('الدرجة دي موجودة بالفعل');
    $nx = $pdo->prepare('SELECT COALESCE(MAX(sort), -1) + 1 FROM grades WHERE farm_id = ?');
    $nx->execute([$farmId]);
    $pdo->prepare('INSERT INTO grades (farm_id, name, min_g, max_g, sort, created_at) VALUES (?,?,?,?,?,?)')
        ->execute([$farmId, $name, $min, $max, (int)$nx->fetchColumn(), ff_now()]);
    ff_json(['grades' => ff_grades($pdo, $farmId)], 201);
}

if ($r === 'grades' && $id && ($method === 'PUT' || $method === 'DELETE')) {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM grades WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    $g = $st->fetch(PDO::FETCH_ASSOC);
    if (!$g) ff_fail('الدرجة مش موجودة', 404);
    if ($method === 'DELETE') {
        $pdo->prepare('DELETE FROM grades WHERE id = ?')->execute([$id]);
        ff_json(['grades' => ff_grades($pdo, $farmId)]);
    }
    $b = ff_body();
    $name = array_key_exists('name', $b) ? trim((string)$b['name']) : (string)$g['name'];
    if ($name === '') ff_fail('اسم الدرجة مطلوب');
    $min = array_key_exists('min_g', $b)
        ? (($b['min_g'] === '' || $b['min_g'] === null) ? null : (float)$b['min_g'])
        : ($g['min_g'] !== null ? (float)$g['min_g'] : null);
    $max = array_key_exists('max_g', $b)
        ? (($b['max_g'] === '' || $b['max_g'] === null) ? null : (float)$b['max_g'])
        : ($g['max_g'] !== null ? (float)$g['max_g'] : null);
    if ($min !== null && $max !== null && $max <= $min) ff_fail('أكبر وزن لازم يكون أكبر من أصغر وزن');
    $pdo->prepare('UPDATE grades SET name = ?, min_g = ?, max_g = ? WHERE id = ?')->execute([$name, $min, $max, $id]);
    ff_json(['grades' => ff_grades($pdo, $farmId)]);
}

// ---- الطلعة: اليوم والعربيات والسطور -------------------------------------------
// الفلوس مش هنا: الطلعة بتتسجل بوكسات وكيلو بس لحد ما يقول صاحب العربية بيدفع إمتى.
// نقل سمك من حوض لحوض: العدد والوزن بينقصوا من الأول ويزيدوا في التاني،
// وما بيتعملش بيع ولا مصروف ولا نافق. السجل بيوري الحركة في الحوضين.
if ($r === 'transfers' && !$id && $method === 'GET') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT * FROM pond_transfers WHERE farm_id = ? ORDER BY transfer_date DESC, id DESC');
    $st->execute([$farmId]);
    ff_json(['transfers' => $st->fetchAll(PDO::FETCH_ASSOC)]);
}

if ($r === 'transfers' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $from = (int)($b['from_pond_id'] ?? 0);
    $to = (int)($b['to_pond_id'] ?? 0);
    if (!$from || !$to) ff_fail('اختار الحوض اللي بيتنقل منه واللي بيتنقل له');
    if ($from === $to) ff_fail('الحوض اللي بيتنقل منه هو نفسه اللي بيتنقل له');
    foreach ([$from, $to] as $pid) {
        $st = $pdo->prepare('SELECT id FROM ponds WHERE id = ? AND farm_id = ?');
        $st->execute([$pid, $farmId]);
        if (!$st->fetchColumn()) ff_fail('الحوض مش موجود', 404);
    }
    $count = (int)($b['fish_count'] ?? 0);
    $avgG = isset($b['avg_g']) && (float)$b['avg_g'] > 0 ? (float)$b['avg_g'] : null;
    if ($count <= 0) ff_fail('اكتب عدد السمك اللي بيتنقل');
    $date = trim((string)($b['transfer_date'] ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $date = ff_today();
    $fromCy = ff_unit_cycle($pdo, (int)$farmId, $from);
    $toCy = ff_unit_cycle($pdo, (int)$farmId, $to);
    if (!$fromCy) ff_fail('الحوض اللي بيتنقل منه مفيش عليه دورة شغالة، فمفيش سمك يتنقل', 409);
    // لو الحوض التاني مالهوش دورة، بنفتح دورة باسم التنقيل عشان العدد يتحسب عليه
    if (!$toCy) {
        $toPond = $pdo->prepare('SELECT name FROM ponds WHERE id = ?');
        $toPond->execute([$to]);
        $chainsTo = ff_pond_chains($pdo, (int)$farmId);
        $grpTo = $chainsTo['ponds'][$to] ?? null;
        $isGrpTo = $grpTo && $grpTo['size'] > 1;
        $ins = $pdo->prepare('INSERT INTO cycles (farm_id, pond_id, group_key, name, start_date, status, stocked_count, created_at) VALUES (?,?,?,?,?,?,?,?)');
        $ins->execute([$farmId, $isGrpTo ? null : $to, $isGrpTo ? (int)$grpTo['key'] : null,
            'دورة ' . (string)$toPond->fetchColumn(), $date, 'running', 0, ff_now()]);
        $toCy = ['id' => (int)$pdo->lastInsertId()];
    }
    $kg = $avgG ? round($count * $avgG / 1000, 2) : null;
    // التكلفة بتمشي مع السمك: تكلفة الكيلو في الحوض اللي بيتنقل منه × كيلو النقل
    $srcSt = $pdo->prepare('SELECT * FROM entries WHERE cycle_id = ? ORDER BY entry_date ASC, id ASC');
    $srcSt->execute([(int)$fromCy['id']]);
    $srcTotals = ff_totals($fromCy, $srcSt->fetchAll(PDO::FETCH_ASSOC), ff_cycle_extras($fromCy));
    $heldKg = $srcTotals['inPondKg'];
    if ($heldKg === null) ff_fail('مش معروف كام كيلو في الحوض اللي بيتنقل منه. سجّل عينة وزن الأول، عشان التكلفة تمشي مع السمك بالظبط.', 409);
    if ((float)$heldKg <= 0) ff_fail('مفيش سمك في الحوض ده يتنقل', 409);
    if ($kg !== null && $kg > (float)$heldKg + 0.01) {
        ff_fail('اللي بتتنقله (' . $kg . ' كجم) أكتر من اللي في الحوض (' . $heldKg . ' كجم).', 409);
    }
    $costPerKg = (float)$srcTotals['cost'] > 0 ? ((float)$srcTotals['cost'] / (float)$heldKg) : 0.0;
    $carried = $kg !== null ? round($costPerKg * $kg, 2) : 0.0;
    $pdo->prepare('INSERT INTO pond_transfers (farm_id, from_pond_id, to_pond_id, species, fish_count, avg_g, kg, cost, transfer_date, note, from_cycle_id, to_cycle_id, created_at, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$farmId, $from, $to, (string)($b['species'] ?? ''), $count, $avgG, $kg, $carried, $date, $b['note'] ?? null,
            (int)$fromCy['id'], (int)$toCy['id'], ff_now(), ff_uid()]);
    $st = $pdo->prepare('SELECT * FROM pond_transfers WHERE farm_id = ? ORDER BY transfer_date DESC, id DESC');
    $st->execute([$farmId]);
    ff_json(['transfers' => $st->fetchAll(PDO::FETCH_ASSOC)], 201);
}

if ($r === 'transfers' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $pdo->prepare('DELETE FROM pond_transfers WHERE id = ? AND farm_id = ?')->execute([$id, $farmId]);
    $st = $pdo->prepare('SELECT * FROM pond_transfers WHERE farm_id = ? ORDER BY transfer_date DESC, id DESC');
    $st->execute([$farmId]);
    ff_json(['transfers' => $st->fetchAll(PDO::FETCH_ASSOC)]);
}

if ($r === 'harvests' && !$id && $method === 'GET') {
    ff_require_user();
    ff_json(['harvests' => ff_harvests($pdo, ff_farm_id($pdo))]);
}

if ($r === 'harvests' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $pondId = (int)($b['pond_id'] ?? 0);
    // المزرعة المفتوحة: الطلعة طلعة مزرعة، من غير حوض
    // الطلعة على جسم المية: حوض لوحده، ولا مجموعة متوصلة مع بعض (من غير حوض)
    $chainsH = ff_pond_chains($pdo, (int)$farmId);
    $chainH = $pondId ? ($chainsH['ponds'][$pondId] ?? null) : null;
    $isGroupH = $chainH && $chainH['size'] > 1;
    if ($isGroupH) $pondId = 0;
    if ($pondId) {
        $st = $pdo->prepare('SELECT * FROM ponds WHERE id = ? AND farm_id = ?');
        $st->execute([$pondId, $farmId]);
        if (!$st->fetch(PDO::FETCH_ASSOC)) ff_fail('الحوض مش موجود', 404);
    }
    $date = trim((string)($b['harvest_date'] ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) $date = substr(ff_now(), 0, 10);
    if ($isGroupH) {
        $cy = $pdo->prepare("SELECT * FROM cycles WHERE farm_id = ? AND group_key = ? ORDER BY id DESC LIMIT 1");
        $cy->execute([$farmId, (int)$chainH['key']]);
    } elseif ($pondId) {
        $cy = $pdo->prepare('SELECT * FROM cycles WHERE pond_id = ? ORDER BY id DESC LIMIT 1');
        $cy->execute([$pondId]);
    } else {
        $cy = $pdo->prepare("SELECT * FROM cycles WHERE farm_id = ? AND pond_id IS NULL AND group_key IS NULL ORDER BY id DESC LIMIT 1");
        $cy->execute([$farmId]);
    }
    $cycle = $cy->fetch(PDO::FETCH_ASSOC);
    if ($cycle && !empty($cycle['group_key'])) $pondId = 0;
    $note = isset($b['note']) && trim((string)$b['note']) !== '' ? trim((string)$b['note']) : null;
    // وزن البوكسة الافتراضي للطلعة (25 كجم). السطر بياخده وبيقدر يغيّره لوحده.
    $boxKg = (isset($b['box_kg']) && $b['box_kg'] !== '' && $b['box_kg'] !== null && (float)$b['box_kg'] > 0) ? round((float)$b['box_kg'], 2) : 25.0;
    $pdo->prepare('INSERT INTO harvests (farm_id, pond_id, cycle_id, harvest_date, box_kg, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
        ->execute([$farmId, $pondId ?: null, $cycle ? (int)$cycle['id'] : null, $date, $boxKg, $note, ff_uid(), ff_now()]);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)], 201);
}

if ($r === 'harvests' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT id FROM harvests WHERE id = ? AND farm_id = ?');
    $st->execute([$id, $farmId]);
    if (!$st->fetch(PDO::FETCH_ASSOC)) ff_fail('الطلعة مش موجودة', 404);
    ff_harvest_drop_receivables($pdo, (int)$id);
    // البيعة اللي القفل كتبها بتمشي مع الطلعة: طلعة ممسوحة مش تسيب بيعة في السجل
    $pdo->prepare('DELETE FROM entries WHERE id IN (SELECT sale_entry_id FROM harvest_trucks WHERE harvest_id = ? AND sale_entry_id IS NOT NULL)')->execute([$id]);
    $pdo->prepare('DELETE FROM harvest_lines WHERE truck_id IN (SELECT id FROM harvest_trucks WHERE harvest_id = ?)')->execute([$id]);
    $pdo->prepare('DELETE FROM harvest_trucks WHERE harvest_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM harvests WHERE id = ?')->execute([$id]);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)]);
}

// قفل الطلعة: كل عربية محمّلة بتكتب بيعة على اسم مشتريها في دورة الحوض.
// من غير كده الفلوس بتفضل في الطلعة والدورة تقفل بـ«مفيش بيعة».
if ($r === 'harvests' && $id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $hb = ff_body();
    $res = ff_harvest_close($pdo, $farmId, (int)$id, (float)($hb['avg_g'] ?? 0));
    $cy = $pdo->prepare('SELECT * FROM cycles WHERE id = ? AND farm_id = ?');
    $cy->execute([(int)$res['cycle_id'], $farmId]);
    $row = $cy->fetch(PDO::FETCH_ASSOC);
    $res['cycle'] = $row ? ff_cycle_payload($row) : null;
    ff_json($res);
}

if ($r === 'harvest-trucks' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $hid = (int)($b['harvest_id'] ?? 0);
    $st = $pdo->prepare('SELECT id FROM harvests WHERE id = ? AND farm_id = ?');
    $st->execute([$hid, $farmId]);
    if (!$st->fetch(PDO::FETCH_ASSOC)) ff_fail('الطلعة مش موجودة', 404);
    $owner = trim((string)($b['owner_name'] ?? ''));
    if ($owner === '') ff_fail('اسم صاحب العربية مطلوب');
    $phone = isset($b['owner_phone']) ? trim((string)$b['owner_phone']) : '';
    $kind = (($b['kind'] ?? 'truck') === 'barrel') ? 'barrel' : 'truck';
    $ice = !empty($b['ice']) ? 1 : 0;
    $iceKg = (isset($b['ice_kg']) && $b['ice_kg'] !== '' && $b['ice_kg'] !== null) ? (float)$b['ice_kg'] : null;
    $barrels = null;
    $perBarrel = null;
    if ($kind === 'barrel') {
        $barrels = (isset($b['barrels']) && $b['barrels'] !== '' && $b['barrels'] !== null) ? (float)$b['barrels'] : null;
        $perBarrel = (isset($b['boxes_per_barrel']) && $b['boxes_per_barrel'] !== '' && $b['boxes_per_barrel'] !== null) ? (float)$b['boxes_per_barrel'] : 3.0;
        if ($perBarrel !== null && $perBarrel <= 0) $perBarrel = 3.0;
    }
    $note = isset($b['note']) && trim((string)$b['note']) !== '' ? trim((string)$b['note']) : null;
    $pdo->prepare('INSERT INTO harvest_trucks (harvest_id, owner_name, owner_phone, kind, ice, ice_kg, barrels, boxes_per_barrel, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        ->execute([$hid, $owner, $phone !== '' ? $phone : null, $kind, $ice, $iceKg, $barrels, $perBarrel, $note, ff_now()]);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)], 201);
}

// دفع العربية: مدفوعة معناها مفيش استحقاق عليها، ومش مدفوعة معناها استحقاق على صاحبها
// بالاسم ورقمه. لو حصل تغيير في السطور بعد كده، ff_harvest_sync_receivable بيظبط المبلغ.
if ($r === 'harvest-trucks' && $id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $st = $pdo->prepare('SELECT t.*, h.harvest_date, h.pond_id FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id WHERE t.id = ? AND h.farm_id = ?');
    $st->execute([$id, $farmId]);
    $t = $st->fetch(PDO::FETCH_ASSOC);
    if (!$t) ff_fail('العربية مش موجودة', 404);
    // الحلقة والعمولة: اسم السمسار، والعمولة نسبة أو مبلغ ثابت. الصافي بيتحسب في ff_harvests
    // من إجمالي العربية دلوقتي، فلو السطور اتغيرت العمولة تفضل صح.
    if (array_key_exists('broker', $b)) {
        $broker = trim((string)($b['broker'] ?? ''));
        $ckind = (($b['commission_kind'] ?? '') === 'flat') ? 'flat' : 'pct';
        $raw = $b['commission_value'] ?? null;
        $val = ($raw === '' || $raw === null) ? null : (float)$raw;
        if ($val !== null && $val < 0) ff_fail('العمولة ما تكونش بالسالب');
        if ($ckind === 'pct' && $val !== null && $val > 100) ff_fail('النسبة ما تعديش 100%');
        $pdo->prepare('UPDATE harvest_trucks SET broker = ?, commission_pct = ?, commission_flat = ? WHERE id = ?')
            ->execute([$broker !== '' ? $broker : null, $ckind === 'pct' ? $val : null, $ckind === 'flat' ? $val : null, $id]);
        ff_json(['harvests' => ff_harvests($pdo, $farmId), 'brokers' => ff_brokers($pdo, $farmId), 'buyers' => ff_buyers($pdo, $farmId)]);
    }
    // عربية جت وما حملتش: تفضل في السجل، وتخرج من كل مجموع، وما يبقى عليها فلوس
    if (array_key_exists('empty', $b)) {
        if (!empty($b['empty'])) {
            if ((int)($t['paid'] ?? 0) === 1) ff_fail('العربية دي متسجلة مدفوعة، ارجّعها عليها حساب الأول');
            if (!empty($t['receivable_id'])) {
                $pdo->prepare('DELETE FROM receivables WHERE id = ?')->execute([(int)$t['receivable_id']]);
            }
            $pdo->prepare('UPDATE harvest_trucks SET empty_truck = 1, receivable_id = NULL WHERE id = ?')->execute([$id]);
        } else {
            // رجّعها: ترجع زي ما كانت، ولو عليها فلوس يرجع حسابها
            $pdo->prepare('UPDATE harvest_trucks SET empty_truck = 0 WHERE id = ?')->execute([$id]);
            ff_harvest_sync_receivable($pdo, (int)$id);
            ff_harvest_sync_sale($pdo, (int)$id);
        }
        ff_json(['harvests' => ff_harvests($pdo, $farmId), 'receivables' => ff_dues($pdo, $farmId, 'receivables')]);
    }
    $paid = !empty($b['paid']);
    $sum = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) FROM harvest_lines WHERE truck_id = ?');
    $sum->execute([$id]);
    $total = round((float)$sum->fetchColumn(), 2);
    if ($paid) {
        if (!empty($t['receivable_id'])) {
            $pdo->prepare('DELETE FROM receivables WHERE id = ?')->execute([(int)$t['receivable_id']]);
        }
        $pdo->prepare('UPDATE harvest_trucks SET paid = 1, paid_on = ?, paid_amount = ?, receivable_id = NULL WHERE id = ?')->execute([substr(ff_now(), 0, 10), $total, $id]);
    } else {
        if ($total <= 0) ff_fail('مفيش مبلغ على العربية دي');
        if (empty($t['receivable_id'])) {
            $pond = $pdo->prepare('SELECT name FROM ponds WHERE id = ?');
            $pond->execute([(int)$t['pond_id']]);
            $pondName = (string)($pond->fetchColumn() ?: '');
            $who = trim((string)$t['owner_name'] . (!empty($t['owner_phone']) ? ' · ' . $t['owner_phone'] : ''));
            $note = 'طلعة ' . $t['harvest_date'] . ($pondName !== '' ? ' · ' . $pondName : '') . ' · ' . (string)$t['owner_name'];
            $pdo->prepare('INSERT INTO receivables (farm_id, who, amount, paid_amount, due_date, cycle_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)')
                ->execute([$farmId, $who, $total, 0, null, null, $note, ff_now()]);
            $rid = (int)$pdo->lastInsertId();
            $pdo->prepare('UPDATE harvest_trucks SET paid = 0, paid_on = NULL, paid_amount = 0, receivable_id = ? WHERE id = ?')->execute([$rid, $id]);
        } else {
            $pdo->prepare('UPDATE harvest_trucks SET paid = 0, paid_on = NULL, paid_amount = 0 WHERE id = ?')->execute([$id]);
            ff_harvest_sync_receivable($pdo, $id);
            ff_harvest_sync_sale($pdo, $id);
        }
    }
    ff_json(['harvests' => ff_harvests($pdo, $farmId), 'receivables' => ff_dues($pdo, $farmId, 'receivables')]);
}

if ($r === 'harvest-trucks' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT t.id, t.empty_truck, h.box_kg AS harvest_box_kg FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id WHERE t.id = ? AND h.farm_id = ?');
    $st->execute([$id, $farmId]);
    $truckRow = $st->fetch(PDO::FETCH_ASSOC);
    if (!$truckRow) ff_fail('العربية مش موجودة', 404);
    ff_harvest_drop_receivables($pdo, 0, (int)$id);
    // العربية الممسوحة بتمسح بيعتها معاها
    $se = $pdo->prepare('SELECT sale_entry_id FROM harvest_trucks WHERE id = ?');
    $se->execute([$id]);
    $saleEntry = $se->fetchColumn();
    if ($saleEntry) $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([(int)$saleEntry]);
    $pdo->prepare('DELETE FROM harvest_lines WHERE truck_id = ?')->execute([$id]);
    $pdo->prepare('DELETE FROM harvest_trucks WHERE id = ?')->execute([$id]);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)]);
}

if ($r === 'harvest-lines' && !$id && $method === 'POST') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $b = ff_body();
    $tid = (int)($b['truck_id'] ?? 0);
    $st = $pdo->prepare('SELECT t.id, h.box_kg AS harvest_box_kg FROM harvest_trucks t JOIN harvests h ON h.id = t.harvest_id WHERE t.id = ? AND h.farm_id = ?');
    $st->execute([$tid, $farmId]);
    $truckRow = $st->fetch(PDO::FETCH_ASSOC);
    if (!$truckRow) ff_fail('العربية مش موجودة', 404);
    if ((int)($truckRow['empty_truck'] ?? 0) === 1) ff_fail('العربية دي متسجلة ما حملتش، ارجّعها الأول');
    $species = isset($b['species']) ? trim((string)$b['species']) : '';
    $grade = isset($b['grade']) ? trim((string)$b['grade']) : '';
    if ($grade === '') ff_fail('الدرجة مطلوبة');
    $boxes = (isset($b['boxes']) && $b['boxes'] !== '' && $b['boxes'] !== null) ? (float)$b['boxes'] : 0.0;
    $boxKg = (isset($b['box_kg']) && $b['box_kg'] !== '' && $b['box_kg'] !== null) ? (float)$b['box_kg'] : null;
    $kgIn = (isset($b['kg']) && $b['kg'] !== '' && $b['kg'] !== null) ? (float)$b['kg'] : null;
    // السطر بيورّث وزن البوكسة من الطلعة، ولو كتب وزن مختلف (بوكس آخر العربية) بيمشي على وزنه هو
    if ($boxKg === null || $boxKg <= 0) {
        $hBox = isset($truckRow['harvest_box_kg']) ? (float)$truckRow['harvest_box_kg'] : 0;
        $boxKg = $hBox > 0 ? $hBox : null;
    }
    if ($boxes <= 0 && ($kgIn === null || $kgIn <= 0)) ff_fail('عدد البوكسات أو الوزن مطلوب');
    $kg = $kgIn !== null ? round($kgIn, 1) : ($boxKg !== null ? round($boxes * $boxKg, 1) : null);
    // السعر: بالكيلو أو بالبوكسة، والمبلغ بيتحسب على الأساس اللي اختاره
    $price = (isset($b['price']) && $b['price'] !== '' && $b['price'] !== null) ? round((float)$b['price'], 2) : null;
    $basis = ((string)($b['price_basis'] ?? 'kg')) === 'box' ? 'box' : 'kg';
    $amount = $price === null ? null : round($price * ($basis === 'box' ? $boxes : (float)$kg), 2);
    $note = isset($b['note']) && trim((string)$b['note']) !== '' ? trim((string)$b['note']) : null;
    $pdo->prepare('INSERT INTO harvest_lines (truck_id, species, grade, boxes, box_kg, kg, price, price_basis, amount, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$tid, $species !== '' ? $species : null, $grade, $boxes, $boxKg, $kg, $price, $basis, $amount, $note, ff_now()]);
    ff_harvest_sync_receivable($pdo, $tid);
    ff_harvest_sync_sale($pdo, $tid);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)], 201);
}

// تعديل سطر في العربية: وزن البوكسة والسعر والدرجة والبوكسات. المجموع والفارق
// بيتعاد حسابه من نفس دالة المزامنة اللي بتشتغل بعد الإضافة والمسح.
if ($r === 'harvest-lines' && $id && $method === 'PUT') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT l.*, t.id AS tid, h.box_kg AS harvest_box_kg FROM harvest_lines l JOIN harvest_trucks t ON t.id = l.truck_id JOIN harvests h ON h.id = t.harvest_id WHERE l.id = ? AND h.farm_id = ?');
    $st->execute([$id, $farmId]);
    $line = $st->fetch(PDO::FETCH_ASSOC);
    if (!$line) ff_fail('السطر مش موجود', 404);
    $b = ff_body();
    $grade = isset($b['grade']) ? trim((string)$b['grade']) : (string)$line['grade'];
    if ($grade === '') ff_fail('الدرجة مطلوبة');
    $species = array_key_exists('species', $b) ? trim((string)$b['species']) : (string)$line['species'];
    $boxes = (isset($b['boxes']) && $b['boxes'] !== '' && $b['boxes'] !== null) ? (float)$b['boxes'] : (float)$line['boxes'];
    $boxKgIn = (isset($b['box_kg']) && $b['box_kg'] !== '' && $b['box_kg'] !== null) ? (float)$b['box_kg'] : null;
    $kgIn = (isset($b['kg']) && $b['kg'] !== '' && $b['kg'] !== null) ? (float)$b['kg'] : null;
    $boxKg = ($boxKgIn !== null && $boxKgIn > 0) ? $boxKgIn : ($line['box_kg'] !== null ? (float)$line['box_kg'] : null);
    if ($boxKg === null) {
        $hBox = isset($line['harvest_box_kg']) ? (float)$line['harvest_box_kg'] : 0;
        $boxKg = $hBox > 0 ? $hBox : null;
    }
    if ($boxes <= 0 && ($kgIn === null || $kgIn <= 0)) ff_fail('عدد البوكسات أو الوزن مطلوب');
    $kg = $kgIn !== null ? round($kgIn, 1) : ($boxKg !== null ? round($boxes * $boxKg, 1) : null);
    $price = (isset($b['price']) && $b['price'] !== '' && $b['price'] !== null)
        ? round((float)$b['price'], 2)
        : ($line['price'] === null ? null : (float)$line['price']);
    $basis = ((string)($b['price_basis'] ?? $line['price_basis'] ?? 'kg')) === 'box' ? 'box' : 'kg';
    $amount = $price === null ? null : round($price * ($basis === 'box' ? $boxes : (float)$kg), 2);
    $note = array_key_exists('note', $b)
        ? (trim((string)$b['note']) !== '' ? trim((string)$b['note']) : null)
        : $line['note'];
    $pdo->prepare('UPDATE harvest_lines SET species = ?, grade = ?, boxes = ?, box_kg = ?, kg = ?, price = ?, price_basis = ?, amount = ?, note = ? WHERE id = ?')
        ->execute([$species !== '' ? $species : null, $grade, $boxes, $boxKg, $kg, $price, $basis, $amount, $note, $id]);
    ff_harvest_sync_receivable($pdo, (int)$line['tid']);
    ff_harvest_sync_sale($pdo, (int)$line['tid']);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)]);
}

if ($r === 'harvest-lines' && $id && $method === 'DELETE') {
    ff_require_user();
    $farmId = ff_farm_id($pdo);
    $st = $pdo->prepare('SELECT l.id, l.truck_id FROM harvest_lines l JOIN harvest_trucks t ON t.id = l.truck_id JOIN harvests h ON h.id = t.harvest_id WHERE l.id = ? AND h.farm_id = ?');
    $st->execute([$id, $farmId]);
    $line = $st->fetch(PDO::FETCH_ASSOC);
    if (!$line) ff_fail('السطر مش موجود', 404);
    $pdo->prepare('DELETE FROM harvest_lines WHERE id = ?')->execute([$id]);
    ff_harvest_sync_receivable($pdo, (int)$line['truck_id']);
    ff_harvest_sync_sale($pdo, (int)$line['truck_id']);
    ff_json(['harvests' => ff_harvests($pdo, $farmId)]);
}

// مسار مش موجود، أو مسار موجود بنوع تاني: اللي مش داخل بياخد 401 مش 404.
// 404 على مسار حقيقي بيدّي اللي معندوش حساب خريطة التطبيق، وده تسريب صغير بس تسريب.
if (!ff_current_user()) ff_fail('unauthorized', 401);
ff_fail('not found: ' . $path, 404);
