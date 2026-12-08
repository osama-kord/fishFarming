#!/usr/bin/env python3
"""يمسح مجلد /htdocs/preview بالكامل (ملفات ومجلدات)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import deploy_site as ds


def walk(ftp, path):
    files, dirs = [], []
    try:
        for name, facts in ftp.mlsd(path):
            if name in (".", ".."):
                continue
            if facts.get("type") == "dir":
                dirs.append(name)
            else:
                files.append(name)
    except Exception:
        # fallback: NLST
        for name in ftp.nlst(path):
            base = name.rsplit("/", 1)[-1]
            if base in (".", ".."):
                continue
            try:
                ftp.cwd(path + "/" + base)
                ftp.cwd(path)
                dirs.append(base)
            except Exception:
                files.append(base)
    for f in files:
        ftp.delete(path + "/" + f)
    for d in dirs:
        walk(ftp, path + "/" + d)
        ftp.rmd(path + "/" + d)


def main():
    ftp = ds.connect()
    root = "/htdocs/preview"
    walk(ftp, root)
    try:
        ftp.rmd(root)
        print("removed", root)
    except Exception as e:
        print("rmd failed:", e)
    try:
        print("listing /htdocs:", [n for n, f in ftp.mlsd("/htdocs")])
    except Exception as e:
        print("listing failed:", e)
    ftp.quit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
