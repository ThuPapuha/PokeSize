#!/bin/bash
# Primera instalación en un VPS Ubuntu 24.04 nuevo. Ejecutar desde la carpeta de entrega.
set -euo pipefail
umask 027
[[ $EUID == 0 ]] || { echo 'Se necesita root'; exit 1; }
source /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 ]] || { echo 'Se espera Ubuntu 24.04'; exit 1; }
dominio=${1:-}
[[ $dominio =~ ^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo 'Indica un subdominio válido'; exit 1; }
[[ ! -e /srv/quetzal && ! -e /etc/caddy/Caddyfile ]] || { echo 'Ya existe Quetzal o Caddy. No se sobrescribió nada.'; exit 1; }
for u in quetzal qdeploy; do if id "$u" >/dev/null 2>&1; then echo "Ya existe $u"; exit 1; fi; done
cd "$(dirname "$0")"
sha=$(cat commit.txt)
[[ $sha =~ ^[a-f0-9]{40}$ ]]
sha256sum -c datos.sha256
sha256sum -c codigo.sha256
ssh-keygen -lf despliegue.pub >/dev/null
read -r tipo llave _ < despliegue.pub
[[ $tipo == ssh-ed25519 && $llave =~ ^[A-Za-z0-9+/=]+$ ]]
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl openssl xz-utils sudo caddy apache2-utils
case $(dpkg --print-architecture) in
  amd64) arch=x64; hash=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 ;;
  arm64) arch=arm64; hash=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31 ;;
  *) echo 'Arquitectura no soportada'; exit 1 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node=node-v24.24.0-linux-$arch
curl -fsSL --retry 3 "https://nodejs.org/dist/v24.24.0/$node.tar.xz" -o "$tmp/node.tar.xz"
echo "$hash  $tmp/node.tar.xz" | sha256sum -c -
tar -xf "$tmp/node.tar.xz" -C "$tmp" "$node/bin/node"
install -m 755 "$tmp/$node/bin/node" /usr/local/bin/quetzal-node
quetzal-node --version
useradd -r -U -M -d /nonexistent -s /usr/sbin/nologin quetzal
useradd -m -U -G quetzal -s /bin/bash qdeploy
install -d -m 755 /usr/local/lib/quetzal /srv/quetzal
install -d -o qdeploy -g qdeploy -m 755 /srv/quetzal/codigo /srv/quetzal/codigo/versiones
install -d -o quetzal -g quetzal -m 700 /srv/quetzal/cuentas
install -d -m 700 /srv/quetzal/backups
install -d -m 750 -g qdeploy /srv/quetzal/recursos
# Extraer solo el paquete local ya verificado. Se mantiene separado de cada versión.
tar --no-same-owner -xzf datos.tgz -C /srv/quetzal/recursos
chown -R root:qdeploy /srv/quetzal/recursos
chmod -R u=rwX,g=rX,o= /srv/quetzal/recursos
test -s /srv/quetzal/recursos/indice.json
install -m 755 recibir.sh copia.sh salud.mjs /usr/local/lib/quetzal/
install -m 644 quetzal.service quetzal-copia.service quetzal-copia.timer /etc/systemd/system/
printf '%s\n' 'qdeploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart quetzal.service, /usr/local/lib/quetzal/copia.sh ""' > "$tmp/permisos"
visudo -cf "$tmp/permisos"
install -m 440 "$tmp/permisos" /etc/sudoers.d/quetzal
install -d -m 700 -o qdeploy -g qdeploy /home/qdeploy/.ssh
printf 'restrict,command="/usr/local/lib/quetzal/recibir.sh" %s %s\n' "$tipo" "$llave" > "$tmp/authorized_keys"
install -m 600 -o qdeploy -g qdeploy "$tmp/authorized_keys" /home/qdeploy/.ssh/authorized_keys
# Una contraseña de grupo delante de todo el sitio, incluidos los recursos y el WebSocket.
openssl rand -hex 16 > /root/quetzal-acceso.txt
chmod 600 /root/quetzal-acceso.txt
hashweb=$(htpasswd -niB -C 12 amigos < /root/quetzal-acceso.txt | cut -d: -f2)
test -n "$hashweb"
cat > "$tmp/Caddyfile" <<EOF
$dominio {
  basicauth {
    amigos $hashweb
  }
  reverse_proxy 127.0.0.1:7395 {
    header_up -Authorization
    header_up X-Real-IP {remote_host}
  }
}
EOF
caddy validate --config "$tmp/Caddyfile" --adapter caddyfile
install -m 640 -g caddy "$tmp/Caddyfile" /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable quetzal.service
systemctl enable --now quetzal-copia.timer
sudo -u qdeploy -H env SSH_ORIGINAL_COMMAND="publicar $sha" /usr/local/lib/quetzal/recibir.sh < codigo.tgz
systemctl enable --now caddy
systemctl reload caddy
echo "Servidor privado en https://$dominio . Usuario amigos. La contraseña está en /root/quetzal-acceso.txt"
echo 'Clave de host para GitHub, verificar desde la consola del proveedor:'
cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub
