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
