# Quetzal privado en el VPS

La página de PokeSize y su CNAME siguen en la raíz. El servidor, el cliente del juego y las pruebas están en `multijugador/app`. Para que los siguientes cambios entren en los PR, trabaja en esta copia de Git. La carpeta anterior `quetzal-multi/app` conserva los recursos locales y las partidas originales. No hay sincronización automática entre carpetas.

## Jugar desde el celular

Abre la web del servidor privado desde el navegador. Para jugar la historia y guardar el progreso, usa tu cuenta del juego. El modo invitado es para explorar. El mando aparece al entrar al mapa y se redistribuye al girar el teléfono.

- Mantén un dedo sobre la cruceta y deslízalo para girar. Toca **Correr** para activar o desactivar la carrera.
- **A** permite hablar y confirmar. **B** vuelve o cancela. En combate, elige con la cruceta o toca las opciones. **Especial** cambia la acción especial disponible.
- Con **Menú** abre el equipo, la mochila, el mapa o los ajustes. Arrastra las ventanas por el título. Toca el mapa para recuperar el control del personaje.
- **Chat** permite escribir y enviar mensajes. **Retar** desafía al jugador más cercano, a un máximo de cuatro casillas. **Pelea** vuelve a tu combate o muestra uno cercano.
- Toca **Pantalla** para ampliar y **Salir** para volver al navegador. En equipos que no admiten esta función, puedes seguir jugando en la pestaña. En iPhone también puedes agregar el sitio a Inicio desde el menú Compartir de Safari.

## Cuenta, combates y comercio

- En el login, **Cambiar usuario o contraseña** pide los datos actuales. Puedes dejar vacío el campo que quieras conservar. Cierra antes las demás pestañas que estén jugando con tu cuenta. Al guardar, vuelve a entrar en cada dispositivo. El nombre original se reserva para identificar permisos y entregas pendientes.
- **Retar** o **R** abre la elección entre **Individual** y **Doble**. Para dobles, cada entrenador necesita al menos dos Pokémon. Elige una acción por Pokémon, un objetivo cuando corresponda y un relevo cuando caiga uno. Los movimientos de área alcanzan a varios. Los cambios por movimientos de pivote usan la primera reserva disponible.
- Tu combate activo se puede mover, pero solo se puede cerrar o minimizar al terminar. Los espectadores pueden dejar de mirar en cualquier momento. Durante la espera puedes retirar un reto o una invitación de intercambio.
- **G** abre el mapa de la región actual. Toca un pueblo o una ruta para ver su nombre. La cabeza del entrenador indica la sección actual cuando la ROM tiene coordenadas para ella. La Isla Coliseo muestra el escenario local.
- **H** muestra todos los encuentros de hierba de la zona con nombre, icono, tipos, niveles y probabilidad. Consultar la lista no registra avistamientos en la Pokédex.
- La barra azul bajo los PS muestra el progreso al siguiente nivel. El equipo muestra la XP numérica. En la historia, los PP restantes persisten tras los combates y se recuperan al descansar o visitar el Centro Pokémon. Los duelos entre jugadores y los torneos usan una copia con los PP completos.
- La eficacia indicada es la de los tipos del movimiento normal contra el rival actual. No predice cambios de forma, habilidades de absorción ni la cantidad de daño. El género se deriva de la proporción de cada especie y de los IV y naturaleza del Pokémon. Las especies sin género no llevan símbolo.
- En la historia, el saldo aparece sobre el mapa. La primera medalla de cualquier región abre el comercio y el intercambio directo entre dos cuentas que hayan alcanzado ese requisito. Los invitados mantienen sus equipos separados.

## Antes de publicar

La rama inicial es `preparacion/quetzal-vps`. El repositorio de destino es público. Publicar esta rama haría públicos el código, los guiones y los dibujos personalizados de `app/arte`. Revisa esos archivos antes de autorizar un push. Para mantenerlos privados usa un repo privado. El instalador funciona desde el commit local incluso si todavía no has publicado la rama.

