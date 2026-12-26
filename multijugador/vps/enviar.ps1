# Instalación inicial. Requiere el VPS nuevo y su clave de host verificada.
[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9.-]+$')][string]$Servidor,
    [Parameter(Mandatory)][ValidatePattern('^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$')][string]$Dominio,
    [string]$ClavePublica = "$HOME/.ssh/pokesize-ci.pub"
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$privado = Join-Path (Split-Path $repo -Parent) 'Quetzal-privado'
if (!$PSCmdlet.ShouldProcess($Servidor, "Instalar Quetzal para $Dominio")) { return }
if ((Get-Content -LiteralPath $ClavePublica -Raw).Trim() -notmatch '^ssh-ed25519 [A-Za-z0-9+/=]+( [^\r\n]*)?$') { throw 'Indica la clave pública ed25519 del despliegue.' }
& "$PSScriptRoot/preparar.ps1"
$paquetes = @('codigo.tgz','codigo.sha256','commit.txt','datos.tgz','datos.sha256','instalacion.tar') | ForEach-Object { Join-Path $privado $_ }
$destino = "root@$Servidor"
$ruta = '/root/instalar-quetzal-' + [guid]::NewGuid().ToString('N')
ssh -o StrictHostKeyChecking=yes $destino "install -d -m 700 $ruta"
if ($LASTEXITCODE) { throw 'Revisa tu acceso SSH y la identidad del servidor.' }
scp -o StrictHostKeyChecking=yes @paquetes "${destino}:$ruta/"
if ($LASTEXITCODE) { throw 'Transferencia incompleta.' }
scp -o StrictHostKeyChecking=yes $ClavePublica "${destino}:$ruta/despliegue.pub"
if ($LASTEXITCODE) { throw 'No se pudo transferir la clave pública.' }
ssh -o StrictHostKeyChecking=yes $destino "cd $ruta && tar -xf instalacion.tar && bash instalar.sh $Dominio"
if ($LASTEXITCODE) { throw "Verifica la instalación en $ruta antes de reintentar." }
Write-Output "Instalación terminada. Revisa https://$Dominio y guarda el acceso privado."
