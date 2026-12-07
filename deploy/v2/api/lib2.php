<?php
// Additions for the full system: machines and diesel, incidents, receivables and payables,
// break-even, partner settlement. The cycle arithmetic stays in lib.php::ff_totals().
require_once __DIR__ . '/lib.php';

function ff_farm_id(PDO $pdo): int {
    $f = $pdo->query('SELECT id FROM farms ORDER BY id LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    return $f ? (int)$f['id'] : 0;
}

function ff_days_left(?string $date): ?int {
    if (!$date) return null;
    $d = strtotime($date . ' 00:00:00');
    if ($d === false) return null;
    return (int)floor(($d - strtotime(date('Y-m-d') . ' 00:00:00')) / 86400);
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
function ff_break_even(array $totals): array {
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
    $varPerKg = $kg > 0 ? $variable / $kg : null;
    $margin = ($price !== null && $varPerKg !== null) ? $price - $varPerKg : null;
    $beKg = ($margin !== null && $margin > 0) ? $fixed / $margin : null;
    $scenarios = [];
    if ($price !== null && $costPerKg !== null) {
        foreach ([$price - 5, $price, $price + 5] as $p) {
            $scenarios[] = ['price' => round($p, 1), 'profit' => round(($p - $costPerKg) * $kg, 0)];
        }
    }
    $target = 20000;
    return [
        'costPerKg' => $costPerKg !== null ? round($costPerKg, 2) : null,
        'price' => $price !== null ? round($price, 2) : null,
        'kgSold' => round($kg, 0),
        'cost' => round($cost, 2),
        'fixed' => round($fixed, 2),
        'variable' => round($variable, 2),
        'breakEvenKg' => $beKg !== null ? round($beKg, 0) : null,
        'marginPerKg' => $margin !== null ? round($margin, 2) : null,
        'scenarios' => $scenarios,
        'forTarget' => ['target' => $target, 'price' => $costPerKg !== null ? round($costPerKg + $target / $kg, 1) : null],
    ];
}

function ff_partner(PDO $pdo, int $farmId, ?array $closed): ?array {
    $st = $pdo->prepare('SELECT * FROM partners WHERE farm_id = ? ORDER BY id LIMIT 1');
    $st->execute([$farmId]);
    $p = $st->fetch(PDO::FETCH_ASSOC);
    if (!$p) return null;
    $profit = $closed ? (float)$closed['totals']['profit'] : 0.0;
    $advances = 0.0;
    if ($closed) {
        $st = $pdo->prepare('SELECT COALESCE(SUM(advances),0) AS a FROM settlements WHERE partner_id = ? AND cycle_id = ?');
        $st->execute([$p['id'], $closed['cycle']['id']]);
        $advances = (float)($st->fetch(PDO::FETCH_ASSOC)['a'] ?? 0);
    }
    $share = (float)$p['share_pct'];
    $his = round($profit * $share / 100, 2);
    return [
        'id' => (int)$p['id'],
        'name' => $p['name'],
        'share' => $share,
        'profit' => round($profit, 2),
        'his' => $his,
        'mine' => round($profit - $his, 2),
        'advances' => round($advances, 2),
        'settle' => round($his - $advances, 2),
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
            'amount' => round((float)$r['amount'] - (float)$r['paid_amount'], 2),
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
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $i) {
        $out[] = [
            'id' => (int)$i['id'],
            'date' => $i['entry_date'],
            'title' => $i['title'],
            'cause' => $i['kind'],
            'value' => round((float)$i['value'], 2),
            'detail' => $i['detail'],
        ];
    }
    return $out;
}

// Everything the app needs on top of farm/ponds/cycles/obligations.
function ff_extra(PDO $pdo, int $farmId, ?array $closed): array {
    $machines = ff_machines($pdo, $farmId);
    return [
        'machines' => $machines,
        'incidents' => ff_incidents($pdo, $farmId),
        'receivables' => ff_dues($pdo, $farmId, 'receivables'),
        'payables' => ff_dues($pdo, $farmId, 'payables'),
        'breakEven' => $closed ? ff_break_even($closed['totals']) : null,
        'partner' => ff_partner($pdo, $farmId, $closed),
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
