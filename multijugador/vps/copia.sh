#!/bin/bash
set -euo pipefail
umask 077
cd /srv/quetzal
exec 8>backups/copia.lock
flock 8
tmp=$(mktemp backups/.copia.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
tar -czf "$tmp" -C cuentas .
tar -tzf "$tmp" >/dev/null
mv "$tmp" "backups/cuentas-$(date -u +%Y%m%d-%H%M%S-%N).tgz"
find backups -type f -name 'cuentas-*.tgz' -mtime +14 -delete