Mantén fuera de Git la ROM, los archivos extraídos, cuentas, claves y paquetes privados. No pongas los recursos en la raíz de Pages. El paquete privado incluye imágenes, música y fragmentos de ROM necesarios para el navegador. Usa el servidor únicamente con tu grupo de confianza.

## Primera instalación

1. Elige **Ubuntu 24.04 LTS limpio** para el VPS. El instalador espera acceso de administración por SSH en el puerto 22 y un sistema sin instalación previa de Caddy ni Quetzal. Reserva un subdominio, por ejemplo `juego.cmnsorg.tech` si controlas ese dominio. Apunta su registro A a la IP del VPS. Evita un AAAA si no has configurado IPv6. Mantén el dominio principal de Pages como está.
2. Permite TCP 80 y 443 para HTTPS y el acceso SSH necesario para administración y GitHub Actions. Node solo escucha en 127.0.0.1. Conserva cerrados al exterior los puertos 7395 y 17395.
3. Verifica la huella del servidor desde la consola del proveedor con `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. En PowerShell usa `ssh root@IP_DEL_VPS` y acepta la clave solo si coincide. Antes de instalar, comprueba que el DNS ya apunta al VPS.
4. Desde la raíz de PokeSize, prepara una clave **exclusiva** para automatizar el despliegue. Si ya existe, no la sustituyas. Cuando pida frase de paso, deja el campo vacío para esta clave restringida de Actions. Conserva la privada únicamente en tu PC y en los secretos de GitHub. No la pegues en el chat.

```powershell
New-Item -ItemType Directory -Force "$HOME/.ssh" | Out-Null
ssh-keygen -t ed25519 -f "$HOME/.ssh/pokesize-ci" -C quetzal-actions
.\multijugador\vps\preparar.ps1
.\multijugador\vps\enviar.ps1 -Servidor IP_DEL_VPS -Dominio juego.cmnsorg.tech
```

`preparar.ps1` funciona sin VPS. Empaqueta el commit local y comprueba el archivo privado de recursos en `../Quetzal-privado`. Para reconstruirlo con los mapas regionales utiliza `node multijugador/vps/recursos.mjs ../Quetzal-privado/datos`. La opción `-RegenerarDatos` toma los archivos de la carpeta anterior y solo debe usarse si esa extracción incluye `interfaz/atlas.json` y los tres PNG regionales. Con otra ruta de recursos ejecuta `node multijugador/vps/recursos.mjs RUTA_A_DATOS`. El paquete inicial se prepara con el código ya confirmado en Git.

`enviar.ps1` admite `-WhatIf`. Transfiere por SCP solo los archivos necesarios y la clave pública del despliegue. No sube tus cuentas locales. El instalador instala Node 24.24.0 verificado, Caddy, servicios de systemd y una clave SSH limitada a recibir versiones. Si se interrumpe, revisa el directorio de instalación en /root. La comprobación de instalación previa evita pisar servicios o partidas.

5. Abre el subdominio con HTTPS. El usuario de acceso al sitio es **amigos**. Lee la contraseña con `sudo cat /root/quetzal-acceso.txt` en el VPS. Cada jugador conserva además su propia cuenta del juego. Comprueba que sin contraseña el servidor responde 401, que se puede entrar y que el navegador mantiene el WebSocket. Si la contraseña de grupo cambia, actualiza también el hash en /etc/caddy/Caddyfile y recarga Caddy.
6. Las partidas empiezan vacías. Para migrar avances, detén ambos servidores y respalda las dos carpetas de cuentas. Copia de forma privada solo los archivos deseados de `quetzal-multi/app/cuentas` a `/srv/quetzal/cuentas`. El juego regional usa `regiones.json`, `admin.json` y `coliseo.json`. Evita los archivos de prueba y no mezcles ni reemplaces cuentas existentes sin revisarlas. En el VPS los JSON deben pertenecer a `quetzal:quetzal` con permisos 600. Reinicia con `systemctl start quetzal`.

## GitHub Actions

El flujo está desactivado para producción hasta configurar la variable de repositorio. Los PR dirigidos a `main` que modifican el multijugador ejecutan las pruebas sin acceso al VPS. Un push a `main` que toque estos archivos, incluido un merge, vuelve a probar el código y publica el commit aprobado. La ejecución manual se permite desde `main`. Para exigir PR, protege `main` contra los pushes directos y exige revisión de los cambios en el workflow. Si quieres obligar al check en todos los PR, elimina antes el filtro de rutas para PR.

1. En Settings → Environments crea `quetzal-produccion` y limita los despliegues a la rama `main`. Añade estos tres secretos al entorno.

| Secreto | Valor |
| --- | --- |
| VPS_HOST | IP o nombre DNS del servidor SSH sin protocolo ni puerto |
| VPS_HOST_KEY | Los primeros dos campos de la clave pública del **servidor**, obtenidos en la consola del proveedor con `cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub` |
| VPS_SSH_KEY | Contenido completo de la clave privada dedicada `~/.ssh/pokesize-ci`, incluidas las líneas inicial y final |

2. Solo al autorizar la publicación, sube la rama local con `git push -u origin preparacion/quetzal-vps` y abre un PR hacia `main`. Confirma que se completan las pruebas. Elige **Squash and merge** o un merge normal.
3. Para activar los envíos configura **Settings → Secrets and variables → Actions → Variables** con la variable de repositorio `QUETZAL_ACTIVO` en `1`. Si el primer merge ya pasó, usa Actions → Quetzal → Run workflow sobre main. Para detener envíos futuros cambia el valor a `0`.
4. Para cada cambio posterior crea una rama desde main actualizada, haz commit, sube la rama y abre otro PR. Las modificaciones exclusivas de la portada de PokeSize no despliegan el juego.

El VPS prepara el código en un directorio nuevo, añade los datos privados, regenera los sprites personalizados y ensaya las tres regiones mediante HTTP y WebSocket con cuentas temporales. Si hay jugadores espera hasta cinco minutos. Si continúan conectados, falla sin cambiar la versión. Reintenta después desde Actions. Un arranque fallido tras el cambio de versión intenta volver al código anterior. Durante la conmutación hay una breve interrupción.

Los archivos de sistema de `vps/` se instalan una sola vez. Los cambios posteriores de unidades, proxy o receptor requieren revisión del administrador y actualización manual en el host. Un PR normal actualiza el código de `app/`. Los recursos base nuevos requieren transferencia privada separada a `/srv/quetzal/recursos` y un nuevo despliegue.

## Operación y recuperación

```bash
systemctl status quetzal caddy quetzal-copia.timer
journalctl -u quetzal -n 60 --no-pager
curl -fsS http://127.0.0.1:7395/info
readlink -f /srv/quetzal/codigo/actual
sudo /usr/local/lib/quetzal/copia.sh
```

Hay copias diarias y antes de cada actualización en `/srv/quetzal/backups`, con retención de unos 14 días. Son copias locales. Guarda también copias externas de confianza. El código activo y el anterior están separados de las cuentas. Para volver manualmente al anterior comprueba que no haya jugadores ni un despliegue activo y ejecuta como administrador:

```bash
cd /srv/quetzal/codigo
test -d anterior && ln -sfn "$(readlink -f anterior)" .volver && mv -Tf .volver actual && systemctl restart quetzal
quetzal-node /usr/local/lib/quetzal/salud.mjs activo
```

Para recuperar partidas detén Quetzal, guarda una copia del estado actual, extrae el respaldo elegido a un directorio temporal, revisa los JSON y restaura solo los necesarios con propietario y permisos correctos. El rollback automático solo cambia el código.

## Pruebas locales

Desde la raíz ejecuta `node multijugador/vps/verificar.mjs` y dentro de `multijugador/app` ejecuta `node --test --test-concurrency=2 pruebas/*.test.mjs`. Sin recursos privados se omiten pruebas específicas. Para el ensayo completo extrae `datos.tgz` en `multijugador/app/datos`, ejecuta `node herramientas/arte.mjs` desde app y, de nuevo desde la raíz, `node multijugador/vps/salud.mjs ensayo`. La prueba usa el puerto local 17395 y no carga tus cuentas reales.
