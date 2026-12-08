<?php
require_once __DIR__ . '/db.php';

function ff_now(): string { return gmdate('c'); }

function ff_json($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function ff_fail(string $message, int $code = 400): void {
    ff_json(['error' => $message], $code);
}

function ff_body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) return [];
    $data = json_decode($raw, true);
    if (!is_array($data)) ff_fail('البيانات مش مقروءة، جرّب تاني', 400);
    return $data;
}

function ff_token_from_request(): ?string {
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (stripos($h, 'Bearer ') === 0) return trim(substr($h, 7));
    return $_COOKIE['ff_token'] ?? null;
}

function ff_current_user(): ?array {
    $token = ff_token_from_request();
    if (!$token) return null;
    $pdo = ff_db();
    $st = $pdo->prepare('SELECT u.id, u.username, u.display_name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?');
    $st->execute([$token, ff_now()]);
    $u = $st->fetch(PDO::FETCH_ASSOC);
    return $u ?: null;
}

// صاحب الحساب اللي بيكتب دلوقتي، واسمه عشان يتكتب جنب اللي سجّله
function ff_uid(): ?int {
    $u = ff_current_user();
    return $u ? (int)$u['id'] : null;
}

function ff_user_names(PDO $pdo): array {
    $out = [];
    foreach ($pdo->query('SELECT id, display_name, username FROM users')->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $out[(int)$r['id']] = $r['display_name'] !== '' ? $r['display_name'] : $r['username'];
    }
    return $out;
}

function ff_require_user(): array {
    $u = ff_current_user();
    if (!$u) ff_fail('unauthorized', 401);
    return $u;
}

