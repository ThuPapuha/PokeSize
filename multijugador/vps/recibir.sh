#!/bin/bash
# Se ejecuta como qdeploy desde el comando forzado de SSH o desde el instalador.
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin
umask 027
base=/srv/quetzal/codigo
util=/usr/local/lib/quetzal
cd "$base"
exec 9>despliegue.lock
flock -w 60 9
orden=${SSH_ORIGINAL_COMMAND:-}
if [[ ! $orden =~ ^publicar\ ([a-f0-9]{40})$ ]]; then echo "Versión inválida" >&2; exit 1; fi
sha=${BASH_REMATCH[1]}
anterior=$(readlink -f actual || true)
if [[ ! -L actual ]]; then anterior=''; fi
dir=$(mktemp -d "$base/versiones/$sha.XXXXXXXX")
limpiar() {
  rm -f -- "$base/.siguiente"
  if [[ $(readlink -f actual || true) != "$dir" ]]; then rm -rf -- "$dir"; fi
}
trap limpiar EXIT
# Se acepta únicamente el archivo de código que produjo git archive.
(ulimit -f 32768; timeout 180 cat > "$dir/entrada.tgz")
tar --no-same-owner --no-same-permissions -xzf "$dir/entrada.tgz" -C "$dir"
rm "$dir/entrada.tgz"
[[ -z $(find "$dir" ! -type f ! -type d -print -quit) && ! -e "$dir/datos" && ! -e "$dir/cuentas" ]]
[[ -f "$dir/servidor/servidor.mjs" && -f "$dir/herramientas/arte.mjs" ]]
cp -r --reflink=auto /srv/quetzal/recursos "$dir/datos"
chmod -R u+rwX,g+rX,o= "$dir"
quetzal-node "$dir/herramientas/arte.mjs"
chgrp -R quetzal "$dir"
quetzal-node "$util/salud.mjs" ensayo "$dir"
if systemctl is-active --quiet quetzal.service; then
  quetzal-node "$util/salud.mjs" libre
fi
sudo -n /usr/local/lib/quetzal/copia.sh
activar() {
  ln -sfn "$1" "$base/.siguiente" && mv -Tf "$base/.siguiente" "$base/actual" &&
    sudo -n /usr/bin/systemctl restart quetzal.service &&
    quetzal-node "$util/salud.mjs" activo
}
if ! activar "$dir"; then
  echo "Falló el arranque de $sha" >&2
  if [[ -n $anterior ]]; then
    echo "Restaurando la versión anterior" >&2
    activar "$anterior" || { echo "Revisar journalctl -u quetzal" >&2; exit 2; }
  fi
  exit 1
fi
if [[ -n $anterior ]]; then ln -sfn "$anterior" anterior; fi
# Solo borrar versiones antiguas creadas por este receptor, nunca las partidas.
for vieja in "$base"/versiones/*; do
  [[ $vieja == "$dir" || $vieja == "$anterior" ]] && continue
  if [[ ${vieja##*/} =~ ^[0-9a-f]{40}\.[a-zA-Z0-9]{8}$ ]]; then rm -rf -- "$vieja"; fi
done
echo "En servicio: $sha"
