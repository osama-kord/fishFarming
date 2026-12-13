<?php
require_once __DIR__ . '/db.php';

function ff_now(): string { return gmdate('c'); }

// تاريخ اليوم بتوقيت المزرعة (مصر)، مش توقيت السيرفر: السيرفر UTC فبعد ١٠ مساءً
// كان بيدّي تاريخ أمس، والدورة تقفل بتاريخ قبل حركاتها.
function ff_today(): string {
    $tz = getenv('FF_TZ') ?: 'Africa/Cairo';
    try { $d = new DateTime('now', new DateTimeZone($tz)); } catch (Exception $e) { return date('Y-m-d'); }
    return $d->format('Y-m-d');
}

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
// تكلفة كيلو العلف من المخزن: مجموع المشتريات لحد تاريخ معيّن ÷ كيلوها
function ff_feed_rate(PDO $pdo, int $farmId, string $until): float {
    $b = $pdo->prepare('SELECT COALESCE(SUM(kg),0) AS in_kg, COALESCE(SUM(price),0) AS in_cost FROM feed_moves WHERE farm_id = ? AND kind = \'in\' AND move_date <= ?');
    $b->execute([$farmId, $until]);
    $row = $b->fetch(PDO::FETCH_ASSOC) ?: ['in_kg' => 0, 'in_cost' => 0];
    $kg = (float)$row['in_kg'];
    return $kg > 0 ? ((float)$row['in_cost'] / $kg) : 0.0;
}

// نفس الحساب بس لكل نوع علف لوحده: السبلة أرخص من العلف المصنّع بكتير،
// فمتوسط واحد للاتنين بيحمّل الدورة تكلفة مش حقيقية.
function ff_feed_rates(PDO $pdo, int $farmId, string $until): array {
    $b = $pdo->prepare("SELECT COALESCE(NULLIF(feed_kind, ''), 'feed') AS fk, COALESCE(SUM(kg),0) AS in_kg, COALESCE(SUM(price),0) AS in_cost
        FROM feed_moves WHERE farm_id = ? AND kind = 'in' AND move_date <= ? GROUP BY fk");
    $b->execute([$farmId, $until]);
    $out = ['feed' => 0.0, 'sabla' => 0.0, 'kona' => 0.0];
    foreach ($b->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $fk = in_array($r['fk'], ['sabla', 'kona'], true) ? $r['fk'] : 'feed';
        $kg = (float)$r['in_kg'];
        $out[$fk] = $kg > 0 ? round((float)$r['in_cost'] / $kg, 6) : 0.0;
    }
    return $out;
}

// اللي المزرعة دفعته وهي شغالة على الدورة، ومالوش حركة جوه الدورة نفسها:
// علف خرج من المخزن، سولار، وإيجار الأرض. من غيرهم الربح بيطلع أعلى من الحقيقة.
// المشترك (المخزن والإيجار) بيتحسب بس لما يبقى فيه دورة واحدة بتغطي المدة،
// عشان ما نوزّعش فلوسه على دورة غلط. السولار المربوط بحوض بيتحسب لحوضه دايماً.
// مصاريف تجهيز الحوض اللي بتتحمل الدورة: بعد آخر دورة قفلت على الحوض، وقبل بداية الدورة دي.
// بالتاريخ مش بالربط، عشان ما يحتاجش خطوة زيادة من الفلاح وقت التسكين.
function ff_prep_cost(PDO $pdo, int $farmId, int $pondId, string $start, int $cycleId = 0): array {
    $out = ['cost' => 0.0, 'parts' => []];
    if ($cycleId <= 0) return $out;
    $take = function (string $table, string $dateCol, string $label) use ($pdo, $cycleId, &$out) {
        $st = $pdo->prepare("SELECT $dateCol AS d, cost FROM $table WHERE cycle_id = ?");
        $st->execute([$cycleId]);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $c = (float)$r['cost'];
            if ($c <= 0) continue;
            $out['cost'] += $c;
            $out['parts'][] = $label . ' ' . $r['d'];
        }
    };
    $take('pond_dryings', 'from_date', 'تجفيف');
    $take('pond_fills', 'fill_date', 'تعبئة مية');
    $out['cost'] = round($out['cost'], 2);
    return $out;
}

