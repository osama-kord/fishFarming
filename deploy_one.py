#!/usr/bin/env python3
"""رفع ملف واحد بس على السيرفر، مع نسخة محفوظة من الملف الشغال قبله.

الاستخدام: python3 deploy_one.py api/index.php [remote/path]
لو الملف اللي على السيرفر مختلف، بيتحفظ في rollback/<stamp>/ وبعدها بيترفع.
الرجوع بأمر واحد: python3 deploy_site.py --restore /htdocs/api/index.php
"""
import hashlib, os, sys, time
import ftplib

ROOT = "/downloads/fishfarm"
HOST = "ftpupload.net"
VDIR = "/home/sandbox/.vault/infinityfree-ftp-if0-43638361-3525f8"
ROLLBACK = os.path.join(ROOT, "rollback")
STAMP = time.strftime("%Y%m%d-%H%M%S")


def connect():
    def rd(n):
        with open(os.path.join(VDIR, n)) as f:
            return f.read().strip()
    ftp = ftplib.FTP()
    ftp.connect(HOST, 21, timeout=60)
    ftp.login(rd("username"), rd("password"))
    ftp.set_pasv(True)
    return ftp


def sha(b):
    return hashlib.sha256(b).hexdigest()


def main():
    local_rel = sys.argv[1]
    lp = os.path.join(ROOT, local_rel)
    rp = sys.argv[2] if len(sys.argv) > 2 else "/htdocs/" + local_rel.replace(os.sep, "/")
    with open(lp, "rb") as f:
        new = f.read()
    ftp = connect()
    old = bytearray()
    try:
        ftp.retrbinary("RETR " + rp, old.extend)
    except ftplib.error_perm as e:
        print("مش لاقي الملف على السيرفر:", e)
        return 1
    old = bytes(old)
    if sha(old) == sha(new):
        print("الملف على السيرفر هو هو، مش محتاج رفع")
        ftp.quit()
        return 0
    saved = os.path.join(ROLLBACK, STAMP, rp.lstrip("/").replace("/", os.sep))
    os.makedirs(os.path.dirname(saved), exist_ok=True)
    with open(saved, "wb") as f:
        f.write(old)
    print("نسخة محفوظة:", saved, os.path.getsize(saved), "بايت")
    with open(lp, "rb") as f:
        ftp.storbinary("STOR " + rp, f)
    check = bytearray()
    ftp.retrbinary("RETR " + rp, check.extend)
    ok = sha(bytes(check)) == sha(new)
    ftp.quit()
    print("اترفع", rp, len(new), "بايت — المطابقة:", ok)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
