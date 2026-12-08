#!/usr/bin/env python3
"""Build the frontend, assemble the upload set into deploy/root, and sync it to the host.

Upload set = what the app needs to run:
  index.html + assets/  from the vite build
  api/*.php, api/.htaccess, api/test/totals.php from the repo (api/config.php is host-only, never touched)
  uploads/.htaccess, .htaccess from deploy/root
Remote assets/ files that are not in the new build are deleted (old bundles).
"""
import ftplib, hashlib, os, shutil, subprocess, sys, time

ROOT = "/downloads/fishfarm"
DEPLOY = os.path.join(ROOT, "deploy/root")
DIST = os.path.join(ROOT, "frontend/dist")
HOST = "ftpupload.net"
VDIR = "/home/sandbox/.vault/infinityfree-ftp-if0-43638361-3525f8"


def build():
    subprocess.run(["npx", "vite", "build"], cwd=os.path.join(ROOT, "frontend"), check=True)


def assemble():
    os.makedirs(os.path.join(DEPLOY, "api/test"), exist_ok=True)
    if os.path.isdir(DIST):
        shutil.rmtree(DIST + ".old", ignore_errors=True)
    # frontend
    # كل اللي البيلد طلعه: index.html + assets + fonts + icons + manifest + sw.js
    for name in os.listdir(DIST):
        src = os.path.join(DIST, name)
        dst = os.path.join(DEPLOY, name)
        if os.path.isdir(src):
            shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)
    # api: everything the repo has except the host-owned config
    # السكربتات اللي بتتشغّل من السيرفر (seed) ما تطلعش على النت: أي حد يفتحها من غير حساب
    CLI_ONLY = {"config.php", "seed.php"}
    for name in os.listdir(os.path.join(ROOT, "api")):
        src = os.path.join(ROOT, "api", name)
        if name in CLI_ONLY:
            continue
        if os.path.isfile(src):
            shutil.copy2(src, os.path.join(DEPLOY, "api", name))
    # api/test هو سكربت بيتشغّل من السيرفر (php api/test/totals.php)، مش حاجة تتحط على النت:
    # لو اتحط، أي حد يفتحه من غير حساب ويشوف أرقام المزرعة.
    for stale in (os.path.join(DEPLOY, "api/test"),):
        shutil.rmtree(stale, ignore_errors=True)


def connect():
    def rd(n):
        with open(os.path.join(VDIR, n)) as f:
            return f.read().strip()
    ftp = ftplib.FTP()
    ftp.connect(HOST, 21, timeout=60)
    ftp.login(rd("username"), rd("password"))
    ftp.set_pasv(True)
    return ftp


def remote_size(ftp, path):
    try:
        return ftp.size(path)
    except ftplib.error_perm:
        return None


def sha_local(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def same_content(ftp, lp, rp):
    """Size alone is not enough: two builds of index.html can be the same length."""
    size = os.path.getsize(lp)
    if remote_size(ftp, rp) != size:
        return False
    buf = bytearray()
    try:
        ftp.retrbinary("RETR " + rp, buf.extend)
    except ftplib.error_perm:
        return False
    return hashlib.sha256(bytes(buf)).hexdigest() == sha_local(lp)


def remote_list(ftp, path):
    try:
        return [n for n, f in ftp.mlsd(path) if f.get("type") == "file"]
    except Exception:
        return []


# كل ملف بيتكتب فوق نسخة شغالة على السيرفر، النسخة دي بتتحفظ قبل الرفع.
# من غير php على الجهاز اللي بيرفع، الملف الواحد اللي فيه غلطة syntax بيوقف التطبيق كله،
# فلازم يبقى فيه ملف شغال محفوظ نرجع له بأمر واحد.
ROLLBACK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "rollback")
STAMP = time.strftime("%Y%m%d-%H%M%S")
KEPT = []


def snapshot(ftp, rp):
    local = os.path.join(ROLLBACK, STAMP, rp.lstrip("/").replace("/", os.sep))
    os.makedirs(os.path.dirname(local), exist_ok=True)
    buf = bytearray()
    ftp.retrbinary("RETR " + rp, buf.extend)
    with open(local, "wb") as f:
        f.write(bytes(buf))
    return local