function ff_cycle_extras(array $cycle): array {
    $pdo = ff_db();
    $farmId = (int)$cycle['farm_id'];
    $pondId = (int)($cycle['pond_id'] ?? 0);
    $start = (string)($cycle['start_date'] ?? '');
    $closed = ($cycle['status'] ?? '') === 'closed';
    $end = $closed && !empty($cycle['end_date']) ? (string)$cycle['end_date'] : ff_today();
    if ($start === '' || $end < $start) return [];
    $q = $pdo->prepare('SELECT COUNT(*) FROM cycles WHERE farm_id = ? AND start_date <= ? AND (end_date IS NULL OR end_date = \'\' OR end_date >= ?)');
    $q->execute([$farmId, $end, $start]);
    $shared = (int)$q->fetchColumn() <= 1;

    // تجهيز الحوض قبل الدورة: التجفيف والجير وتعبئة المية بيحصلوا والحوض فاضي،
    // وكانوا بيتكتبوا في مكان وما بيتحملوش على أي دورة. بيتحملوا الدورة اللي بعدهم.
    $prep = ff_prep_cost($pdo, $farmId, $pondId, $start, (int)($cycle['id'] ?? 0));
    $out = ['feedKg' => 0.0, 'feedCost' => 0.0, 'diesel' => 0.0, 'rent' => 0.0, 'shared' => $shared,
        'prep' => $prep['cost'], 'prepParts' => $prep['parts']];

    // علف المخزن: الكيلو اللي الأحواض أكلته في الدورة (حركات العلف اليومية) × تكلفة الكيلو من المشتريات
    $f = $pdo->prepare("SELECT COALESCE(NULLIF(feed_kind, ''), 'feed') AS fk, COALESCE(SUM(kg),0) AS kg
        FROM entries WHERE cycle_id = ? AND kind = 'feed' AND kg > 0 GROUP BY fk");
    $f->execute([(int)$cycle['id']]);
    $eatenByKind = ['feed' => 0.0, 'sabla' => 0.0, 'kona' => 0.0];
    foreach ($f->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $fk = in_array($r['fk'], ['sabla', 'kona'], true) ? $r['fk'] : 'feed';
        $eatenByKind[$fk] += (float)$r['kg'];
    }
    $rates = ff_feed_rates($pdo, $farmId, $end);
    $pricedKg = 0.0; $pricedCost = 0.0; $unpricedKg = 0.0;
    // تفصيل الأكل على النوعين: السبلة هي الأساس والعلف المصنّع دعم،
    // والمزارع عايز يعرف كل واحد كلف كام من غير ما يدوّر.
    $feedByKind = ['feed' => ['kg' => 0.0, 'cost' => 0.0], 'sabla' => ['kg' => 0.0, 'cost' => 0.0]];
    foreach ($eatenByKind as $fk => $kg) {
        if ($kg <= 0) continue;
        $rate = (float)($rates[$fk] ?? 0);
        $feedByKind[$fk]['kg'] = round($kg, 1);
        if ($rate > 0) { $pricedKg += $kg; $pricedCost += $kg * $rate; $feedByKind[$fk]['cost'] = round($kg * $rate, 2); }
        else { $unpricedKg += $kg; }
    }
    $out['feedByKind'] = $feedByKind;
    if ($pricedKg > 0) {
        $out['feedKg'] = round($pricedKg, 1);
        $out['feedCost'] = round($pricedCost, 2);
    }
    // كيلو اتاكل من نوع مفيش له سعر مسجل: بيتقال إنه من غير سعر بدل ما يتحسب صفر
    $out['feedUnpricedKg'] = round($unpricedKg, 1);
    $out['feedEatenKg'] = round($eatenByKind['feed'] + $eatenByKind['sabla'], 1);

    // السولار: الموتور المربوط بالحوض بتاع الدورة، والموتور الحر (على المزرعة) وقت ما الدورة لوحدها شغالة
    $d = $pdo->prepare('SELECT COALESCE(SUM(f.amount),0) FROM fuel_logs f JOIN machines m ON m.id = f.machine_id WHERE m.farm_id = ? AND f.entry_date BETWEEN ? AND ? AND (m.pond_id = ? OR (? = 1 AND m.pond_id IS NULL))');
    $d->execute([$farmId, $start, $end, $pondId, $shared ? 1 : 0]);
    $out['diesel'] = round((float)$d->fetchColumn(), 2);

    // الإيجار: اللي اتدفع فعلًا في المدة على مستحق الأرض (زي «إيجار الأرض»)
    if ($shared) {
        $o = $pdo->prepare('SELECT COALESCE(SUM(p.amount),0) FROM payments p JOIN obligations o ON o.id = p.obligation_id WHERE p.farm_id = ? AND (o.kind = \'land\' OR o.title LIKE \'%إيجار%\') AND p.paid_on BETWEEN ? AND ?');
        $o->execute([$farmId, $start, $end]);
        $out['rent'] = round((float)$o->fetchColumn(), 2);
    }
    return $out;
}

function ff_totals(array $cycle, array $entries, array $extras = []): array {
    $cost = 0.0; $revenue = 0.0; $kgSold = 0.0; $kgFeed = 0.0;
    $died = 0; $soldCount = 0; $disaster = 0.0; $owedToYou = 0.0; $owedByYou = 0.0;
    $workerShare = 0.0;
    $commSelf = 0.0;
    $commOther = 0.0;
    $byCat = [];
    // آخر بيعة مسجّلة على الدورة: سعر الكيلو وتاريخها، وبيتستخدم في هامش الأمان
    $lastSale = null;
    // تكلفة الزريعة وعدد البيعات: الاتنين دول بيدخلوا في فحص اكتمال تكلفة الدورة
    $stockCost = 0.0;
    $saleCount = 0;
    // العلف اللي اتشرى على الدورة نفسها (بكيلو وفلوس) عشان سيناريو سعر الطن
    $feedBuyKg = 0.0;
    $feedBuyCost = 0.0;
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
            $saleCount++;
            $kgSale = (float)($e['kg'] ?? 0);
            if ($kgSale > 0 && $amount > 0) {
                $dSale = (string)($e['entry_date'] ?? '');
                if ($lastSale === null || $dSale >= $lastSale['date']) {
                    $lastSale = ['date' => $dSale, 'price' => round($amount / $kgSale, 2), 'kg' => round($kgSale, 2)];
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
            if ($kind === 'feed') {
                $kgF = (float)($e['kg'] ?? 0);
                $kgFeed += $kgF;
                // النقلة جزء من اللي ادفع في العلف، فبتتحسب في سعر الكيلو الحقيقي.
                // والدفتر بيكتب «علف» والمبلغ من غير وزن: الفلوس بتتحسب علف برضه،
                // والكيلو ما بيتزودش لأنه مش معروف — الفلوس متسجلة، والوزن لأ.
                if ($amount > 0) {
                    $feedBuyCost += $amount + $transport;
                    if ($kgF > 0) $feedBuyKg += $kgF;
                }
            }
            if ($kind === 'stock') $stockCost += $amount + $transport;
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
    // الحاجات اللي المزرعة دفعتها للدورة وهي برّه الحركات، وبتتضاف للتكلفة بس لما تكون معروفة
    $feedStoreKg = (float)($extras['feedKg'] ?? 0);
    $feedStoreCost = (float)($extras['feedCost'] ?? 0);
    $dieselCost = (float)($extras['diesel'] ?? 0);
    $rentCost = (float)($extras['rent'] ?? 0);
    $catNote = [];
    if ($feedStoreCost > 0) {
        $cost += $feedStoreCost;
        $byCat['علف من المخزن'] = ($byCat['علف من المخزن'] ?? 0) + $feedStoreCost;
        $note = rtrim(rtrim(number_format($feedStoreKg, 1, '.', ''), '0'), '.') . ' كجم';
        // لو الدورة أكلت من النوعين، التفصيل بيتكتب جنب السطر نفسه في التقفيل
        $bk = $extras['feedByKind'] ?? null;
        if (is_array($bk)) {
            $parts = [];
            foreach (['sabla' => 'سبلة', 'feed' => 'علف'] as $fk => $lbl) {
                $kgK = (float)($bk[$fk]['kg'] ?? 0);
                if ($kgK > 0) $parts[] = $lbl . ' ' . rtrim(rtrim(number_format($kgK, 1, '.', ''), '0'), '.') . ' كجم';
            }
            if (count($parts) > 1) $note .= ' (' . implode(' · ', $parts) . ')';
        }
        $catNote['علف من المخزن'] = $note;
    }
    if ($dieselCost > 0) {
        $cost += $dieselCost;
        $byCat['سولار'] = ($byCat['سولار'] ?? 0) + $dieselCost;
    }
    if ($rentCost > 0) {
        $cost += $rentCost;
        $byCat['إيجار'] = ($byCat['إيجار'] ?? 0) + $rentCost;
    }
    // تجهيز الحوض (تجفيف وجير وتعبئة) بيتحمل على الدورة اللي بعدها
    $prepCost = (float)($extras['prep'] ?? 0);
    if ($prepCost > 0) {
        $cost += $prepCost;
        $byCat['تجهيز الحوض'] = ($byCat['تجهيز الحوض'] ?? 0) + $prepCost;
    }
    $avgW = (float)($cycle['last_sample_weight_g'] ?? 0);
    // نقل السمك من حوض لحوض: اللي خرج بيقل من الحوض ده، واللي دخل بيزيد فيه.
    // ده مش بيع ولا نافق، فمفيش فلوس بتتحرك: التكلفة فضلت على الدورة اللي دفعت.
    $trOut = ['count' => 0, 'kg' => 0.0, 'cost' => 0.0];
    $trIn = ['count' => 0, 'kg' => 0.0, 'cost' => 0.0];
    if (!empty($cycle['id'])) {
        $trPdo = ff_db();
        $trSt = $trPdo->prepare("SELECT from_cycle_id, to_cycle_id, fish_count, kg, cost FROM pond_transfers WHERE from_cycle_id = ? OR to_cycle_id = ?");
        $trSt->execute([(int)$cycle['id'], (int)$cycle['id']]);
        foreach ($trSt->fetchAll(PDO::FETCH_ASSOC) as $tr) {
            if ((int)$tr['from_cycle_id'] === (int)$cycle['id']) {
                $trOut['count'] += (int)$tr['fish_count'];
                $trOut['kg'] += (float)($tr['kg'] ?? 0);
                $trOut['cost'] += (float)($tr['cost'] ?? 0);
            }
            if ((int)$tr['to_cycle_id'] === (int)$cycle['id']) {
                $trIn['count'] += (int)$tr['fish_count'];
                $trIn['kg'] += (float)($tr['kg'] ?? 0);
                $trIn['cost'] += (float)($tr['cost'] ?? 0);
            }
        }
    }
    // التكلفة بتمشي مع السمك: اللي خرج شال معاه تكلفته، واللي دخل جاب تكلفته معاه.
    // من غير كده الحوض التاني بيطلع سمك ببلاش والأول بيطلع خسران، والاتنين مش صح.
    $cost = max(0.0, $cost - (float)$trOut['cost'] + (float)$trIn['cost']);
    $inPondCount = max(0, (int)$cycle['stocked_count'] - $died - $soldCount - $trOut['count'] + $trIn['count']);
    // عدد اللي في الحوض أصلاً مستبعد منه المبيع، فما ينفعش نطرح وزن المبيع تاني.
    // الدورة المقفولة مفيش فيها سمك في الحوض خلاص.
    $closedCycle = ($cycle['status'] ?? 'running') === 'closed';
    // لو مفيش تسكين ولا وزن عينة، الرقم ده مش معروف مش صفر.
    // الدورة المقفولة كمان: بنحسب اللي فيها زي ما هو، لأن تكلفة الكيلو على الإنتاج
    // = اللي اتباع + اللي كان لسه في الحوض وقت القفل.
    $inPondKnown = (int)$cycle['stocked_count'] > 0 && $avgW > 0;
    // اللي دخل بالتنقيل جاي بوزنه هو، واللي فضل من الدورة بوزنها
    $inPondKg = $inPondKnown
        ? max(0, round((max(0, (int)$cycle['stocked_count'] - $died - $soldCount - $trOut['count']) * $avgW / 1000) + $trIn['kg'], 2))
        : ($trIn['kg'] > 0 ? round($trIn['kg'], 2) : null);
    // معامل التحويل: العلف على النمو (المبيع + اللي في الحوض - وزن الإصبعية وقت التسكين)
    $stockedKg = ((float)($cycle['stocked_avg_g'] ?? 0) * (int)$cycle['stocked_count']) / 1000;
    $gainKg = $inPondKg === null ? null : round($kgSold + $inPondKg - $stockedKg, 2);
    // قيمة النافق: السمكة اللي ماتت كان فيها فلوس اتصلت في الدورة (زريعة وعلف)،
    // فبتتقوّم بتكلفة الكيلو اللي الدورة وصلت له، وتتعرض كخسارة لوحدها.
    // الوزن من الحركة لو مكتوب، وإلا من عدد السمك × متوسط آخر عينة.
    // من غير عدد ولا وزن ولا عينة، الرقم مش معروف — وبنقول كده بدل ما نحسبه صفر.
    $deathKg = 0.0;
    $deathKnown = true;
    foreach ($entries as $e) {
        if (($e['kind'] ?? '') !== 'death') continue;
        $kgD = (float)($e['kg'] ?? 0);
        if ($kgD <= 0) {
            $cnt = (int)($e['fish_count'] ?? 0);
            if ($cnt > 0 && $avgW > 0) $kgD = $cnt * $avgW / 1000;
            elseif ($cnt > 0) $deathKnown = false;
        }
        $deathKg += $kgD;
    }
    // الإنتاج = اللي اتباع + اللي لسه في الحوض + اللي اتنقل لحوض تاني (الفلوس اتصرفت عليه هنا)
    $producedKg = $kgSold + ($inPondKg === null ? 0 : (float)$inPondKg) + (float)$trOut['kg'];
    // الفلوس اللي في السمكة الميتة متسجلة أصلاً في الزريعة والعلف، فما تتحملش تاني
    // على التكلفة: بتتحسب لوحدها كقيمة خسارة، والربح والتعادل ما يتأثروش بيها.
    // من غير كيلو إنتاج يتقسم عليه (دورة مقفولة من غير بيع، أو عينة وزن ناقصة)
    // القيمة مش معروفة — والرقم المجهول ما يتقريش صفر.
    $deathValue = 0.0;
    if ($deathKg > 0) {
        $deathValue = ($deathKnown && $producedKg > 0 && $cost > 0)
            ? round($deathKg * ($cost / $producedKg), 2)
            : null;
    }

    // عمولته هو دخل تاني: بيدخل الربح، ومش جزء من إيراد البيع (ما يتعدش مرتين)
    $otherIncome = $commSelf;
    $profit = $revenue + $otherIncome - $cost;
    arsort($byCat);
    $cats = [];
    foreach ($byCat as $k => $v) {
        if (round($v, 2) <= 0) continue; // بند بصفر مش تكلفة، ومكانه مش في الشاشة
        $row = ['category' => $k, 'amount' => round($v, 2)];
        if (isset($catNote[$k])) $row['note'] = $catNote[$k];
        $cats[] = $row;
    }

    // اكتمال التكلفة: زريعة بفلوس + علف مغطّي الدورة + بيعة واحدة على الأقل.
    // من غير كده التعادل والهامش بيطلعوا متفائلين، فبيتقفلوا على الشاشة.
    // معيار العلف مش رقم مخترع: معامل تحويل أقل من ١ معناه إن العلف المسجّل
    // أقل من النمو نفسه، يعني في علف الدورة أكلته ومحدش سجّله.
    $feedCostAll = $feedBuyCost + $feedStoreCost;
    $fcrVal = $gainKg > 0 ? round($kgFeed / $gainKg, 2) : null;
    $missing = [];
    if ($stockCost <= 0) $missing[] = ['key' => 'fry', 'label' => 'تكلفة الزريعة'];
    if ($feedCostAll <= 0) $missing[] = ['key' => 'feed', 'label' => 'تكلفة العلف'];
    elseif ($fcrVal !== null && $fcrVal < 1) $missing[] = ['key' => 'feed_short', 'label' => 'العلف المسجّل أقل من اللي الدورة أكلته'];
    if ($saleCount === 0) $missing[] = ['key' => 'sale', 'label' => 'بيعة واحدة على الأقل'];

    return [
        'cost' => round($cost, 2),
        'revenue' => round($revenue, 2),
        'profit' => round($profit, 2),
        'otherIncome' => round($otherIncome, 2),
        'kgSold' => round($kgSold, 2),
        'kgFeed' => round($kgFeed, 2),
        // A ratio with nothing underneath it is unknown, never zero: a zero reads
        // as "the fish cost nothing". Sold kg first, then what is still in the pond.
        // دورة لسه مفيش عليها مصروف: تكلفة الكيلو مش صفر، دي «لسه مفيش مصروف».
        // الصفر بيقرا «الكيلو ببلاش»، واللي مش مسجّل مش صفر.
        'costPerKgSold' => ($cost > 0 && $kgSold > 0) ? round($cost / $kgSold, 2) : null,
        'costPerKgPond' => ($cost > 0 && $inPondKg > 0) ? round($cost / $inPondKg, 2) : null,
        // تكلفة الكيلو = التكلفة ÷ كيلو الإنتاج (اللي اتباع + اللي كان في الحوض وقت القفل).
        // الدورة الشغالة لسه مالهاش «إنتاج» نهائي، فبتقري على وزن الحوض لوحدها.
        'costPerKg' => ($cost > 0 && $producedKg > 0) ? round($cost / $producedKg, 2)
            : (($cost > 0 && $inPondKg > 0) ? round($cost / $inPondKg, 2) : null),
        'costPerKgBasis' => ($cost > 0 && $producedKg > 0) ? 'produced' : (($cost > 0 && $inPondKg > 0) ? 'pond' : null),
        'producedKg' => round($producedKg, 2),
        // سبب إن الرقم مش موجود: مفيش مصروف مسجّل، ولا مفيش كيلو يتقسم عليه
        'costPerKgWhy' => ($cost <= 0) ? 'no_cost' : 'no_weight',
        // على وزن الحوض: ده رقم الدورة الشغالة، وسببه غير سبب الرقم الفعلي
        'costPerKgPondWhy' => ($cost <= 0) ? 'no_cost' : 'no_weight',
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
        'transferredOutKg' => round((float)$trOut['kg'], 2),
        'transferredInKg' => round((float)$trIn['kg'], 2),
        'transferCostOut' => round((float)$trOut['cost'], 2),
        'transferCostIn' => round((float)$trIn['cost'], 2),
        'inPondKgKnown' => $inPondKnown,
        'owedToYou' => round($owedToYou, 2),
        'owedByYou' => round($owedByYou, 2),
        'workerShare' => round($workerShare, 2),
        'commissionSelf' => round($commSelf, 2),
        'commissionOther' => round($commOther, 2),
        'byCategory' => $cats,
        // تفصيل اللي اتضاف من برّه الحركات، عشان الرقم يبقى قابل للمراجعة
        'feedStoreKg' => round($feedStoreKg, 1),
        'feedStoreCost' => round($feedStoreCost, 2),
        'feedStoreByKind' => $extras['feedByKind'] ?? null,
        'dieselCost' => round($dieselCost, 2),
        'rentCost' => round($rentCost, 2),
        // آخر بيعة مسجّلة على الدورة: سعرها وتاريخها، وهامش الأمان بيتقاس عليها
        'lastSalePrice' => $lastSale['price'] ?? null,
        'lastSaleDate' => $lastSale['date'] ?? null,
        'lastSaleKg' => $lastSale['kg'] ?? null,
        // نسبة النافق الحقيقية: اللي مات ÷ اللي اتسكن. من غير تسكين تبقى مش معروفة
        'stockedCount' => (int)($cycle['stocked_count'] ?? 0),
        'mortality' => ((int)($cycle['stocked_count'] ?? 0) > 0) ? round($died / (int)$cycle['stocked_count'], 4) : null,
        // العلف اللي اتصرف على الدورة. الكيلو اليومي في السجل هو نفسه اللي طلع من المخزن،
        // فالكيلو بيتحسب مرة واحدة (المخزن لو موجود، وإلا سجل اليومي)، والفلوس الاتنين.
        'feedTotalKg' => round($feedStoreKg > 0 ? $feedStoreKg : $kgFeed, 1),
        'feedTotalCost' => round($feedBuyCost + $feedStoreCost, 2),
        'feedPerTon' => ((($feedStoreKg > 0 ? $feedStoreKg : $kgFeed) > 0) && ($feedBuyCost + $feedStoreCost) > 0)
            ? round(($feedBuyCost + $feedStoreCost) / ($feedStoreKg > 0 ? $feedStoreKg : $kgFeed) * 1000, 0) : null,
        // تفصيل التكلفة: الزريعة والعلف سطرين لوحدهم عشان الناقص يبان من نظرة
        'fryCost' => round($stockCost, 2),
        'prepCost' => round((float)($extras['prep'] ?? 0), 2),
        'deathValue' => $deathValue === null ? null : round($deathValue, 2),
        'deathKg' => round($deathKg, 2),
        'deathKnown' => $deathKnown,
        'prepParts' => $extras['prepParts'] ?? [],
        'feedCost' => round($feedCostAll, 2),
        'otherCost' => round(max(0, $cost - $stockCost - $feedCostAll), 2),
        'feedSharePct' => $cost > 0 ? (int)round($feedCostAll / $cost * 100) : null,
        'saleCount' => $saleCount,
        'complete' => count($missing) === 0,
        'missing' => $missing,
    ];
}

// خريطة المخاطر: لكل سعر كيلو ولكل نسبة نافق، صافي الربح على نفس مصروف الدورة.
// الكيلو في كل خانة بيتحسب من الكيلو اللي اتباع فعلاً ومن نسبة النافق الحقيقية:
// الأسماك اللي عاشت هي اللي بتاكل وتطلع، فنفس متوسط الوزن على عدد أكبر أو أقل.
function ff_risk_map(array $t): ?array {
    $kg = (float)$t['kgSold'];
    $cost = (float)$t['cost'];
    $price = $t['avgPrice'] ?? null;
    $mReal = $t['mortality'] ?? null;
    if ($kg <= 0 || $cost <= 0 || $price === null || $mReal === null) return null;
    $survReal = 1 - (float)$mReal;
    if ($survReal <= 0.05) return null;
    $p0 = (float)$price;
    $prices = [];
    foreach ([-10, -5, 0, 5, 10] as $d) { $prices[] = (int)max(1, round($p0 + $d, 0)); }
    $mRealPct = (float)$mReal * 100;
    $start = max(0, $mRealPct - 10);
    $mPts = [];
    for ($i = 0; $i < 5; $i++) { $mPts[] = round(min(85, $start + $i * 5), 1); }
    $rows = [];
    foreach ($mPts as $mp) {
        $kgAt = $kg * (1 - $mp / 100) / $survReal;
        $cells = [];
        foreach ($prices as $p) { $cells[] = (int)round($kgAt * $p - $cost); }
        $rows[] = ['mortality' => $mp, 'kg' => (int)round($kgAt), 'cells' => $cells];
    }
    return [
        'prices' => $prices,
        'rows' => $rows,
        'realPrice' => (int)round($p0),
        'realMortality' => round($mRealPct, 1),
        'kgSold' => (int)round($kg),
        'cost' => (int)round($cost),
    ];
}

function ff_cycle_payload(array $cycle): array {
    $pdo = ff_db();
    $st = $pdo->prepare('SELECT * FROM entries WHERE cycle_id = ? ORDER BY entry_date ASC, id ASC');
    $st->execute([$cycle['id']]);
    $entries = $st->fetchAll(PDO::FETCH_ASSOC);
    // مين سجّل كل حركة: الأسماء بتتقرا مرة واحدة وبتتحط على كل سطر
    $names = ff_user_names($pdo);
    // العلف اليومي بيتسجل كمية بس (الفلوس على النقلة في المخزن)، فالسجل كان بيوري صفر جنيه
    // جنب تكلفة بتحسب نفس الكيلو. بنقول اللي الكيلو ده كلفه بنفس سعر المخزن اللي في بنود التكلفة.
    $closedNow = ($cycle['status'] ?? '') === 'closed';
    $until = $closedNow && !empty($cycle['end_date']) ? (string)$cycle['end_date'] : ff_today();
    $feedRates = ff_feed_rates($pdo, (int)$cycle['farm_id'], $until);
    // كل بيعة عليها عامل: نصيبه ونصيب صاحب المزرعة بيتحسبوا مع بعض عشان الشاشة تعرضهم
    foreach ($entries as &$e) {
        $e['author'] = !empty($e['user_id']) ? ($names[(int)$e['user_id']] ?? null) : null;
        if ($e['kind'] === 'feed' && (float)$e['amount'] == 0 && (float)($e['kg'] ?? 0) > 0) {
            $fk = (($e['feed_kind'] ?? '') === 'sabla') ? 'sabla' : 'feed';
            $rt = (float)($feedRates[$fk] ?? 0);
            if ($rt > 0) $e['feedCost'] = round((float)$e['kg'] * $rt, 2);
        }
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
    $totals = ff_totals($cycle, $entries, ff_cycle_extras($cycle));
    // خريطة المخاطر بتحتاج نفس أرقام الدورة، فبتتحسب مرة واحدة مع الإجماليات
    $totals['riskMap'] = ff_risk_map($totals);
    return ['cycle' => $cycle, 'entries' => $entries, 'samples' => $samples, 'totals' => $totals];
}