// ---- money maths: the single place a cycle's numbers are computed -------------
function ff_totals(array $cycle, array $entries): array {
    $cost = 0.0; $revenue = 0.0; $kgSold = 0.0; $kgFeed = 0.0;
    $died = 0; $soldCount = 0; $disaster = 0.0; $owedToYou = 0.0; $owedByYou = 0.0;
    $workerShare = 0.0;
    $commSelf = 0.0;
    $commOther = 0.0;
    $byCat = [];
    foreach ($entries as $e) {
        $amount = (float)$e['amount'];
        $kind = $e['kind'];
        if ($kind === 'sale') {
            $revenue += $amount;
            $kgSold += (float)($e['kg'] ?? 0);
            $soldCount += (int)($e['fish_count'] ?? 0);
            if (!empty($e['credit'])) $owedToYou += $amount;
            // نصيب العامل: البيع بيفضل بمبلغه الحقيقي، ونصيب العامل يتحسب مصروف
            // في سطر لوحده، فما يتعدّش مرتين وما يقلبش سعر الكيلو اللي اتباع بيه.
            // العمولة: مبلغ على البيعة. لو واخدها غيرك تتحسب مصروف على الدورة،
            // ولو واخدها إنت تتحسب لك إنت ومش تتخصم من ربح الدورة.
            $comm = (float)($e['commission'] ?? 0);
            if ($comm > 0) {
                $to = trim((string)($e['commission_to'] ?? ''));
                if ($to === '') {
                    $commSelf += $comm;
                } else {
                    // فوق السعر: المشتري بيدفعها للي واخدها، فمش مصروف على الدورة
                    // ومش بتقلل الربح ومش بترفع تكلفة الكيلو. بتتسجل للمعلومية بس.
                    $commOther += $comm;
                }
            }
            $pct = (float)($e['worker_pct'] ?? 0);
            if ($pct > 0) {
                $share = round($amount * $pct / 100, 2);
                $workerShare += $share;
                $cost += $share;
                $byCat['نصيب عامل'] = ($byCat['نصيب عامل'] ?? 0) + $share;
            }
        } elseif ($kind === 'death') {
            // نافق يومي بعدد بس: مفيش فلوس، ومش بيتحسب في بنود التكلفة
            $died += (int)($e['fish_count'] ?? 0);
        } else {
            $transport = (float)($e['transport'] ?? 0);
            $cost += $amount + $transport;
            if ($kind === 'feed') $kgFeed += (float)($e['kg'] ?? 0);
            if ($kind === 'loss') {
                $died += (int)($e['fish_count'] ?? 0);
                $disaster += $amount;
            }
            if (!empty($e['credit'])) $owedByYou += $amount + $transport;
            $cat = $e['category'] !== '' ? $e['category'] : 'مصروف';
            $byCat[$cat] = ($byCat[$cat] ?? 0) + $amount;
            // تكلفة النقلة تبان في سطر لوحدها، مش مدفونة في سعر البضاعة
            if ($transport > 0) $byCat['نقل'] = ($byCat['نقل'] ?? 0) + $transport;
        }
    }
    $avgW = (float)($cycle['last_sample_weight_g'] ?? 0);
    $inPondCount = max(0, (int)$cycle['stocked_count'] - $died - $soldCount);
    // عدد اللي في الحوض أصلاً مستبعد منه المبيع، فما ينفعش نطرح وزن المبيع تاني.
    // الدورة المقفولة مفيش فيها سمك في الحوض خلاص.
    $closedCycle = ($cycle['status'] ?? 'running') === 'closed';
    // لو مفيش تسكين ولا وزن عينة، الرقم ده مش معروف مش صفر
    $inPondKnown = $closedCycle ? true : ((int)$cycle['stocked_count'] > 0 && $avgW > 0);
    $inPondKg = $closedCycle ? 0 : ($inPondKnown ? max(0, (int)round($inPondCount * $avgW / 1000)) : null);
    // معامل التحويل: العلف على النمو (المبيع + اللي في الحوض - وزن الإصبعية وقت التسكين)
    $stockedKg = ((float)($cycle['stocked_avg_g'] ?? 0) * (int)$cycle['stocked_count']) / 1000;
    $gainKg = $inPondKg === null ? null : round($kgSold + $inPondKg - $stockedKg, 2);
    // عمولته هو دخل تاني: بيدخل الربح، ومش جزء من إيراد البيع (ما يتعدش مرتين)
    $otherIncome = $commSelf;
    $profit = $revenue + $otherIncome - $cost;
    arsort($byCat);
    $cats = [];
    foreach ($byCat as $k => $v) $cats[] = ['category' => $k, 'amount' => round($v, 2)];

    return [
        'cost' => round($cost, 2),
        'revenue' => round($revenue, 2),
        'profit' => round($profit, 2),
        'otherIncome' => round($otherIncome, 2),
        'kgSold' => round($kgSold, 2),
        'kgFeed' => round($kgFeed, 2),
        // A ratio with nothing underneath it is unknown, never zero: a zero reads
        // as "the fish cost nothing". Sold kg first, then what is still in the pond.
        'costPerKgSold' => $kgSold > 0 ? round($cost / $kgSold, 2) : null,
        'costPerKgPond' => $inPondKg > 0 ? round($cost / $inPondKg, 2) : null,
        'costPerKg' => $kgSold > 0 ? round($cost / $kgSold, 2) : ($inPondKg > 0 ? round($cost / $inPondKg, 2) : null),
        'costPerKgBasis' => $kgSold > 0 ? 'sold' : ($inPondKg > 0 ? 'pond' : null),
        'avgPrice' => $kgSold > 0 ? round($revenue / $kgSold, 2) : null,
        'profitPerKg' => $kgSold > 0 ? round($profit / $kgSold, 2) : null,
        'fcr' => $gainKg > 0 ? round($kgFeed / $gainKg, 2) : null,
        'fcrBasis' => $gainKg > 0 ? 'نمو' : null,
        'gainKg' => $gainKg > 0 ? $gainKg : null,
        'stockedKg' => round($stockedKg, 2),
        'diedCount' => $died,
        'disasterCost' => round($disaster, 2),
        'inPondCount' => $inPondCount,
        'inPondKg' => $inPondKg,
        'inPondKgKnown' => $inPondKnown,
        'owedToYou' => round($owedToYou, 2),
        'owedByYou' => round($owedByYou, 2),
        'workerShare' => round($workerShare, 2),
        'commissionSelf' => round($commSelf, 2),
        'commissionOther' => round($commOther, 2),
        'byCategory' => $cats,
    ];
}