def restore(rp):
    if not os.path.isdir(ROLLBACK):
        print("مفيش نسخ محفوظة")
        return 1
    for stamp in sorted(os.listdir(ROLLBACK), reverse=True):
        local = os.path.join(ROLLBACK, stamp, rp.lstrip("/").replace("/", os.sep))
        if os.path.isfile(local):
            ftp = connect()
            with open(local, "rb") as f:
                ftp.storbinary("STOR " + rp, f)
            ftp.quit()
            print(f"رجعت {rp} من نسخة {stamp} ({os.path.getsize(local)} بايت)")
            return 0
    print(f"مفيش نسخة محفوظة لـ {rp}")
    return 1


def sync(ftp, local_dir, remote_dir, delete_extras=False, quiet=False):
    changed = []
    # ترتيب الرفع: الأصول (assets/fonts/icons) الأول و index.html في الآخر.
    # لو النت قطع في النص، السايت يفضل على النسخة القديمة الشغالة بدل ما يشاور على ملف لسه ما وصلش.
    walk = [(d, f) for d, _, f in os.walk(local_dir)]
    walk.sort(key=lambda t: os.path.relpath(t[0], local_dir) == ".")
    for dirpath, files in walk:
        rel = os.path.relpath(dirpath, local_dir)
        rdir = "/" + (remote_dir if rel == "." else remote_dir + "/" + rel.replace(os.sep, "/"))
        try:
            ftp.cwd(rdir)
        except ftplib.error_perm:
            ftp.mkd(rdir)
            ftp.cwd(rdir)
        for fn in sorted(files, key=lambda f: (f in ("index.html", "sw.js"), f)):
            lp = os.path.join(dirpath, fn)
            rp = rdir + "/" + fn
            size = os.path.getsize(lp)
            rs = remote_size(ftp, rp)
            if same_content(ftp, lp, rp):
                continue
            if rs is not None:
                KEPT.append(snapshot(ftp, rp))
            with open(lp, "rb") as f:
                ftp.storbinary("STOR " + rp, f)
            changed.append((rp, rs, size))
            time.sleep(0.2)
    if delete_extras:
        keep = {f for f in os.listdir(local_dir) if os.path.isfile(os.path.join(local_dir, f))}
        for rn in remote_list(ftp, "/" + remote_dir):
            if rn not in keep:
                ftp.delete("/" + remote_dir + "/" + rn)
                changed.append(("/" + remote_dir + "/" + rn, "deleted", 0))
    return changed


def main():
    if "--restore" in sys.argv:
        rp = sys.argv[sys.argv.index("--restore") + 1]
        return restore(rp)
    do_build = "--no-build" not in sys.argv
    if do_build:
        print("building…", flush=True)
        build()
    assemble()
    print("assembled deploy/root:", flush=True)
    ftp = connect()
    changed = sync(ftp, DEPLOY, "htdocs")
    # assets/ is a single flat dir: drop anything the new build does not use
    changed += sync(ftp, os.path.join(DEPLOY, "assets"), "htdocs/assets", delete_extras=True)
    # نسخة قديمة اترفعت قبل كده: تتشال من السيرفر
    for gone in ("/htdocs/api/test/totals.php", "/htdocs/api/seed.php"):
        try:
            ftp.delete(gone)
            changed.append((gone, "deleted", 0))
        except ftplib.error_perm:
            pass
    try:
        ftp.rmd("/htdocs/api/test")
    except ftplib.error_perm:
        pass
    ftp.quit()
    for rp, old, new in changed:
        print(f"  {rp}: {old} -> {new}")
    print(f"{len(changed)} change(s)")
    if KEPT:
        print(f"نسخة من اللي اتكتب فوقه: {os.path.join(ROLLBACK, STAMP)}")
        for rp, old, new in changed:
            if isinstance(old, int):
                print(f"للرجوع عن {rp}: python3 deploy_site.py --restore {rp}")


if __name__ == "__main__":
    sys.exit(main() or 0)
