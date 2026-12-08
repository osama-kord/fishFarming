import sys

def patch(path, pairs):
    s = open(path, encoding='utf-8').read()
    for old, new in pairs:
        if old not in s:
            print('FAIL', path, '->', old[:60]); sys.exit(1)
        s = s.replace(old, new, 1)
    open(path, 'w', encoding='utf-8').write(s)
    print('patched', path)

# 1) العمال: سطر الأزرار يلف بدل ما يخرج بره الكارت
patch('frontend/src/screens/Workers.jsx', [
    ('<div className="mt-2.5 flex items-center gap-2">',
     '<div className="mt-2.5 flex flex-wrap items-center gap-2">'),
])

# 2) الفلوس: الكارتين يبقوا عمود واحد لما الخط يكبر
patch('frontend/src/screens/Money.jsx', [
    ('<div className="grid grid-cols-2 gap-2 px-5">',
     '<div className="ff-stats2 grid grid-cols-2 gap-2 px-5">'),
])

# 3) الشريك: تلاتة أعمدة ضيقة على 22 — نستخدم شبكة ff-stats اللي بتقلب عمودين
patch('frontend/src/screens/Partner.jsx', [
    ('<div className="mt-3 grid grid-cols-3 gap-2 border-t border-line-2 pt-3">',
     '<div className="ff-stats mt-3 border-t border-line-2 pt-3">'),
    ('<div className={`grid h-8 w-8 flex-none place-items-center rounded-lg text-[0.7778rem] font-extrabold ${',
     '<div className={`grid min-h-8 min-w-8 flex-none place-items-center rounded-lg px-1 text-[0.7778rem] font-extrabold ${'),
])

# 4) CSS: فرق الأعمدة في ff-stats يضيق شوية (رقم الحوض كان بيزيد 4px)، وشبكة الفلوس عمود واحد على الخط الكبير
patch('frontend/src/index.css', [
    ('.ff-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem .9rem; }',
     '.ff-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem .55rem; }\n'
     '[data-fs="large"] .ff-stats2 { grid-template-columns: minmax(0, 1fr); }'),
])
