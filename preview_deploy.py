#!/usr/bin/env python3
"""نسخة تجريبية للمراجعة بس: بيبني الشاشات بـ base=/preview/ و API=/api ويرفعها في /htdocs/preview/.
السايت الحي ما بيتلمسش. بعد الموافقة بتتشال."""
import os, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import deploy_site as ds

ROOT = ds.ROOT
OUT = os.path.join(ROOT, "frontend/dist-preview")


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    env = dict(os.environ, VITE_API_BASE="/api")
    subprocess.run(["npx", "vite", "build", "--base=/preview/", "--outDir", "dist-preview"],
                   cwd=os.path.join(ROOT, "frontend"), check=True, env=env)
    ftp = ds.connect()
    try:
        try: ftp.mkd("/htdocs/preview")
        except Exception: pass
        def ensure(remote):
            try: ftp.mkd(remote)
            except Exception: pass
        for base, dirs, files in os.walk(OUT):
            rel = os.path.relpath(base, OUT).replace(os.sep, "/")
            remote_dir = "/htdocs/preview" + ("" if rel == "." else "/" + rel)
            ensure(remote_dir)
            for f in files:
                with open(os.path.join(base, f), "rb") as fh:
                    ftp.storbinary(f"STOR {remote_dir}/{f}", fh)
            for d in dirs:
                ensure(remote_dir + "/" + d)
        print("uploaded to /htdocs/preview")
    finally:
        ftp.quit()


main()
