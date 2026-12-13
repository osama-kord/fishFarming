<?php
require_once __DIR__ . '/config.php';

function ff_config(): array { static $c = null; return $c ??= require __DIR__ . '/config.php'; }

function ff_db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = ff_config();
    if ($c['driver'] === 'mysql') {
        $dsn = "mysql:host={$c['host']};port={$c['port']};dbname={$c['name']};charset=utf8mb4";
        $pdo = new PDO($dsn, $c['user'], $c['pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    } else {
        $dir = dirname($c['sqlite']);
        if (!is_dir($dir)) mkdir($dir, 0775, true);
        $pdo = new PDO('sqlite:' . $c['sqlite'], null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $pdo->exec('PRAGMA foreign_keys = ON');
    }
    ff_migrate($pdo, $c['driver']);
    return $pdo;
}

function ff_migrate(PDO $pdo, string $driver): void {
    $id = $driver === 'mysql' ? 'INT AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    // Arabic must not depend on the host's default collation: a latin1 default
    // silently turns every Arabic letter into "?" on insert.
    $tail = $driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
    $tables = [
        "CREATE TABLE IF NOT EXISTS users (
            id $id,
            username VARCHAR(64) NOT NULL UNIQUE,
            pass_hash VARCHAR(255) NOT NULL,
            display_name VARCHAR(120) NOT NULL DEFAULT '',
            role VARCHAR(20) NOT NULL DEFAULT 'owner',
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS sessions (
            token VARCHAR(64) PRIMARY KEY,
            user_id INT NOT NULL,
            created_at VARCHAR(32) NOT NULL,
            expires_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS farms (
            id $id,
            name VARCHAR(120) NOT NULL,
            place VARCHAR(120) NOT NULL DEFAULT '',
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS ponds (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(120) NOT NULL,
            feddan REAL NOT NULL DEFAULT 0,
            species VARCHAR(200) NOT NULL DEFAULT '',
            notes TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS cycles (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            name VARCHAR(120) NOT NULL,
            start_date VARCHAR(10) NOT NULL,
            end_date VARCHAR(10),
            status VARCHAR(20) NOT NULL DEFAULT 'running',
            stocked_count INT NOT NULL DEFAULT 0,
            last_sample_date VARCHAR(10),
            last_sample_weight_g REAL,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS entries (
            id $id,
            cycle_id INT NOT NULL,
            kind VARCHAR(20) NOT NULL,
            category VARCHAR(60) NOT NULL DEFAULT '',
            title VARCHAR(200) NOT NULL DEFAULT '',
            amount REAL NOT NULL DEFAULT 0,
            kg REAL,
            unit_price REAL,
            fish_count INT,
            credit INT NOT NULL DEFAULT 0,
            transport REAL,
            unit VARCHAR(16),
            qty REAL,
            sack_kg REAL,
            party VARCHAR(80),
            note TEXT,
            entry_date VARCHAR(10) NOT NULL,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS obligations (
            id $id,
            farm_id INT NOT NULL,
            title VARCHAR(160) NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            due_date VARCHAR(10) NOT NULL,
            lead_days INT NOT NULL DEFAULT 60,
            paid INT NOT NULL DEFAULT 0,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS machines (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(120) NOT NULL,
            pond_id INT,
            hp REAL NOT NULL DEFAULT 0,
            kind VARCHAR(40) NOT NULL DEFAULT 'motor',
            hours REAL NOT NULL DEFAULT 0,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS fuel_logs (
            id $id,
            machine_id INT NOT NULL,
            liters REAL NOT NULL DEFAULT 0,
            price_per_liter REAL NOT NULL DEFAULT 0,
            amount REAL NOT NULL DEFAULT 0,
            hours REAL NOT NULL DEFAULT 0,
            entry_date VARCHAR(10) NOT NULL,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS services (
            id $id,
            machine_id INT NOT NULL,
            kind VARCHAR(20) NOT NULL DEFAULT 'service',
            amount REAL NOT NULL DEFAULT 0,
            entry_date VARCHAR(10) NOT NULL,
            next_due VARCHAR(10),
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS incidents (
            id $id,
            farm_id INT NOT NULL,
            cycle_id INT,
            kind VARCHAR(40) NOT NULL DEFAULT '',
            title VARCHAR(160) NOT NULL,
            value REAL NOT NULL DEFAULT 0,
            detail TEXT,
            entry_date VARCHAR(10) NOT NULL,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS receivables (
            id $id,
            farm_id INT NOT NULL,
            who VARCHAR(160) NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            paid_amount REAL NOT NULL DEFAULT 0,
            due_date VARCHAR(10),
            cycle_id INT,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS payables (
            id $id,
            farm_id INT NOT NULL,
            who VARCHAR(160) NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            paid_amount REAL NOT NULL DEFAULT 0,
            due_date VARCHAR(10),
            cycle_id INT,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS partners (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(160) NOT NULL,
            share_pct REAL NOT NULL DEFAULT 50,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS power_cuts (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT,
            cut_date VARCHAR(10) NOT NULL,
            start_time VARCHAR(5),
            duration_min INT NOT NULL DEFAULT 0,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS feed_moves (
            id $id,
            farm_id INT NOT NULL,
            kind VARCHAR(10) NOT NULL DEFAULT 'in',
            feed_name VARCHAR(80) NOT NULL DEFAULT 'علف',
            sacks REAL NOT NULL DEFAULT 0,
            sack_kg REAL NOT NULL DEFAULT 25,
            kg REAL NOT NULL DEFAULT 0,
            price REAL NOT NULL DEFAULT 0,
            who VARCHAR(160),
            move_date VARCHAR(10) NOT NULL,
            note TEXT,
            user_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS entry_photos (
            id $id,
            entry_id INT NOT NULL,
            filename VARCHAR(160) NOT NULL,
            mime VARCHAR(40) NOT NULL DEFAULT 'image/jpeg',
            bytes INT NOT NULL DEFAULT 0,
            width INT,
            height INT,
            user_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS sale_boxes (
            id $id,
            entry_id INT NOT NULL,
            seq INT NOT NULL DEFAULT 1,
            gross_kg REAL NOT NULL DEFAULT 0,
            tare_kg REAL NOT NULL DEFAULT 0,
            net_kg REAL NOT NULL DEFAULT 0,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS water_readings (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            cycle_id INT,
            reading_date VARCHAR(10) NOT NULL,
            do_mg REAL,
            temp_c REAL,
            ph REAL,
            ammonia REAL,
            water_change_pct REAL,
            aerator_hours REAL,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        // مناوبة المية: هو بيسجّل التاريخ والوقت، والتطبيق بيفكّره. الرد بيتسجل بوقته.
        // kind = 'none' محجوز لفترة مفيش مية خالص (السدة الشتوية) — العمود موجود من دلوقتي
        // عشان السجل ما يحتاجش تغيير شكل لما تتبني.
        "CREATE TABLE IF NOT EXISTS water_turns (
            id $id,
            farm_id INT NOT NULL,
            kind VARCHAR(20) NOT NULL DEFAULT 'turn',
            turn_date VARCHAR(10) NOT NULL,
            from_time VARCHAR(5) NOT NULL DEFAULT '',
            to_time VARCHAR(5) NOT NULL DEFAULT '',
            source VARCHAR(60) NOT NULL DEFAULT '',
            note TEXT,
            answer VARCHAR(10),
            answered_at VARCHAR(32),
            answered_by INT,
            created_at VARCHAR(32) NOT NULL,
            user_id INT
        )",
        // التجفيف: الفترة اللي الحوض بيقف فيها بين دورة ودورة. من أول يوم قفلة لحد ما يبقى
        // جاهز للتسكين. الأيام اللي قعدها فاضي بتتحسب من التواريخ دي، مش من الذاكرة.
        "CREATE TABLE IF NOT EXISTS pond_dryings (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            from_date VARCHAR(10) NOT NULL,
            to_date VARCHAR(10),
            ready_date VARCHAR(10),
            treatments VARCHAR(160) NOT NULL DEFAULT '',
            note TEXT,
            cost REAL NOT NULL DEFAULT 0,
            created_at VARCHAR(32) NOT NULL,
            user_id INT
        )",
        "CREATE TABLE IF NOT EXISTS samples (
            id $id,
            cycle_id INT NOT NULL,
            pond_id INT NOT NULL,
            sample_date VARCHAR(10) NOT NULL,
            avg_g REAL NOT NULL DEFAULT 0,
            fish_count INT NOT NULL DEFAULT 0,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS treatments (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            cycle_id INT,
            treat_date VARCHAR(10) NOT NULL,
            product VARCHAR(160) NOT NULL,
            dose VARCHAR(40),
            unit VARCHAR(40),
            reason VARCHAR(160),
            note TEXT,
            cost REAL NOT NULL DEFAULT 0,
            entry_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS stocking_lots (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            cycle_id INT NOT NULL,
            species VARCHAR(60) NOT NULL,
            fish_count INT NOT NULL DEFAULT 0,
            avg_g REAL,
            unit_price REAL,
            cost REAL NOT NULL DEFAULT 0,
            supplier VARCHAR(120),
            lot_date VARCHAR(10) NOT NULL,
            note TEXT,
            entry_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS workers (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(120) NOT NULL,
            salary REAL NOT NULL DEFAULT 0,
            hired_on VARCHAR(10),
            active INT NOT NULL DEFAULT 1,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS fish_types (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(60) NOT NULL,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS grades (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(40) NOT NULL,
            min_g REAL,
            max_g REAL,
            sort INT NOT NULL DEFAULT 0,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS suppliers (
            id $id,
            farm_id INT NOT NULL,
            name VARCHAR(120) NOT NULL,
            phone VARCHAR(40),
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS payments (
            id $id,
            farm_id INT NOT NULL,
            payer VARCHAR(160) NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            paid_on VARCHAR(10) NOT NULL,
            method VARCHAR(20) NOT NULL DEFAULT 'cash',
            received_by VARCHAR(120) NOT NULL,
            receivable_id INT,
            note TEXT,
            user_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS handovers (
            id $id,
            farm_id INT NOT NULL,
            from_person VARCHAR(120) NOT NULL,
            to_person VARCHAR(120) NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            on_date VARCHAR(10) NOT NULL,
            note TEXT,
            user_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS harvests (
            id $id,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            cycle_id INT,
            harvest_date VARCHAR(10) NOT NULL,
            note TEXT,
            user_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS harvest_trucks (
            id $id,
            harvest_id INT NOT NULL,
            owner_name VARCHAR(120) NOT NULL,
            owner_phone VARCHAR(40),
            kind VARCHAR(12) NOT NULL DEFAULT 'truck',
            ice INT NOT NULL DEFAULT 0,
            ice_kg REAL,
            barrels REAL,
            boxes_per_barrel REAL,
            paid INT NOT NULL DEFAULT 0,
            empty_truck INT NOT NULL DEFAULT 0,
            paid_on VARCHAR(10),
            paid_amount REAL,
            receivable_id INT,
            note VARCHAR(200),
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS harvest_lines (
            id $id,
            truck_id INT NOT NULL,
            species VARCHAR(40),
            grade VARCHAR(40),
            boxes REAL NOT NULL DEFAULT 0,
            box_kg REAL,
            kg REAL,
            price REAL,
            price_basis VARCHAR(8),
            amount REAL,
            note VARCHAR(160),
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS partner_ledger (
            id $id,
            farm_id INT NOT NULL,
            partner_id INT NOT NULL,
            cycle_id INT,
            kind VARCHAR(12) NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            item VARCHAR(160),
            entry_date VARCHAR(10) NOT NULL,
            note TEXT,
            user_id INT,
            period_id INT,
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS partner_periods (
            id $id,
            farm_id INT NOT NULL,
            partner_id INT NOT NULL,
            from_date VARCHAR(10) NOT NULL,
            to_date VARCHAR(10) NOT NULL,
            cash REAL NOT NULL DEFAULT 0,
            inkind REAL NOT NULL DEFAULT 0,
            withdraw REAL NOT NULL DEFAULT 0,
            share REAL NOT NULL DEFAULT 0,
            balance REAL NOT NULL DEFAULT 0,
            note TEXT,
            signed_by VARCHAR(120),
            signed_at VARCHAR(32),
            created_at VARCHAR(32) NOT NULL
        )",
        "CREATE TABLE IF NOT EXISTS settlements (
            id $id,
            cycle_id INT NOT NULL,
            partner_id INT NOT NULL,
            advances REAL NOT NULL DEFAULT 0,
            note TEXT,
            created_at VARCHAR(32) NOT NULL
        )",
    ];
    foreach ($tables as $sql) $pdo->exec($sql . $tail);
    // حقول النقلة اتضافت بعد أول تركيب، فبنتأكد إنها موجودة على أي قاعدة قديمة
    foreach (['transport REAL', 'unit VARCHAR(16)', 'party VARCHAR(80)', 'qty REAL', 'sack_kg REAL', 'worker_id INT', 'worker_pct REAL', 'box_kg REAL', 'fish_per_box INT', 'species VARCHAR(60)', 'stocked_avg_g REAL'] as $col) {
        try { $pdo->exec("ALTER TABLE entries ADD COLUMN $col"); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // الطلعة: السعر على السطر (بالكيلو أو بالبوكسة)، والعربية بتتحسب مدفوعة ولا عليها فلوس
    foreach ([['harvest_lines', 'price REAL'], ['harvest_lines', 'price_basis VARCHAR(8)'], ['harvest_lines', 'amount REAL'],
              ['harvest_trucks', 'paid INT NOT NULL DEFAULT 0'], ['harvest_trucks', 'empty_truck INT NOT NULL DEFAULT 0'], ['harvest_trucks', 'paid_on VARCHAR(10)'], ['harvest_trucks', 'paid_amount REAL'], ['harvest_trucks', 'receivable_id INT'], ['harvest_trucks', 'sale_entry_id INT'], ['harvests', 'closed_at VARCHAR(32)'], ['payables', 'supplier_id INT'], ['feed_moves', 'supplier_id INT'], ['feed_moves', 'payable_id INT']] as $add) {
        try { $pdo->exec('ALTER TABLE ' . $add[0] . ' ADD COLUMN ' . $add[1]); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // فيه شريك ولا لأ: إعداد على المزرعة، ولحظة التقفيل بتتحفظ على الدورة نفسها
    // عشان دورة قفلت من غير شريك ما تورّثش نصيب شريك لو اتضاف بعدين
    // مين سجّل الحركة: كل سجل بياخد صاحب الحساب اللي كتبه
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN user_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    foreach (['water_readings', 'samples', 'power_cuts', 'treatments', 'stocking_lots'] as $t) {
        try { $pdo->exec("ALTER TABLE $t ADD COLUMN user_id INT"); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // العمال: وظيفته ورقمه وطريقة أجره — العامل والغفير والفني مش حاجة واحدة
    foreach (['role VARCHAR(20)', 'phone VARCHAR(40)', 'pay_kind VARCHAR(12)'] as $col) {
        try { $pdo->exec('ALTER TABLE workers ADD COLUMN ' . $col); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // الحادثة لازم تكون على اسم عامل، والحركة اللي في السجل بتتعلّم عليها كمان
    foreach (['worker_id INT', 'entry_id INT'] as $col) {
        try { $pdo->exec('ALTER TABLE incidents ADD COLUMN ' . $col); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // الحلقة: اسم السمسار وعمولته — نسبة من إجمالي العربية أو مبلغ ثابت.
    // النسبة بتتحسب من الإجمالي وقت القراءة، عشان لو السطور اتغيرت العمولة تفضل صح.
    foreach (['broker VARCHAR(120)', 'commission_pct REAL', 'commission_flat REAL'] as $col) {
        try { $pdo->exec('ALTER TABLE harvest_trucks ADD COLUMN ' . $col); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // الآجل = دين بيتسجل: الحركة بتتعلّم على الحساب اللي عملته، والحساب على الحركة
    foreach (['entries' => ['receivable_id INT', 'payable_id INT'], 'receivables' => ['entry_id INT'], 'payables' => ['entry_id INT']] as $tbl => $cols) {
        foreach ($cols as $col) {
            try { $pdo->exec("ALTER TABLE $tbl ADD COLUMN $col"); } catch (Throwable $e) { /* موجود بالفعل */ }
        }
    }
    // التسكينة اللي بعد قفلة بتتعلّم على القفلة اللي قبلها، عشان بداية الدورة الحقيقية تبان
    try { $pdo->exec('ALTER TABLE stocking_lots ADD COLUMN drying_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // القراية ممكن تتعلّق بمناوبة، فالقراية الوحشة يبقى ليها سبب مكتوب جنبها
    try { $pdo->exec('ALTER TABLE water_readings ADD COLUMN turn_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE water_turns ADD COLUMN worker_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // وزن البوكسة في الطلعة: خانة واحدة بتتنسخ على كل سطر، والسطر يقدر يغيّرها
    // (البوكس اللي في آخر العربية بيبقى 10 أو 12 كيلو، والفلوس بتمشي على وزنه هو)
    try { $pdo->exec('ALTER TABLE harvests ADD COLUMN box_kg DECIMAL(6,2) NULL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // درجة الدورة: اختيارية. «مخلوط» معناها الحوض فيه أكتر من درجة، وساعتها ما ينفعش نقارن بسعر واحد
    try { $pdo->exec('ALTER TABLE cycles ADD COLUMN grade VARCHAR(40) NULL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    foreach (['has_partner INT NOT NULL DEFAULT 1'] as $col) {
        try { $pdo->exec("ALTER TABLE farms ADD COLUMN $col"); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // المزرعة اللي الحساب شغال عليها دلوقتي: على الجلسة نفسها، عشان مزرعتين على نفس الحساب
    // والتبديل بينهم ما يغيّرش بيانات التانية
    try { $pdo->exec('ALTER TABLE sessions ADD COLUMN farm_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // رجوع عن فترة موقّعة: الفترة ما تتمسحش، بتتعلّم مرجّعة بسبب ومين وامتى
    foreach (['reversed_at VARCHAR(32)', 'reversed_by INT', 'reverse_reason TEXT'] as $col) {
        try { $pdo->exec("ALTER TABLE partner_periods ADD COLUMN $col"); } catch (Throwable $e) { /* موجود بالفعل */ }
    }
    // صورة صغيرة للصف: الصف في السجل مش محتاج الصورة الكاملة، والتقليل ده بيوفر نت ومساحة
    try { $pdo->exec('ALTER TABLE entry_photos ADD COLUMN thumb VARCHAR(160)'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE farms ADD COLUMN photo VARCHAR(160)'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // قوايم كل مزرعة: المستخدم بيضيف ويعدل ويمسح بنوده بنفسه
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS farm_lists (
            id INT AUTO_INCREMENT PRIMARY KEY,
            farm_id INT NOT NULL,
            kind VARCHAR(24) NOT NULL,
            name VARCHAR(120) NOT NULL,
            sort INT NOT NULL DEFAULT 0,
            active TINYINT NOT NULL DEFAULT 1,
            created_at VARCHAR(32)
        )");
    } catch (Throwable $e) { /* موجود بالفعل */ }
    // الحركة بتشاور على البند اللي اتسجلت منه، والاسم بيفضل مخزّن فيها زي ما هو
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN list_ref INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // المستحق اللي بيتسدد: كل دفعة بتتعلّم على المستحق بتاعها، عشان نعرف اتدفع منه كام ونقدر نرجّعها
    try { $pdo->exec('ALTER TABLE payments ADD COLUMN obligation_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN obligation_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN commission DECIMAL(12,2) NULL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN commission_to VARCHAR(120) NULL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE farms ADD COLUMN owner VARCHAR(120)'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE farms ADD COLUMN phone VARCHAR(40)'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // هدف الربح اللي بيتحسب عليه سعر الكيلو المطلوب. فاضي لحد ما صاحب المزرعة يكتبه بنفسه
    try { $pdo->exec('ALTER TABLE farms ADD COLUMN profit_target REAL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // طريقة الحساب: كل حوض لوحده، أو المزرعة كلها في بعضها. الفلاح بيدير الاتنين،
    // والاختيار ده بيغيّر الأرقام اللي بتتعرض، فبيتخزن على المزرعة نفسها.
    try { $pdo->exec("ALTER TABLE farms ADD COLUMN accounting_mode VARCHAR(16) NOT NULL DEFAULT 'per_pond'"); } catch (Throwable $e) { /* موجود بالفعل */ }
    // الأحواض مستقلة ولا مفتوحة على بعضها: في المفتوح السمك والفلوس على المزرعة،
    // والأحواض تفضل للمية والعلاج والتجفيف والمواتير.
    try { $pdo->exec("ALTER TABLE farms ADD COLUMN pond_mode VARCHAR(12) NOT NULL DEFAULT 'separate'"); } catch (Throwable $e) { /* موجود بالفعل */ }
    // في الوضع المفتوح الدورة والتسكين والعينة والطلعة مالهاش حوض
    foreach (['cycles', 'samples', 'stocking_lots', 'harvests'] as $tbl) {
        try { $pdo->exec("ALTER TABLE `$tbl` MODIFY pond_id INT NULL"); } catch (Throwable $e) { /* عدّلها قبل كده */ }
    }

    // «مفتوح مع اللي بعده؟»: كل حوض بيقول هل هو متوصل بالحوض اللي بعده،
    // والمتوصلين مع بعض بيكوّنوا جسم مية واحد: عدده ووزنه وعلفه وفلوسه على المجموعة.
    $hadOpenNext = true;
    try { $pdo->query('SELECT open_next FROM ponds LIMIT 1'); } catch (Throwable $e) { $hadOpenNext = false; }
    try { $pdo->exec('ALTER TABLE ponds ADD COLUMN open_next TINYINT(1) NOT NULL DEFAULT 0'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // مزرعة كانت مفتوحة على بعضها كلها: كل الأحواض بتتوصل باللي بعدها ما عدا الأخير
    if (!$hadOpenNext) {
        try {
            $pdo->exec("UPDATE ponds p JOIN (SELECT farm_id, MAX(id) AS last_id FROM ponds GROUP BY farm_id) m ON m.farm_id = p.farm_id
                SET p.open_next = 1
                WHERE p.id <> m.last_id AND p.farm_id IN (SELECT id FROM farms WHERE pond_mode = 'open')");
        } catch (Throwable $e) { /* لو فشلت، الوضع هيتظبط من الإعدادات */ }
    }
    // نوع الحوض بقى قايمة من أنواع المزرعة مش نص حر: النص القديم («بلطي وبوري وطوبار»)
    // بيتفصل لأنواع، وكل نوع بيتضاف لقايمة المزرعة، والحوض بيتكتب بالشكل الموحد.
    // مرة واحدة بس، وبعدها الأحواض بتتكتب من القايمة على طول.
    $hadSpeciesSplit = true;
    try { $pdo->query('SELECT 1 FROM pond_species_migrated LIMIT 1'); } catch (Throwable $e) { $hadSpeciesSplit = false; }
    if (!$hadSpeciesSplit) {
        try {
            $pdo->exec('CREATE TABLE IF NOT EXISTS pond_species_migrated (id INT PRIMARY KEY)');
            $rows = $pdo->query('SELECT id, farm_id, species FROM ponds')->fetchAll(PDO::FETCH_ASSOC);
            $seen = [];
            $ins = $pdo->prepare('INSERT INTO fish_types (farm_id, name, created_at) VALUES (?,?,?)');
            $has = $pdo->prepare('SELECT COUNT(*) FROM fish_types WHERE farm_id = ? AND name = ?');
            $upd = $pdo->prepare('UPDATE ponds SET species = ? WHERE id = ?');
            foreach ($rows as $pr) {
                $raw = trim((string)$pr['species']);
                if ($raw === '') continue;
                $parts = preg_split('/\s*\+\s*|\s+و\s*|,|،|\n|\//u', $raw) ?: [];
                $names = [];
                foreach ($parts as $part) {
                    $n = trim((string)$part);
                    if ($n === '' || in_array($n, $names, true)) continue;
                    $names[] = $n;
                    $key = (int)$pr['farm_id'] . '|' . $n;
                    if (isset($seen[$key])) continue;
                    $seen[$key] = true;
                    $has->execute([(int)$pr['farm_id'], $n]);
                    if ((int)$has->fetchColumn() === 0) $ins->execute([(int)$pr['farm_id'], $n, gmdate('c')]);
                }
                if ($names) $upd->execute([implode(' + ', $names), (int)$pr['id']]);
            }
            $pdo->exec('INSERT INTO pond_species_migrated (id) VALUES (1)');
        } catch (Throwable $e) { /* لو فشلت، بندها هيتعمل من الشاشة */ }
    }

    // نقل سمك من حوض لحوض: حركة حقيقية بحسابها، مش بيعة ولا نافق.
    // العدد والوزن بينقصوا من الحوض اللي بيتنقل منه ويزيدوا في اللي بيتنقل له،
    // والفلوس ما بتتحركش: التكلفة فضلت على الدورة اللي دفعت.
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS pond_transfers (
            id $id,
            farm_id INT NOT NULL,
            from_pond_id INT NOT NULL,
            to_pond_id INT NOT NULL,
            species VARCHAR(60) NOT NULL DEFAULT '',
            fish_count INT NOT NULL DEFAULT 0,
            avg_g REAL,
            kg REAL,
            transfer_date VARCHAR(10) NOT NULL,
            note TEXT,
            from_cycle_id INT,
            to_cycle_id INT,
            created_at VARCHAR(32) NOT NULL,
            user_id INT
        )");
    } catch (Throwable $e) { /* الجدول موجود */ }
    // الفلوس اللي بتمشي مع السمك وقت النقل: تكلفة الكيلو في الحوض اللي بيتنقل منه
    try { $pdo->exec('ALTER TABLE pond_transfers ADD COLUMN cost REAL NOT NULL DEFAULT 0'); } catch (Throwable $e) { /* موجود */ }

    // سجل وصل الأحواض: كل تغيير على أي حوض، من كام لكام، مين وامتى
    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS pond_chain_log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            farm_id INT NOT NULL,
            pond_id INT NOT NULL,
            old_flag TINYINT(1) NOT NULL DEFAULT 0,
            new_flag TINYINT(1) NOT NULL DEFAULT 0,
            user_id INT,
            created_at VARCHAR(40)
        )");
    } catch (Throwable $e) { /* الجدول موجود */ }
    // الدورة بتتعلّق بالمجموعة اللي اتفتحت عليها. مفتاح المجموعة = أول حوض فيها.
    try { $pdo->exec('ALTER TABLE cycles ADD COLUMN group_key INT NULL'); } catch (Throwable $e) { /* موجود بالفعل */ }

    // التجهيز بيتحمل مرة واحدة على الدورة اللي بعديه: بنربطه بالدورة وقت بدايتها،
    // لأن بالتاريخ مينفعش نفرّق بين تجفيف النهاردة وتجفيف الدورة اللي قبلها في نفس اليوم.
    try { $pdo->exec('ALTER TABLE pond_dryings ADD COLUMN cycle_id INTEGER'); } catch (Throwable $e) { /* موجود */ }
    try { $pdo->exec('ALTER TABLE pond_fills ADD COLUMN cycle_id INTEGER'); } catch (Throwable $e) { /* موجود */ }

    // كونة: علف الزريعة في الحضانة. مرحلته ونسبة البروتين وحجم الحبيبة بيفرقوا عن
    // العلف العادي، وبيتغذى بنسبة من وزن السمك مش بعدد شوالات.
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN feed_stage VARCHAR(40)'); } catch (Throwable $e) { /* موجود */ }
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN protein_pct REAL'); } catch (Throwable $e) { /* موجود */ }
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN pellet_mm REAL'); } catch (Throwable $e) { /* موجود */ }
    // الحضانة بتخلص لما الحوض ينتقل للعلف العادي
    try { $pdo->exec('ALTER TABLE cycles ADD COLUMN nursery_closed_on VARCHAR(10)'); } catch (Throwable $e) { /* موجود */ }

    // يوم صيام: يوم ما فيهوش علف خالص. لازم يتسجل، وإلا اليوم يختفي والمعدل اليومي يغلط
    try { $pdo->exec('ALTER TABLE entries ADD COLUMN fasting INTEGER NOT NULL DEFAULT 0'); } catch (Throwable $e) { /* موجود بالفعل */ }

    // نوع التسكين: هبوش (زريعة متحضنة جاهزة) أو زريعة أو زريعة محضنة.
    // الفلاح بيفرّق بينهم، والكلمة نفسها مش في النظام، فبتتخزن على التسكينة.
    try { $pdo->exec("ALTER TABLE stocking_lots ADD COLUMN stock_kind VARCHAR(24) NOT NULL DEFAULT 'زريعة'"); } catch (Throwable $e) { /* موجود بالفعل */ }

    // تعبئة الحوض: مية وموتور ومصاريفها. بتتحصل قبل الدورة، فبتتحمل الدورة اللي بعدها.
    $pdo->exec("CREATE TABLE IF NOT EXISTS pond_fills (
        id $id,
        farm_id INT NOT NULL,
        pond_id INT NOT NULL,
        fill_date VARCHAR(10) NOT NULL,
        source VARCHAR(80) NOT NULL DEFAULT '',
        m3 REAL,
        hours REAL,
        cost REAL NOT NULL DEFAULT 0,
        note TEXT,
        user_id INT,
        created_at VARCHAR(32) NOT NULL
    )");
    try { $pdo->exec('ALTER TABLE payments ADD COLUMN payable_id INT'); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec("ALTER TABLE payments ADD COLUMN direction VARCHAR(4) NOT NULL DEFAULT 'in'"); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE cycles ADD COLUMN partner_pct REAL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // نوع الاستحقاق (أرض/رخصة/تأمين/قسط/زريعة) بيتحفظ عشان يبان في القايمة من غير ما يبقى كله "استحقاق"
    try { $pdo->exec("ALTER TABLE obligations ADD COLUMN kind VARCHAR(24) NOT NULL DEFAULT 'other'"); } catch (Throwable $e) { /* موجود بالفعل */ }
    // نوع العلف: علف مصنّع أو سبلة (فضلات فراخ). النقلة بتتحسب بالعربية مش بالشوال.
    try { $pdo->exec("ALTER TABLE feed_moves ADD COLUMN feed_kind VARCHAR(16) NOT NULL DEFAULT 'feed'"); } catch (Throwable $e) { /* موجود بالفعل */ }
    try { $pdo->exec('ALTER TABLE feed_moves ADD COLUMN loads REAL NOT NULL DEFAULT 0'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // الحركة اليومية كمان بتقول العلف كان نوعه إيه، عشان المخزن يعرف يخصم من أنهي رصيد
    try { $pdo->exec("ALTER TABLE entries ADD COLUMN feed_kind VARCHAR(16) NOT NULL DEFAULT 'feed'"); } catch (Throwable $e) { /* موجود بالفعل */ }
    // متوسط وزن الإصبعية وقت التسكين، عشان معامل التحويل يحسب النمو مش البيع بس
    try { $pdo->exec('ALTER TABLE cycles ADD COLUMN stocked_avg_g REAL'); } catch (Throwable $e) { /* موجود بالفعل */ }
    // كل تسكينة قديمة بقت لوط: التسكينات اللي اتسجلت قبل اللوطات بتتحول مرة واحدة،
    // ونوعها "غير محدد" لحد ما يتعدل، مش تخمين لنوع.
    try {
        $pdo->exec("INSERT INTO stocking_lots (farm_id, pond_id, cycle_id, species, fish_count, avg_g, unit_price, cost, supplier, lot_date, note, entry_id, created_at)
            SELECT c.farm_id, c.pond_id, e.cycle_id, COALESCE(NULLIF(e.species, ''), 'غير محدد'), COALESCE(e.fish_count, 0), e.stocked_avg_g, NULL, e.amount, e.party, e.entry_date, e.note, e.id, e.created_at
            FROM entries e JOIN cycles c ON c.id = e.cycle_id
            WHERE e.kind = 'stock' AND NOT EXISTS (SELECT 1 FROM stocking_lots l WHERE l.entry_id = e.id)");
    } catch (Throwable $e) { /* الجدول لسه بيتعمل */ }
    ff_seed_lists($pdo);
    if ($driver === 'mysql') {
        // Existing tables made before the collation was pinned get converted once.
        $st = $pdo->query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_COLLATION NOT LIKE 'utf8mb4%'");
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $t) {
            $pdo->exec("ALTER TABLE `$t` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        }
    }
}

// الافتراضيات اللي التطبيق كان شغال بيها، بتتزرع لكل مزرعة مرة واحدة
function ff_list_defaults(): array {
    return [
        'expense' => ['سولار', 'كهرباء', 'عمالة', 'أدوية', 'صيانة', 'إيجار', 'حصاد ونقل', 'أخرى'],
        'loss' => ['نفوق', 'سرقة', 'مرض', 'كهرباء', 'أخرى'],
        'obligation' => ['إيجار أرض', 'رخصة', 'تأمين', 'قسط', 'زريعة', 'موتور', 'حاجة تانية'],
        'worker_role' => ['عامل', 'غفير', 'فني'],
        'pay_kind' => ['شهري', 'باليوم', 'نسبة من البيعة'],
        'feed_type' => ['علف', 'سبلة'],
        'truck' => ['تلاجة', 'براميل'],
        'water' => ['الترعة', 'ماكينة', 'تاني'],
    ];
}

// كل مزرعة بتتزرع بالقوايم الافتراضية اللي لسه مفيهاش
function ff_seed_lists(PDO $pdo): void {
    try {
        // الاتصال لازم يكون utf8mb4 وإلا العربي بيتحول علامات استفهام
        try { $pdo->exec('SET NAMES utf8mb4'); } catch (Throwable $e) { }
        // أي بند اتزرع بعربي بايظ (علامات استفهام) بيتشال ويتزرع تاني
        try { $pdo->exec("DELETE FROM farm_lists WHERE name LIKE '%?%'"); } catch (Throwable $e) { }
        $farms = $pdo->query('SELECT id FROM farms')->fetchAll(PDO::FETCH_COLUMN);
        if (!$farms) return;
        $chk = $pdo->prepare('SELECT COUNT(*) FROM farm_lists WHERE farm_id = ? AND kind = ?');
        $ins = $pdo->prepare('INSERT INTO farm_lists (farm_id, kind, name, sort, active, created_at) VALUES (?,?,?,?,1,?)');
        foreach ($farms as $fid) {
            foreach (ff_list_defaults() as $kind => $names) {
                $chk->execute([$fid, $kind]);
                if ((int)$chk->fetchColumn() > 0) continue;
                foreach ($names as $i => $nm) $ins->execute([$fid, $kind, $nm, $i, date('c')]);
            }
        }
    } catch (Throwable $e) { /* لو الجدول لسه بيتعمل */ }
}