function ff_cycle_payload(array $cycle): array {
    $pdo = ff_db();
    $st = $pdo->prepare('SELECT * FROM entries WHERE cycle_id = ? ORDER BY entry_date ASC, id ASC');
    $st->execute([$cycle['id']]);
    $entries = $st->fetchAll(PDO::FETCH_ASSOC);
    // مين سجّل كل حركة: الأسماء بتتقرا مرة واحدة وبتتحط على كل سطر
    $names = ff_user_names($pdo);
    // كل بيعة عليها عامل: نصيبه ونصيب صاحب المزرعة بيتحسبوا مع بعض عشان الشاشة تعرضهم
    foreach ($entries as &$e) {
        $e['author'] = !empty($e['user_id']) ? ($names[(int)$e['user_id']] ?? null) : null;
        $pct = (float)($e['worker_pct'] ?? 0);
        if ($e['kind'] === 'sale' && $pct > 0) {
            $e['workerShare'] = round((float)$e['amount'] * $pct / 100, 2);
            $e['ownerNet'] = round((float)$e['amount'] - $e['workerShare'], 2);
        }
    }
    unset($e);
    // صور الحركات: استعلام واحد لكل الحركات، والصور بترجع مع السطر
    $ids = array_map(function ($x) { return (int)$x['id']; }, $entries);
    $byEntry = [];
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $ps = $pdo->prepare("SELECT id, entry_id, filename, thumb, mime, bytes FROM entry_photos WHERE entry_id IN ($in) ORDER BY id ASC");
        $ps->execute($ids);
        foreach ($ps->fetchAll(PDO::FETCH_ASSOC) as $ph) {
            $byEntry[(int)$ph['entry_id']][] = [
                'id' => (int)$ph['id'],
                'url' => '/uploads/' . $ph['filename'],
                'thumb' => $ph['thumb'] ? '/uploads/' . $ph['thumb'] : null,
                'mime' => $ph['mime'],
                'bytes' => (int)$ph['bytes'],
            ];
        }
    }
    foreach ($entries as &$e2) { $e2['photos'] = $byEntry[(int)$e2['id']] ?? []; }
    unset($e2);
    // أوزان البوكسات: كل بيعة بوكساتها بترجع مع السطر، عشان إذن التسليم يطبع منها
    $boxesBy = [];
    if ($ids) {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $bs = $pdo->prepare("SELECT id, entry_id, seq, gross_kg, tare_kg, net_kg FROM sale_boxes WHERE entry_id IN ($in) ORDER BY entry_id ASC, seq ASC");
        $bs->execute($ids);
        foreach ($bs->fetchAll(PDO::FETCH_ASSOC) as $bx) {
            $boxesBy[(int)$bx['entry_id']][] = [
                'id' => (int)$bx['id'],
                'seq' => (int)$bx['seq'],
                'gross' => round((float)$bx['gross_kg'], 2),
                'tare' => round((float)$bx['tare_kg'], 2),
                'net' => round((float)$bx['net_kg'], 2),
            ];
        }
    }
    foreach ($entries as &$e3) { $e3['boxes'] = $boxesBy[(int)$e3['id']] ?? []; }
    unset($e3);
    // الحركة الآجل بقت بتعمل حساب مفتوح: بنقول فاضل منه كام، عشان الأوراق والسجل
    // ما يكدبوش بعد ما يتحصّل جزء من الحساب.
    $debtIds = ['receivables' => [], 'payables' => []];
    foreach ($entries as $e5) {
        if (!empty($e5['receivable_id'])) $debtIds['receivables'][(int)$e5['receivable_id']] = true;
        if (!empty($e5['payable_id'])) $debtIds['payables'][(int)$e5['payable_id']] = true;
    }
    $debt = [];
    foreach ($debtIds as $tbl => $idsSet) {
        if (!$idsSet) continue;
        $in = implode(',', array_fill(0, count($idsSet), '?'));
        $ds = $pdo->prepare("SELECT id, amount, paid_amount FROM $tbl WHERE id IN ($in)");
        $ds->execute(array_keys($idsSet));
        foreach ($ds->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $debt[(int)$r['id']] = [
                'kind' => $tbl === 'receivables' ? 'receivable' : 'payable',
                'total' => round((float)$r['amount'], 2),
                'left' => round((float)$r['amount'] - (float)$r['paid_amount'], 2),
            ];
        }
    }
    foreach ($entries as &$e6) {
        $did = !empty($e6['receivable_id']) ? (int)$e6['receivable_id'] : (!empty($e6['payable_id']) ? (int)$e6['payable_id'] : 0);
        if (!$did || !isset($debt[$did])) continue;
        $e6['debtKind'] = $debt[$did]['kind'];
        $e6['debtTotal'] = $debt[$did]['total'];
        $e6['debtLeft'] = $debt[$did]['left'];
    }
    unset($e6);
    // عينات الوزن: تاريخ النمو، ومتوسط الوزن اللي الحركة الأخيرة بنت عليه
    $ss = $pdo->prepare('SELECT * FROM samples WHERE cycle_id = ? ORDER BY sample_date ASC, id ASC');
    $ss->execute([$cycle['id']]);
    $samples = [];
    foreach ($ss->fetchAll(PDO::FETCH_ASSOC) as $smp) {
        $samples[] = [
            'id' => (int)$smp['id'],
            'date' => $smp['sample_date'],
            'avgG' => round((float)$smp['avg_g'], 1),
            'fishCount' => (int)$smp['fish_count'],
            'note' => $smp['note'],
        ];
    }
    return ['cycle' => $cycle, 'entries' => $entries, 'samples' => $samples, 'totals' => ff_totals($cycle, $entries)];
}
