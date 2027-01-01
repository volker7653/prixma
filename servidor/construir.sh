#!/bin/bash
# Genera app.html desde pg/index.html y compila servidor y cliente. Uso: servidor/construir.sh  (requiere bun)
set -e
cd "$(dirname "$0")"
VER=$(grep -o "const APP_VER = '[^']*'" ../pg/index.html | head -1 | sed "s/.*= '//;s/'//")
python3 - <<'PY'
s=open('../pg/index.html',encoding='utf8').read()
assert 'PEGA_AQUI' not in s
s=s.replace('<head>','<head><script>window.__SB_API=location.origin;</script>',1)
open('app.html','w',encoding='utf8').write(s)
PY
sed "s/__APP_VER__/$VER/" server.ts > server.build.ts
sed "s/__APP_VER__/$VER/" client.ts > client.build.ts
bun install
mkdir -p dist
for T in linux-x64 windows-x64 linux-arm64; do
  X=; [ "$T" = windows-x64 ] && X=.exe
  bun build server.build.ts --compile --minify --target=bun-$T --outfile dist/prixma-servidor-$T$X
  bun build client.build.ts --compile --minify --target=bun-$T --outfile dist/prixma-cliente-$T$X
done
ls -la dist
