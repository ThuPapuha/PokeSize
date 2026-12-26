# Ejecutar después de confirmar los cambios con git commit.
[CmdletBinding()]
param([switch] $RegenerarDatos)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$privado = Join-Path (Split-Path $repo -Parent) 'Quetzal-privado'
Push-Location -LiteralPath $repo
try {
    $estado = git status --porcelain -- multijugador .github/workflows/quetzal.yml
    if ($LASTEXITCODE -or $estado) { throw 'Primero confirma tus cambios locales en Git.' }
    node multijugador/vps/verificar.mjs
    if ($LASTEXITCODE) { throw 'Falló la revisión del repositorio.' }
    if ($RegenerarDatos -or !(Test-Path -LiteralPath "$privado/datos.tgz")) {
        node multijugador/vps/recursos.mjs
        if ($LASTEXITCODE) { throw 'Falló la preparación de recursos.' }
    }
    $suma = (Get-FileHash -LiteralPath "$privado/datos.tgz" -Algorithm SHA256).Hash.ToLowerInvariant()
    if ((Get-Content -LiteralPath "$privado/datos.sha256" -First 1) -ne "$suma  datos.tgz") { throw 'Recursos incompletos.' }
    $sha = git rev-parse HEAD
    if ($LASTEXITCODE -or $sha -notmatch '^[0-9a-f]{40}$') { throw 'No hay commit.' }
    git archive --format=tar.gz --output="$privado/codigo.tgz" "${sha}:multijugador/app"
    if ($LASTEXITCODE) { throw 'Falló git archive.' }
    $suma = (Get-FileHash -LiteralPath "$privado/codigo.tgz" -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$privado/codigo.sha256", "$suma  codigo.tgz`n")
    [IO.File]::WriteAllText("$privado/commit.txt", "$sha`n")
    git archive --format=tar --output="$privado/instalacion.tar" "${sha}:multijugador/vps" instalar.sh copia.sh recibir.sh salud.mjs quetzal.service quetzal-copia.service quetzal-copia.timer
    if ($LASTEXITCODE) { throw 'Falló el empaquetado del instalador.' }
    Write-Output "Preparado $sha en $privado"
} finally {
    Pop-Location
}
