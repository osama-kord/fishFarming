#!/bin/bash
# بيرسم الأوراق كلها صور من نفس الكومبوننت: node render-all.sh [docs...]
[ -z "$DOCS" ] && DOCS="invoice receipt note statement close"
set -u
cd /downloads/fishfarm/frontend || exit 1
DOCS="$*"
pkill -f 'remote-debugging-port=9222' >/dev/null 2>&1
nohup npx vite --port 5199 --host 127.0.0.1 --strictPort > /tmp/vite.log 2>&1 &
for i in $(seq 1 60); do
  curl -s -o /dev/null http://127.0.0.1:5199/harness.html && break
  sleep 0.5
done
sleep 2
nohup google-chrome --headless=new --no-sandbox --disable-gpu --remote-debugging-port=9222 --user-data-dir=/tmp/cdp-profile about:blank > /tmp/cdp.log 2>&1 &
sleep 3
for d in $DOCS; do
  node /downloads/fishfarm/tools/shot.mjs "http://127.0.0.1:5199/harness.html?doc=$d&theme=light&probe=1" "/downloads/fishfarm/print/share-$d-light.png" share 390 844
  node /downloads/fishfarm/tools/shot.mjs "http://127.0.0.1:5199/harness.html?doc=$d&theme=dark&probe=1" "/downloads/fishfarm/print/share-$d-dark.png" share 390 844
done
md5sum /downloads/fishfarm/print/share-*.png | sort
python3 -c "
from PIL import Image
import glob
for f in sorted(glob.glob('/downloads/fishfarm/print/share-*-light.png')):
    print(f.split('/')[-1], Image.open(f).size)
"
