import sys

# 1) PHP: cascade delete the incident row with its entry
p = 'api/index.php'
s = open(p, encoding='utf-8').read()
old = "        $pdo->prepare('DELETE FROM sale_boxes WHERE entry_id = ?')->execute([$id]);\n        $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([$id]);"
new = ("        $pdo->prepare('DELETE FROM sale_boxes WHERE entry_id = ?')->execute([$id]);\n"
       "        // الحادثة اللي الحركة دي طلعت منها تمسح معاها، وإلا تفضل في شاشة الكوارث لوحدها\n"
       "        $pdo->prepare('DELETE FROM incidents WHERE entry_id = ? AND farm_id = ?')->execute([$id, $farmId]);\n"
       "        $pdo->prepare('DELETE FROM entries WHERE id = ?')->execute([$id]);")
if old not in s:
    print('FAIL php anchor'); sys.exit(1)
s = s.replace(old, new, 1)
open(p, 'w', encoding='utf-8').write(s)
print('php patched')

# 2) ui.jsx: two-step delete state + red delete button in the sheet footer
p = 'frontend/src/components/ui.jsx'
s = open(p, encoding='utf-8').read()
a = "  const [busy, setBusy] = useState(false)"
if a not in s:
    print('FAIL busy anchor'); sys.exit(1)
s = s.replace(a, a + "\n  // المسح خطوتين: أول دوسة بتسلّح الزرار، والتانية بتمسح\n  const [delArmed, setDelArmed] = useState(false)", 1)
b = "      setValues(init); setErrors({}); setBusy(false); setSpec(next)"
if b not in s:
    print('FAIL reset anchor'); sys.exit(1)
s = s.replace(b, "      setValues(init); setErrors({}); setBusy(false); setDelArmed(false); setSpec(next)", 1)
c = '        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">'
if c not in s:
    print('FAIL footer anchor'); sys.exit(1)
btn = """        {spec.onDelete ? (
          <button type="button" disabled={busy}
            onClick={async () => {
              if (!delArmed) { setDelArmed(true); return }
              setBusy(true)
              try { await spec.onDelete(); close(null) } catch (err) { setBusy(false); setDelArmed(false); showToast(err?.message || 'مش قادر أمسح دلوقتي', 'error') }
            }}
            className={`mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border text-[0.8889rem] font-extrabold disabled:opacity-60 ${
              delArmed ? 'border-clay bg-clay text-clay-ink' : 'border-clay/50 bg-clay-soft text-clay'}`}>
            <Icon name="x" size={15} /> {delArmed ? 'متأكد؟ دوس تاني وامسح' : (spec.deleteLabel || 'امسح الحركة')}
          </button>
        ) : null}
"""
s = s.replace(c, btn + c, 1)
open(p, 'w', encoding='utf-8').write(s)
print('ui patched')

# 3) entries.jsx: wire delete into the entry edit sheet
p = 'frontend/src/lib/entries.jsx'
s = open(p, encoding='utf-8').read()
d = "import { addEntry, updateEntry, addFishType, addLot, uploadPhoto, addIncident, listField } from './api'"
if d not in s:
    print('FAIL entries import anchor'); sys.exit(1)
s = s.replace(d, "import { addEntry, updateEntry, deleteEntry, addFishType, addLot, uploadPhoto, addIncident, listField } from './api'", 1)
e = "    submitLabel: 'احفظ التعديل',"
if e not in s:
    print('FAIL submit anchor'); sys.exit(1)
s = s.replace(e, """    submitLabel: 'احفظ التعديل',
    deleteLabel: 'امسح الحركة',
    onDelete: async () => {
      await deleteEntry(entry.id)
      showToast('اتشالت الحركة')
      if (onSaved) onSaved()
    },""", 1)
open(p, 'w', encoding='utf-8').write(s)
print('entries patched')
