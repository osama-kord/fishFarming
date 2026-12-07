# Harvest & sale documents — plan (working note, not committed)

State: repo main = 52efac3, host in sync, deploy via `python3 /downloads/fishfarm/deploy_site.py`
(builds vite, assembles deploy/root, uploads api/*.php except config.php + site, deletes stale assets,
hash-compares every file). Verify on host at 390x844 with the cloud browser; sign out, sweep, sign back in
via `tools vault fill --name "Aquapilot admin (aquapilot.nfy.fyi)"` (login form refs change every load).

## What exists
- entries: kind=sale carries species, kg, unit_price, unit, qty, box_kg, fish_per_box, fish_count,
  credit, party (buyer), worker_id/pct, entry_date.
- receivables/payables: who, amount, paid_amount, due_date, cycle_id.
- Reports screen: CSV exports + print. `@media print` + `.no-print` already in index.css.
- ff_migrate() runs on every connect: CREATE TABLE IF NOT EXISTS + ALTER ... ADD COLUMN in try/catch.
  So a new table and new columns ship by adding them there. No install step needed.

## To build (queue item 2)
1. `sale_boxes` table: id, entry_id, seq, gross_kg, tare_kg, net_kg, created_at.
   Migration in api/db.php. Sale POST accepts optional `boxes: [{gross, tare}]`; net = gross - tare;
   entry.kg = sum(net) when boxes are given (and unit = 'بوكسة', qty = count of boxes).
   Deleting an entry deletes its boxes (same place entry_photos is cleaned up).
2. Payload: attach boxes to sale entries in ff_cycle_payload / lib.php next to the photos join;
   adapt() in api.js must map them (the photos bug was exactly this: server sent, adapter dropped).
3. UI, all at 390x844:
   - sale sheet: optional "أوزان البوكسات" list (add row: gross + tare) with a live net total.
   - a documents screen (إذن التسليم): buyer, date, species, table of boxes (gross/tare/net), totals,
     signature lines; print button using window.print(); .no-print on the app chrome.
   - per-buyer statement (كشف حساب المشتري): group sales by party, list each sale, kg, amount,
     paid vs آجل, running total owed. Print the same way.
4. Copy: Egyptian colloquial, same voice as the rest. Counts use Counted/NOUN (0 -> مفيش, 2 -> dual).

## Traps already hit (do not repeat)
- adapt() silently drops fields the server sends: check the payload after adding boxes.
- position:fixed inside a screen with an animation = measured against that element. Portal overlays to body.
- index.html is no-cache now; hashed assets immutable. Old bundle URLs die on deploy, so always load
  with a cache-busting query when verifying (?tab=x&cb=N).
- deploy compares content hashes; same-size files still upload.

# Multi-farm plan (queue item 4)

The code takes the first farm row in these places:
- api/lib2.php:6 ff_farm_id() -> SELECT id FROM farms ORDER BY id LIMIT 1
- api/index.php:89 (bootstrap), 119 (cycles POST), 304 + 327 (ponds/obligations POST)
- api/seed.php:18 (fine, seed only)

Plan:
1. ff_migrate: ALTER TABLE sessions ADD COLUMN farm_id INT (try/catch, like the others).
2. ff_farm_id(): read the session's farm_id via ff_token_from_request(); if it is set and the farm
   exists, use it; else fall back to the first farm (so an install with one farm behaves exactly as now).
3. Routes: POST /api/farm {id} switches the session's farm; POST /api/farms {name, place} creates one;
   bootstrap returns `farms` (id, name, place, ponds) + `farmId` so the shell can show a switcher.
4. Replace the four first-farm lookups with ff_farm_id($pdo).
5. UI: the farm name in the header opens a sheet: list of farms + "ضيف مزرعة". Switching reloads the data.
6. Then: use the scratch farm to test the signed partner period (close one, see it render), and ask him
   the open question the parent flagged: can a signed period be reversed, by whom, and with a reason.
   Do not invent that rule and do not leave a test period in his real farm.

## Status after the multi-farm build (d41952a, deployed)
Done and verified on the host: session-scoped current farm, farm list + switcher sheet, add farm,
delete-empty-farm (owner only, refuses the last farm, refuses any farm holding data).
Still open (his decisions, do not guess): reversing a wrongly signed partner period (delete it and
reopen its moves? an opposite entry with a reason? owner only?), and whether a farm that holds data
may ever be deleted. The signed-period test needs a scratch farm with rows in it, which cannot be
removed until one of those two is answered.
Also still open: buyer names on his three old sales, and a print test on paper.

## Both decided by him, built and proven (7 Dec, deployed)
1. A signed partner period is never deleted. Owner only, enforced in the API. The action is
   "رجّع الفترة", it needs a reason (server rejects empty/whitespace), the period row stays marked
   reversed with who, when and why, the moves inside it become open again, the balance recomputes as
   if it had not been settled, and history shows signed then reversed with the reason. Nothing erased.
2. A farm that holds data can be deleted: owner only in the API, the request must carry the farm's
   name typed exactly (compared server-side), the API returns counts first and the screen shows those
   numbers, the farm's photo files are removed from /uploads, and the last farm is still refused.
Proof run, twice, on scratch farms: signed period locked both moves (DELETE -> 409), reversal with a
reason reopened them (DELETE -> 200) with the pill and the reason in the history; empty reason -> 400;
wrong farm name -> 400 "اسم المزرعة مش مطابق"; correct name -> deleted, three photo files gone from
/uploads, his figures identical afterwards.

## Purge sheet (7 Dec, deployed)
The sheet now lists every table the delete removes, built from the API counts rather than a hand-made
string: ponds, cycles, entries (+ how many are sales), photos, partner moves, partner periods, the
partner account itself, workers, machines, feed moves, stocking lots, samples, treatments, water
readings, fuel logs, machine services, power cuts, old settlements, obligations, open accounts,
incidents. Zeros are left out. Fish species are not listed (every farm auto-seeds the same six
defaults) and sale boxes are not listed (sub-rows inside a sale, already counted).

## Feed store: unknown is not negative (7 Dec, deployed)
/api/feed used to return leftKg = kgIn - kgOut - eatenKg even when nothing had ever been recorded in,
which on his farm read -14,500 kg. The screen already showed the empty state, so the lie lived in the
payload, where a reorder alert or a report would have read it. Now: known:false and leftKg:null until
a stock-in exists, per type too, with eatenKg still reported as the fact it is. A negative is still
possible once a load is recorded (the pond ate more than came in), and the screen then says what to do.

## Reorder alert: not built, waiting
Needs his two answers (days from ordering a load to arrival, days of reserve he wants) and main's pick
between counting علف loads (the نقلة entries he already records) as stock in, or a store line when a
load arrives. Do not build it on assumed days.

## Polyculture research (delivered, nothing built)
Egyptian practice: 12,000-15,000 بلطي + ~2,000 طوبار + 300-500 بوري per feddan (asmaknet
https://www.asmaknet.com/practices/133). For his 8 feddans that is 3-4x what he stocked last March,
which is why main sent it to him with a caution about water and aerators; do not plan against those
ratios until he has looked at his own capacity. Cycle close stays untouched until he answers the
species question on his two old stockings (15,000 بلطي in the closed cycle; 7,000 بلطي + 2,000 بوري
in the running one).

## Polyculture: several lots in one pond (7 Dec, built and deployed)
A pond's cycle can now hold more than one stocking lot. Each lot carries its own species, stocking
date, count, entry weight and fingerling price. The pond screen shows a three-figure summary (total
fingerlings, weighted entry weight, total stocking cost), then one row per species, then each lot as
its own block: species · count, date · days in pond · entry g · now g · growth g, fingerling cost
(+per 1000), its share of the pond's running cost (marked تقديري), and its total.

Decisions made where the design was open, and why:

- **The lot is the unit of stocking, not the cycle.** A species added later is a new lot with its own
  date and price, so a pond can be stocked in stages without rewriting the earlier numbers. His two
  existing stockings are already two lots of the running cycle, untouched and still "غير محدد".
- **Running cost is split by fish, not by lot.** Each lot's share of the cycle's non-stocking cost is
  `(cycle cost − stocking cost) × lot count / fish stocked in the cycle`. Feed and everything else are
  recorded per day and per pond, not per species, so the only honest split is the one the data holds:
  how many fish each lot put in. Equal shares per lot would have given a 2,000-fish lot the same claim
  on the feed as a 7,000-fish one. The figure is labelled تقديري on screen because it is a split of a
  pond number, not a measured lot number.
- **A lot can only join a running cycle, never open a second one.** `POST /api/lots` returns 409 when
  the pond already has a running cycle, and the message sends him to the pond screen. That keeps every
  lot inside the cycle that will pool them, so a close cannot leave a lot stranded.
- **Close pools every lot into one cost per kilo.** The close already used the cycle's own totals, so
  the pooling needed no new arithmetic; what changed is that the confirm dialog now says how many lots
  are being pooled (`الدورة فيها N تسكينات، وكلهم هيتجمعوا في تكلفة كيلو واحدة`) instead of leaving him
  to guess. Lots that entered or left at different times are still inside one cycle total, and the
  close never re-splits it afterwards.
- **Single-lot cycles keep the old shape.** `cycleLots` is 1 and the screen renders exactly what it did
  before, so his closed March cycle reads the same as yesterday.
- **Growth per lot comes from the cycle's latest weight sample.** Entry grams are the lot's own; "now"
  grams are the pond's newest sample, because a sample is taken from the pond, not from one species.
  A lot with no entry weight shows growth as unknown rather than as a gain from zero.

## Post-deploy gate: the sweep must be able to fail (7 Dec)
The host answers an unauthenticated request with an HTML bot-challenge page at status 200. A sweep
that only counts status codes therefore reports a clean pass while proving nothing, and one of mine
did exactly that tonight and was reported as proof. `tools/sweep.js` is now the gate, and it fails
loudly in three ways: it self-tests its HTML classifier on the app's own page and fails if the
classifier cannot tell HTML from JSON; it fails if logout does not answer 200; and it fails on any
route that returns a challenge or HTML body, or any status other than 401 without a session. Health
must answer 200 with ok:true. Run it in the cloud browser after the page has loaded once, so the
challenge cookie is already set, and read the verdict, not the status codes.

## الطلعة (harvest day): research and proposed design, NOT built (7 Dec)
Waiting on his correction of the terms before anything is written.

Terms, checked against Egyptian sources:
- نمرة واحد / نمرة اتنين: real and standard. Wholesale bulletins price tilapia daily as
  "بلطي نمرة 1" and "نمرة 2" (agrinewz, 2 Dec 2026: نمرة 1 69-71, نمرة 2 65-68
  https://www.agrinewz.com/1469284). The WorldFish market study that the El-Obour price series comes
  from gives the bands behind those names: tilapia grade 1 = 375-600 g, grade 2 = 250-375 g, grade 3 =
  100-250 g; mullet grade 1 = 250-400 g, grade 2 = 150-250 g (Macfadyen et al. 2012, "The market for
  Egyptian farmed fish", https://hdl.handle.net/1834/27432). Same study notes packaging sold "in
  plastic boxes", which is his box count.
- سوبر: real as the top size grade above نمرة 1, used in trade and at retail ("سمك بلطي سوبر" sold by
  the kilo, e.g. Metro Market). It is not in the El-Obour bulletin, so it is a buyer/farmer word rather
  than a published band.
- شعبي: not confirmed as a size grade. The word is real in aquaculture as "البلطي الشعبي", the ordinary
  local tilapia as opposed to improved/mono-sex strains, so it may be a strain word rather than a grade.
  His answer needed.
- قرميط: real, the Nile catfish Clarias ("القراميط من الأسماك الهامة فى المصايد المصرية", Arabian
  Aquaculture Society 2009; FAO on Clarias rearing in Egyptian ponds). Traded, not usually a polyculture
  species in his area.
- طوبار: real Egyptian cultured species, one of the top three by volume with بلطي and بوري
  (aboutmsr, 16 Nov 2026).
- بوري: real, mullet, graded 1/2 with published bands (above).
- شير: could not confirm any Egyptian pond or market use. The only Arabic hits are Gulf: "سمك الشير" is a
  sea fish whose fishing is restricted in the Gulf. Do not guess.

Design (proposal): grades are his own list per farm, like fish types (name + optional size band + order).
A طلعة holds the day; under it trucks (owner, phone, type تلاجة/براميل, ice, note); under each truck a
line per species and grade with boxes, kg per box, weight, price, amount. Totals per grade by day and by
week, per species, per truck, per owner. Each owner has a visit history. "Message the owner" opens a
prefilled message he sends himself; the app never sends.

## الطلعة: built and deployed (7 Dec), money side held
Live: grades he owns (seeded with his six words: سوبر، نمرة واحد، نمرة اتنين، شعبي، نمرة تلاتة، شر, each
with an optional weight band, editable and deletable), a طلعة day per pond, trucks under it (owner,
phone, تلاجة/براميل, ice, barrels x boxes-per-barrel default 3), lines per species and grade (boxes,
kg per box default 25, weight overridable), day and week totals per grade, per-owner visit history, and
a prefilled WhatsApp message he sends himself.

Deliberately NOT built: price, amount, sale entry, debt. He has not said whether the truck owner pays
on the day or later, and that answer decides the money side. The screen records boxes and kilos only.

شعبي: could not be confirmed as an Egyptian market grade name. Bulletins publish نمرة 1 / نمرة 2 (some
print them as ممتاز / متوسط), and the El-Obour series bands them 375-600 / 250-375 / 100-250 g. شعبي is
therefore his own word and the band is his to set; the screen says "من غير وزن محدد" until he does.

Verification: a real test day on pond ٢ (براميل truck, 10 barrels x 3, lines نمرة واحد · بلطي 18 boxes
and شر · بوري 12 boxes) read 30 بوكسة / 750 كجم with the right per-grade split; deleted afterwards and
his figures re-read unchanged (closed 22 / 411,380 / 458,000 / 7,200 kg; running 9 / 131,425 / 2,250 kg
/ 58.41; partner 23,310 / 15,000 / 8,310; 0 photos; 2 ponds; 2 cycles; 3 lots; 0 طلعات).

## الفلوس في الإيد (اتبنى 7 ديسمبر)
- دفعة (payment): اللي دفع، المبلغ، التاريخ، طريقة الدفع (نقدي/فودافون كاش/تحويل/غير كده)، **والمستلم بالاسم مطلوب** — دفعة من غير مستلم مرفوضة (400).
- الدفعة ممكن تتعلّق بحساب مفتوح (receivable_id): بتقلل اللي عليه، وما بتزيدش عن أصل المبلغ. مسح الدفعة بيرجّع الحساب زي ما كان.
- تسليم (handover): من شخص لشخص، مبلغ وتاريخ. مينفعش نفس الشخص.
- اللي في إيد أي حد = اللي وصل له من دفعات + اللي حد سلّمه − اللي سلّمه. مش مجموع القبض.
- وصل استلام لكل دفعة، ووصل تسليم لكل تسليم: ورقة على الشاشة + صورة PNG من كانفس + كلام جاهز للواتس. التطبيق ما بيبعتش حاجة لوحده.
- المسح بشيت تأكيد التطبيق (askConfirm) مش نافذة المتصفح: نافذة المتصفح بتتقفل لوحدها في المتصفح البعيد، فالمسح ما بيحصلش.
- فاتورة الطلعة: التذييل بقى "عليها حساب 48,300 جنيه" أو "مدفوعة 7 ديسمبر · 48,300 جنيه" — الرقم على الورقة نفسها، مش بس في الإجمالي.


## علف بالأجل + رصيد المورد + تنبيه إعادة الطلب (خطة قبل البناء، 7 ديسمبر)
قراراته: التنبيه قبل 3 أيام، والعربية بتوصل نفس اليوم، فحطة إعادة الطلب = استهلاك 3 أيام حقيقية. والتنبيه يقولها بالشكارة وبالكيلو، والحساب مكتوب على الشاشة زي سطر التعادل.

1) رصيد المورد بدل صفوف ديون منفصلة
- جدول `suppliers` (id, farm_id, name, phone, note) + `feed_loads` مربوطة بالمورد.
- `payables` الموجودة بتفضل زي ما هي: الرصيد بيتحسب منها + من الدفعات المرتبطة بالمورد، عشان الـ 42,000 والـ 6,500 ما يتغيروش في مبلغهم ولا تاريخهم.
- الشاشة: لكل مورد "عليه كام" = مجموع الديون اللي عليه − اللي اتدفع له، وتحتهم الحركات بالتاريخ.

2) كل نقلة علف مربوطة بالدين اللي عملته
- `feed_loads.payable_id` و `payables.feed_load_id` (الاتنين، عشان التتبع يشتغل من أي ناحية).
- من الشكارة في المخزن تعرف الدين، ومن الدين تعرف النقلة.

3) النقلات هي دخول المخزن
- كل نقلة مسجّلة بمبلغ مدفوع = دخول مخزن. مفيش سطر مخزن تاني يتكتب بالإيد.
- النقلة اللي مفيهاش عدد شكاير: المخزن يقول "مش قادر أحسب" (known=false) ولا يخمّن صفر.

4) تنبيه إعادة الطلب (بعد الأرصدة)
- الاستهلاك اليومي = مجموع الكيلو من النقلات الحقيقية ÷ عدد الأيام اللي بين أول وأخر نقلة (مش رقم ثابت).
- حطة الطلب = استهلاك 3 أيام × 3 (نفس اليوم) = 3 أيام استهلاك.
- يطلع بالشكارة وبالكيلو، ومعاه السطر: "بتاكل X كجم في اليوم، عندك Y كجم، يعني Z يوم، والطلب بيوصلك نفس اليوم، فاطلب عند 3 أيام".
- لو مفيش نقلات كفاية: "مش قادر أحسب لسه" — مفيش رقم مخترع.

## مناوبة المية (اتبنى 7 ديسمبر، كوميت 6388901 + b207939)
- جدول `water_turns`: تاريخ + من/لحد (HH:MM نص ساعة) + source + note + answer('arrived'/'missed'/NULL) + answered_at/by + kind('turn'/'none').
- `kind='none'` محجوز للسدة الشتوية: العمود موجود، مفيش واجهة. لو اتبنى، ما يغيّرش شكل السجل.
- مناوبة ما اتجاوبتش ما بتتحسبش وصلت ولا ماوصلتش: بتتقري "محدش قال وصلت ولا لأ" في كل مكان.
- الرد بيتسجل بـ ff_now() (UTC) وبيتعرض بساعة الجهاز (timeAr في format.jsx).
- ترتيب بطاقة الرئيسية (WaterTurn.jsx): مناوبة وقتها من غير رد → مناوبة عدّت من غير رد (آخر 3 أيام بس) → الجاية → اللي اتجاوبت.
- المصدر اختيار (الترعة/ماكينة/تاني، افتراضي الترعة) — اتعرض على الأب لو عايز كتابة حرة.
- `water_readings.turn_id` بيربط القراية بمناوبتها؛ الاختيار في ورقة القراية في Pond.jsx.
- الشاشة: screens/Water.jsx (tab=water، في قايمة الأقسام). بطاقة الرئيسية: components/WaterTurn.jsx.
- حسبة الوقت بتتعمل على الجهاز مش على السيرفر (السيرفر UTC، المزرعة +2) — عشان كده مفيش مشاكل توقيت.

## الحلقة والسعر (اتبنى 7 ديسمبر، كوميت 90eb796 + 68773d7)
- `harvest_trucks.broker` + `commission_pct` + `commission_flat`. العمولة بتتحسب من إجمالي العربية وقت القراءة (ff_harvests)، والصافي `net` رقم لوحده. مسار الحفظ: POST /api/harvest-trucks/{id} بجسم فيه `broker` (قبل منطق paid/empty).
- **قرار لسه معاه**: العمولة مش بند تكلفة في الدورة، فربح الدورة وتكلفة الكيلو ما بيشيلوهاش. لو طلبها تكلفة، تتحول لبند زي نصيب العامل.
- `ff_grade_prices`: سعر كل درجة من سطور الطلعة، بيتحول لكيلو (سطر على البوكسة = المبلغ ÷ الكجم)، متوسط 30 يوم مقابل الـ30 اللي قبلها، آخر 6 أسعار.
- `ff_buyers`: المشتري من العربيات + استحقاقها (paid_amount بيدعم الدفع الجزئي). `ff_brokers`: تجميع لكل سمسار.
- الشاشة: screens/Prices.jsx (tab=prices، الأقسام ← الحلقة والسعر). زرار "الحلقة" في سطر العربية في Harvest.jsx.
- **البحث**: سعر السوق اليومي بالدرجة موجود (نشرة العبور: بلطى 1/2/فلية) بس هش: الموقع الرسمي مش جدول ثابت، النسخة اللي فيها جدول ناقصة أيام (3 و6 و7 ديسمبر مفيش صفحات)، الأخبار مقالات بكلام. اتقرر نسيبها بره لحد ما يطلب. لو طلب: قراية يدوية مرة في اليوم من المتصفح، وتتعرض كمرجع منفصل اسمه "نشرة العبور"، ممنوع تختلط بأسعاره.

## العمال والغفير (اتبنى 7 ديسمبر، كوميت 53de4c8 + 3206736)
- `workers.role` (عامل/غفير/فني) + `workers.phone` + `workers.pay_kind` (month/day/sale_pct). `ff_workers` بيرجّع role, phone, payKind, rate, accrued (null للي باليوم), due, known, shares/salesCount/salesTotal, incidents/incidentValue, payments.
- الحادثة لازم تكون على اسم عامل: POST /api/incidents بيرفض من غير `worker_id`، وبيعمل بند الخسارة في نفس اللحظة بـ worker_id و party = اسم العامل، وبيحفظ `incidents.entry_id`.
- الحوادث القديمة اللي من غير عامل: POST /api/incidents/{id} بـ `worker_id` بيعيّنها (و`worker_id: 0` بيشيل الاسم). ما بنخترعش عامل. الحوادث التلاتة بتوعه لسه من غير عامل، والتعيين بتاعه.
- ورقة الخسارة في entries.jsx بقى أول سؤال فيها "الحادثة على اسم مين؟" (مطلوب)، ومفيش خانة صورة للخسارة، وبتمر على addIncident.
- نصيب العامل من البيعة بند تكلفة لوحده (category "نصيب عامل")، بيطلع من `entries.worker_id` + `worker_pct` وقت تسجيل البيعة، فربح الدورة وتكلفة الكيلو بيشيلوه.
- شاشة العمال (tab=workers): وظيفة + طريقة الأجر + 3 أرقام (نصيبه من البيع / اتدفع له / حوادث على اسمه). اللي باليوم بسبب مجهول بيكتب "مش معروف" مش صفر.
- **إصلاح 3206736**: `if ($r === 'incidents')` ما كانش بيمنع الـ id، فـ POST /api/incidents/{id} كان بيقع في مسار الإنشاء ويرفض بـ"اكتب نوع الحادثة" — يعني تعيين العامل ما كانش بيتحفظ من الشاشة أصلاً. بقى `&& !$id`.
- `deploy_one.py`: رفع ملف واحد بس مع نسخة محفوظة (rollback/<stamp>/...) — لأن deploy_site.py الكامل بيعدي الـ120 ثانية.

## التجفيف والجير (اتبنى 7 ديسمبر، كوميت ff224e3 + 581c856 + bcb1830)
- جدول `pond_dryings`: pond_id + from_date (أول يوم قفلة) + to_date (آخر يوم تجفيف) + ready_date (اليوم اللي بقى جاهز) + treatments (نص حر: جير، شمس، ملح…) + cost + note.
- الأيام اللي الحوض قعدها فاضي = من from_date لحد التسكين اللي بعده، أو للنهاردة لو لسه فاضي. `daysReady` = من القفلة ليوم الجاهزية. مفيش رقم مخترع: لو مفيش تاريخ جاهزية بيقول "—".
- "الحوض فاضي دلوقتي" = آخر قفلة على كل حوض ولسه مفيش تسكينة بعد تاريخها. بيطلع في أول شاشة التجفيف بعدد الأيام، وبيتقري "جاهز ومستني التسكين" لو الجاهزية اتسجلت.
- `stocking_lots.drying_id`: التسكينة بتتعلّم على القفلة اللي قبلها من شيت التسكينة (اختيار "الحوض كان قافل قبله؟")، و`dryingDays` بيطلع في كارت التسكين: "الحوض كان قافل 11 يوم قبل التسكين".
- الشاشة: screens/Drying.jsx (tab=dryings، الأقسام ← التجفيف والجير). قسم التجفيف كمان في شاشة الحوض، وبيبان للحوض اللي واقف فاضي من غير دورة شغالة.
- **قرار لسه معاه**: تكلفة التجفيف بتتسجل على القفلة، ومش بتدخل في تكلفة أي دورة (مكتوب جنبها على الشاشة). لو قال تتحسب على الدورة اللي بعدها، تتحول لبند في السجل زي نصيب العامل.
- إصلاحين أثناء التجربة: قسم التجفيف كان جوه فرع "الدورة الشغالة" فالحوض الفاضي ما كانش بيوريه (bcb1830)، والأيام بقت بتتعدى بـ Counted (يوم/يومين/أيام) مش نص متبني بالإيد.

## الدين على الآجل (اتبنى 7 ديسمبر، كوميت 3f13b0e + b8fb07a + 35745ae)
- `entries.receivable_id` / `entries.payable_id` و`receivables.entry_id` / `payables.entry_id`: الحركة بقت مربوطة بالدين اللي عملته.
- POST /api/entries: بيعة أو نقلة بـ `credit` بقت لازم `party` ("اكتب اسم المشتري — الآجل لازم يبقى على اسم حد"). البيعة بتعمل receivable، والنقلة بتعمل payable بقيمة البضاعة + النقل، والـ id بيتحفظ على الحركة. `due_date` اختياري.
- DELETE /api/entries: بيشيل الدين المربوط، لكن لو `paid_amount > 0` بيرفض 409 "الحساب اللي الحركة دي عملته عليه دفعات. اقفله أو شيل الدفعة الأول" و**ما بيمسحش الحركة**.
- **باج اتصلح (b8fb07a)**: الحماية كانت بعد مسح الحركة، فالرفض كان بيحصل والحركة تكون راحت والدين معلق. القاعدة: الحماية قبل أي كتابة.
- `ff_dues` بيرجّع total/paid/entryId/cycleId جنب amount (amount = الفاضل)، و`ff_cycle_payload` بيضيف debtKind/debtTotal/debtLeft لكل حركة. شاشة الفلوس بتكتب "من غير ميعاد محدد" و"اتقبض منه X" للحساب اللي من غير تاريخ.

## مسح مورد فاضي (كوميت ac01838)
- DELETE /api/suppliers/{id}: بيرفض 409 لو عليه ديون أو نقلات (بالاسم أو بالـ id)، وينفع بس للمورد اللي رصيده صفر. الزر "شيل المورد" في Suppliers.jsx بيظهر في الحالة دي بس.
- السبب: نقلة آجل كانت بتفتح صف مورد، ولما الحركة تتشال المورد يفضل واقف بـ 0 من غير طريقة تشيله.

## صورة المزرعة (كوميت b02a0a3 + 451580f)
- `farms.photo` (اسم الملف في /uploads). POST /api/farm-photo (multipart `file`، لحد 3 ميجا، jpg/png/webp) و DELETE /api/farm-photo. الصورة القديمة بتتشال بعد ما الجديدة تتحفظ.
- الفرونت: خانة في أول الرئيسية (FarmPhoto في Home.jsx). الصورة بتتصغّر على الجهاز (أكبر ضلع 1400، jpeg 0.82) قبل الرفع عشان الشبكة، والاختيار من الكاميرا أو المعرض (مفيش `capture` عشان مايتقفلش على الكاميرا).
- `adapt()` لازم يمرّر `farm.photo` — وإلا الخانة تفضل فاضية والصور تترفع من غير ما تبان.

## كشف حساب طرف واحد (كوميت b988148)
- GET /api/statement?who=NAME: بيرجّع side (in/out)، lines[{date,label,note,debit,credit,kind,balance}]، totalDebit/totalCredit/balance.
- المصادر: بيوع `entries.party` (الآجل debit، الكاش debit+credit)، حسابات receivables اللي من غير entry_id، الدفعات المربوطة بحساب باسمه، ديونه في payables (+ paid_amount)، ونقلات العلف الكاش اللي من غير payable.
- القاعدة: payables هي مصدر الدين للمورد (مش حركة النقلة) عشان مايتحسبش مرتين. الرصيد = debit − credit، وموجب = عليه (عميل) أو له (مورد).
- الشاشة: screens/Statement.jsx، مسار `tab=statement:<الاسم مُكوَّد>` (App.jsx زي مسار الحوض). بتتفتح من كارت الحساب في الفلوس ومن "كشف الحساب" في كارت المورد.

## الكهربا (كوميت 4a8a396)
- `EXPENSE_CATS` في lib/entries.jsx بقى فيه "كهربا" بعد سولار. السيرفر مابيتحققش من التصنيف (نص حر)، فالحركات القديمة اللي في "أخرى" مابتتنقلش لوحدها.

## الشغل البصري (كوميت 9afde9e + d5cdf68)
- `Icon.jsx` بياخد string أو array من المسارات، نفس الشبكة 24 والخط 1.7. اتزود: drop, sun, motor, wallet, paper, bolt, drum, pill, clock.
- الأقسام: مناوبة المية = drop، الموتيرات = motor، التجفيف = sun، الفلوس في الإيد = wallet، أوراق البيع = paper.
- EmptyState: أيقونة 32 جوّه مربع بدرجة ألوان + دايرة جوّاه، والسطر الإرشادي زي ما هو.
- الأرقام الأول: مبالغ الحسابات في الفلوس والموردين 17px، الاسم والتاريخ أصغر.
- مفيش أي صورة أو خط أيقونات من الشبكة: كله SVG جوّه الباندل.

## القبض والدفع على إيد واحد (كوميت ad5b52d)
- قاعدة صاحب المشروع: الفلوس في الإيد لكل واحد، والقبض بيتسجل باسم اللي استلم في إيده، والتسليم بينقل بين الناس. فالقبض بيدخل إيد اللي استلم، والدفع لمورد بيطلع من إيد اللي دفع.
- `payments.payable_id` + `payments.direction` ('in'|'out'). POST /api/payments: `receivable_id` = قبض (in)، `payable_id` = دفع لمورد (out، بيزوّد payables.paid_amount). `received_by` هو الإيد في الحالتين (لازم يتكتب).
- DELETE /api/payments بيرجّع الـ paid_amount للحساب (قبض) أو الدين (دفع) زي ما كان.
- `ff_cash_hands`: in → received، out → paid، و inHand = received + taken − handedOver − paid. كله محسوب من الدفعات، مفيش رصيد مخزّن، فمسح الدفعة بيرجّع الإيد لوحده.
- الفرونت: `recordCollection` / `recordSupplierPayment` في lib/api.js، وشيت "سجّل قبض"/"سجّل دفع" في Money.jsx بقى فيه "مين استلم/دفع الفلوس في إيده؟" (مطلوب) + التاريخ. شاشة الفلوس في الإيد بتكتب "دفع لموردين X".
- الطريق القديم `settleDue` (POST /api/receivables|payables/{id} بـ paid_amount) لسه موجود في السيرفر بس الشاشة مابقتش بتستخدمه: كان بيزوّد المدفوع من غير دفعة ولا تاريخ ولا إيد.
