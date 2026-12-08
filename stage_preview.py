#!/usr/bin/env python3
"""ستيجنغ كامل تحت /htdocs/preview: الفرونت + الـapi الجديد، على نفس الداتا.
السايت الحي ما بيتلمسش. بيتشال بعد الاختبار."""
import os, shutil, subprocess, sys
sys.path.insert(0, "/downloads/fishfarm")
import deploy_site as ds

ROOT = ds.ROOT
OUT = os.path.join(ROOT, "frontend/dist-preview")

def main():
    ds.build()
    ds.assemble()
    shutil.rmtree(OUT, ignore_errors=True)
    env = dict(os.environ, VITE_API_BASE="/preview/api")
    subprocess.run(["npx", "vite", "build", "--base=/preview/", "--outDir", "dist-preview"],
                   cwd=os.path.join(ROOT, "frontend"), check=True, env=env)
    ftp = ds.connect()
    try:
        try: ftp.mkd("/htdocs/preview")
        except Exception: pass
        def ensure(remote):
            try: ftp.mkd(remote)
            except Exception: pass
        # api
        api_src = os.path.join(ds.DEPLOY, "api")
        ensure("/htdocs/preview/api")
        for f in sorted(os.listdir(api_src)):
            p = os.path.join(api_src, f)
            if os.path.isfile(p):
                with open(p, "rb") as fh:
                    ftp.storbinary(f"STOR /htdocs/preview/api/{f}", fh)
        # config.php الحقيقي (مش في الريبو) — نسخة للستيجنغ بس، وبتتمسح مع البريفيو
        import io as _io
        try:
            buf = _io.BytesIO()
            ftp.retrbinary('RETR /htdocs/api/config.php', buf.write)
            ftp.storbinary('STOR /htdocs/preview/api/config.php', _io.BytesIO(buf.getvalue()))
        except Exception as e:
            print('config copy failed:', e)
        # frontend: الأصول الأول و index.html في الآخر، عشان لو الرفع قطع في النص
        # السايت يفضل على النسخة القديمة الشغالة بدل ما يشاور على ملف لسه ما وصلش
        dirs = [(b, fs) for b, _, fs in os.walk(OUT)]
        dirs.sort(key=lambda t: os.path.relpath(t[0], OUT) == ".")
        for base, files in dirs:
            rel = os.path.relpath(base, OUT).replace(os.sep, "/")
            remote_dir = "/htdocs/preview" + ("" if rel == "." else "/" + rel)
            ensure(remote_dir)
            for f in sorted(files, key=lambda x: (x in ("index.html", "sw.js"), x)):
                with open(os.path.join(base, f), "rb") as fh:
                    ftp.storbinary(f"STOR {remote_dir}/{f}", fh)
        print("staged /htdocs/preview (api + frontend)")
    finally:
        ftp.quit()

main()
