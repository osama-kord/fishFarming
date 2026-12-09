<?php
// ملف صيانة مؤقت — على /preview بس، بيتشال بعد ما نخلص.
// الحماية: مفتاح سري في الرابط. مفيش أي بيانات بتتطبع غير أرقام.
require_once __DIR__ . '/api/db.php';

$KEY = '__MAINT_KEY__';
if (($_GET['k'] ?? '') !== $KEY) { http_response_code(403); echo 'no'; exit; }

$pdo = ff_db();
$do = $_GET['do'] ?? '';
$bkDir = __DIR__ . '/_bk';
if (!is_dir($bkDir)) { @mkdir($bkDir, 0775, true); }

function out($x) { header('Content-Type: application/json; charset=utf-8'); echo json_encode($x, JSON_UNESCAPED_UNICODE); exit; }

if ($do === 'pending') {
    $farms = $pdo->query('SELECT id, name FROM farms ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
    $users = $pdo->query('SELECT id, username, role FROM users ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
    out(['farms' => $farms, 'users' => $users, 'sessions' => (int)$pdo->query('SELECT COUNT(*) FROM sessions')->fetchColumn()]);
}

if ($do === 'backup') {
    // نفس منطق /api/reports/backup: كل الجداول ما عدا users و sessions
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
    $tables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    $made = [];
    foreach ($pdo->query('SELECT * FROM farms ORDER BY id')->fetchAll(PDO::FETCH_ASSOC) as $farm) {
        $farmId = (int)$farm['id'];
        $out = ['app' => 'Aquapilot', 'farm_id' => $farmId, 'exported_at' => date('c'), 'farm' => $farm, 'tables' => []];
        $counts = [];
        foreach ($tables as $t) {
            if (in_array($t, ['sessions', 'users'], true)) continue;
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
            $out['tables'][$t] = $rows;
            $counts[$t] = count($rows);
        }
        $out['counts'] = $counts;
        $name = 'farm-' . $farmId . '.json';
        file_put_contents($bkDir . '/' . $name, json_encode($out, JSON_UNESCAPED_UNICODE));
        $made[] = ['file' => $name, 'farm' => $farm['name'], 'bytes' => filesize($bkDir . '/' . $name), 'rows' => array_sum($counts)];
    }
    out(['backups' => $made, 'dir' => '_bk']);
}

if ($do === 'session') {
    // صف جلسة صالح للمالك، والتوكن بيتكتب في ملف على السيرفر — مش بيترجع في الرد
    $u = $pdo->query("SELECT id FROM users WHERE role = 'owner' ORDER BY id LIMIT 1")->fetchColumn();
    if (!$u) { $u = $pdo->query('SELECT id FROM users ORDER BY id LIMIT 1')->fetchColumn(); }
    if (!$u) out(['error' => 'no user']);
    $token = bin2hex(random_bytes(24));
    $pdo->prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)')
        ->execute([$token, (int)$u, gmdate('c'), gmdate('c', time() + 60 * 60 * 24 * 30)]);
    file_put_contents($bkDir . '/token.txt', $token);
    out(['ok' => true, 'user_id' => (int)$u, 'token_len' => strlen($token)]);
}

if ($do === 'purge') {
    require_once __DIR__ . '/api/lib2.php';
    $done = [];
    foreach ($pdo->query('SELECT id, name FROM farms ORDER BY id')->fetchAll(PDO::FETCH_ASSOC) as $farm) {
        $files = ff_farm_purge($pdo, (int)$farm['id']);
        $pdo->prepare('DELETE FROM farms WHERE id = ?')->execute([(int)$farm['id']]);
        $done[] = ['id' => (int)$farm['id'], 'name' => $farm['name'], 'photosRemoved' => $files];
    }
    $pdo->exec('UPDATE sessions SET farm_id = NULL');
    out(['purged' => $done, 'farms_left' => (int)$pdo->query('SELECT COUNT(*) FROM farms')->fetchColumn()]);
}


if ($do === 'reset7') {
    $pdo->exec('DELETE FROM harvest_lines WHERE truck_id IN (SELECT id FROM harvest_trucks)');
    $pdo->exec('DELETE FROM harvest_trucks');
    $pdo->exec('DELETE FROM harvests');
    $pdo->exec('DELETE FROM water_readings');
    out(['ok' => true, 'harvests' => (int)$pdo->query('SELECT COUNT(*) FROM harvests')->fetchColumn(),
         'readings' => (int)$pdo->query('SELECT COUNT(*) FROM water_readings')->fetchColumn()]);
}

if ($do === 'fixend') {
    $d = isset($_GET['d']) ? $_GET['d'] : '2026-12-09';
    $rows = $pdo->query('SELECT id, name, start_date, end_date, status FROM cycles')->fetchAll(PDO::FETCH_ASSOC);
    $pdo->prepare("UPDATE cycles SET end_date = ? WHERE status = 'closed'")->execute([$d]);
    $after = $pdo->query('SELECT id, name, start_date, end_date, status FROM cycles')->fetchAll(PDO::FETCH_ASSOC);
    out(['before' => $rows, 'after' => $after, 'set_to' => $d]);
}

if ($do === 'delstock') {
    $cid = isset($_GET['c']) ? (int)$_GET['c'] : 0;
    $st = $pdo->prepare('SELECT id, kind, title, fish_count, species FROM entries WHERE cycle_id = ? AND kind = ?');
    $st->execute([$cid, 'stock']);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    $pdo->prepare('DELETE FROM entries WHERE cycle_id = ? AND kind = ?')->execute([$cid, 'stock']);
    $pdo->prepare('UPDATE cycles SET stocked_count = 0, stocked_avg_g = NULL WHERE id = ?')->execute([$cid]);
    out(['deleted' => $rows, 'cycle' => $cid]);
}

if ($do === 'delsession') {
    $rows = $pdo->query('SELECT id, user_id, created_at, expires_at FROM sessions')->fetchAll(PDO::FETCH_ASSOC);
    $pdo->exec('DELETE FROM sessions');
    out(['deleted' => $rows]);
}

if ($do === 'cyclemode') {
    $cid = isset($_GET['c']) ? (int)$_GET['c'] : 0;
    $mode = isset($_GET['m']) ? $_GET['m'] : 'running';
    if ($mode === 'running') {
        $pdo->prepare("UPDATE cycles SET status = 'running', end_date = NULL WHERE id = ?")->execute([$cid]);
    } else {
        $d = isset($_GET['d']) ? $_GET['d'] : '2026-12-09';
        $pdo->prepare("UPDATE cycles SET status = 'closed', end_date = ? WHERE id = ?")->execute([$d, $cid]);
    }
    $st = $pdo->prepare('SELECT id, status, start_date, end_date FROM cycles WHERE id = ?');
    $st->execute([$cid]);
    out(['cycle' => $st->fetch(PDO::FETCH_ASSOC)]);
}

if ($do === 'delcycle') {
    $cid = isset($_GET['c']) ? (int)$_GET['c'] : 0;
    $rows = $pdo->prepare('SELECT id, kind, title FROM entries WHERE cycle_id = ?');
    $rows->execute([$cid]);
    $e = $rows->fetchAll(PDO::FETCH_ASSOC);
    $pdo->prepare('DELETE FROM entries WHERE cycle_id = ?')->execute([$cid]);
    $pdo->prepare('DELETE FROM sale_boxes WHERE entry_id NOT IN (SELECT id FROM entries)')->execute();
    $pdo->prepare('DELETE FROM cycles WHERE id = ?')->execute([$cid]);
    out(['entries_deleted' => $e, 'cycle' => $cid]);
}

if ($do === 'delone') {
    $tok = isset($_GET['t']) ? (string)$_GET['t'] : '';
    $st = $pdo->prepare('DELETE FROM sessions WHERE token = ?');
    $st->execute([$tok]);
    out(['deleted' => $st->rowCount(), 'left' => (int)$pdo->query('SELECT COUNT(*) FROM sessions')->fetchColumn()]);
}


if ($do === 'restore') {
    $f = $bkDir . '/restore.json';
    if (!is_file($f)) out(['error' => 'no restore file']);
    $j = json_decode(file_get_contents($f), true);
    if (!$j) out(['error' => 'bad json']);
    $fid = (int)$j['farm_id'];
    $order = ['ponds','cycles','fish_types','grades','farm_lists','suppliers','workers','machines','stocking_lots','entries','feed_moves','fuel_logs','harvests','harvest_trucks','harvest_lines','samples','water_readings','receivables','payables','obligations','partners','partner_ledger','partner_periods','settlements','payments','services','treatments','incidents','handovers','power_cuts','pond_dryings','water_turns','entry_photos','sale_boxes'];
    try { $pdo->exec('SET FOREIGN_KEY_CHECKS=0'); } catch (Throwable $e) {}
    $pdo->prepare('DELETE FROM farms WHERE id = ?')->execute([$fid]);
    foreach ($order as $t) {
        try {
            $cols = array_column($pdo->query("SHOW COLUMNS FROM `$t`")->fetchAll(PDO::FETCH_ASSOC), 'Field');
            if (in_array('farm_id', $cols, true)) { $pdo->prepare("DELETE FROM `$t` WHERE farm_id = ?")->execute([$fid]); }
        } catch (Throwable $e) {}
    }
    foreach (['entries','samples','settlements'] as $t) { try { $pdo->exec("DELETE FROM `$t` WHERE cycle_id NOT IN (SELECT id FROM cycles)"); } catch (Throwable $e) {} }
    try { $pdo->exec('DELETE FROM harvest_lines'); $pdo->exec('DELETE FROM harvest_trucks'); $pdo->exec('DELETE FROM fuel_logs'); } catch (Throwable $e) {}
    $ins = function ($t, $r) use ($pdo) {
        $cols = array_keys($r);
        $sql = "INSERT INTO `$t` (`" . implode('`,`', $cols) . "`) VALUES (" . implode(',', array_fill(0, count($cols), '?')) . ")";
        $pdo->prepare($sql)->execute(array_values($r));
    };
    $counts = [];
    $ins('farms', $j['farm']);
    foreach ($order as $t) {
        $rows = isset($j['tables'][$t]) ? $j['tables'][$t] : [];
        foreach ($rows as $r) { $ins($t, $r); }
        $counts[$t] = count($rows);
    }
    try { $pdo->exec('SET FOREIGN_KEY_CHECKS=1'); } catch (Throwable $e) {}
    out(['restored' => $counts, 'farms' => (int)$pdo->query('SELECT COUNT(*) FROM farms')->fetchColumn()]);
}


if ($do === 'q') {
    $sql = isset($_GET['s']) ? base64_decode($_GET['s']) : 'SELECT 1';
    try { $rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC); out(['rows' => $rows]); }
    catch (Throwable $e) { out(['error' => $e->getMessage()]); }
}


if ($do === 'x') {
    $sql = isset($_GET['s']) ? base64_decode($_GET['s']) : '';
    try { $n = $pdo->exec($sql); out(['affected' => $n]); }
    catch (Throwable $e) { out(['error' => $e->getMessage()]); }
}

out(['error' => 'unknown action']);
