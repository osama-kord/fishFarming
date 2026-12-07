#!/usr/bin/env python3
"""رفع على مراحل: الملفات الجديدة الأول، وindex.html آخر حاجة.

deploy_site.py بيرفع الـ index.html الأول وبعده الـ assets، ولو الاتصال قطع في النص
الصفحة بتشاور على ملف لسه ما وصلش. هنا الترتيب مقلوب: assets، وبعدها api، وبعدها
index.html، وفي الآخر نشيل الـ assets القديمة اللي محدش بيشاور عليها.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import deploy_site as ds


def main():
    ds.assemble()
    print("assembled:", ds.DEPLOY, flush=True)
    ftp = ds.connect()
    assets = os.path.join(ds.DEPLOY, "assets")
    changed = ds.sync(ftp, assets, "htdocs/assets")
    print("assets:", [(c[0], c[1], c[2]) for c in changed], flush=True)
    changed = ds.sync(ftp, os.path.join(ds.DEPLOY, "api"), "htdocs/api")
    print("api:", [(c[0], c[1], c[2]) for c in changed], flush=True)
    # index.html آخر واحد: من اللحظة دي الصفحة بتشاور على الباندل الجديد اللي بقى مرفوع
    changed = ds.sync(ftp, ds.DEPLOY, "htdocs")
    print("root (index.html آخر واحد):", [(c[0], c[1], c[2]) for c in changed], flush=True)
    # شيل الباندلات القديمة بعد ما الصفحة بقت على الجديد
    keep = set(os.listdir(assets))
    removed = []
    for name in ds.remote_list(ftp, "/htdocs/assets"):
        if name not in keep:
            ftp.delete("/htdocs/assets/" + name)
            removed.append(name)
    print("removed old assets:", removed, flush=True)
    ftp.quit()
    print("done", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
