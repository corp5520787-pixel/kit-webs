# trae_node.ps1  en Windows, baja el Node oficial para el kit (lo llama kit.cmd la primera vez; el alumno no instala nada).
# Version fija y huella SHA-256 publicada por Node en https://nodejs.org/dist/v24.22.1/SHASUMS256.txt (copiada el 29-oct-2026).
# Se queda en .node\v<version>\ dentro de la carpeta del kit: sin instalador, sin permisos de administrador.
param([Parameter(Mandatory = $true)][string]$Kit, [string]$Version = '24.22.1')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

$huellas = @{
  'x64'   = 'd2046d28c2c3dcd211ac5145c0bf30e2047ef9dfb306693c8c6e2eccd8b95fa5'
  'arm64' = 'a0c807319fede24c4a0d8f84564c82a619bd313b16b10c007c383c2609e99171'
}
$arq = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
$nombre = "node-v$Version-win-$arq"
$base = Join-Path $Kit '.node'
$destino = Join-Path $base "v$Version"
$tmp = Join-Path $base ("descarga-" + $PID)

function Aviso($texto) { [Console]::Error.WriteLine($texto) }

try {
  if (Test-Path (Join-Path $destino 'node.exe')) { exit 0 }
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  Aviso "Preparando el kit por primera vez: bajo su motor (Node $Version oficial, unos 35 MB). Solo pasa una vez."
  $zip = Join-Path $tmp 'node.zip'
  Invoke-WebRequest -Uri "https://nodejs.org/dist/v$Version/$nombre.zip" -OutFile $zip -UseBasicParsing
  $real = (Get-FileHash -Algorithm SHA256 -Path $zip).Hash.ToLower()
  if ($real -ne $huellas[$arq]) { throw 'la descarga no es el archivo oficial de Node (su huella no coincide). No se usa.' }
  # tar.exe (viene con Windows 10 y 11) descomprime mucho mas rapido que Expand-Archive.
  $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  if (Test-Path $tar) { & $tar -xf $zip -C $tmp; if ($LASTEXITCODE -ne 0) { throw 'no pude descomprimir el motor.' } }
  else { Expand-Archive -Path $zip -DestinationPath $tmp -Force }
  if (Test-Path $destino) { Remove-Item $destino -Recurse -Force }
  Move-Item (Join-Path $tmp $nombre) $destino
  Remove-Item $tmp -Recurse -Force
  if (-not (Test-Path (Join-Path $destino 'node.exe'))) { throw 'el motor no quedo listo.' }
  Aviso 'Listo: el kit ya tiene su motor.'
  exit 0
} catch {
  Aviso ("No pude preparar el motor del kit: " + $_.Exception.Message + " Revisa que haya internet y vuelve a intentar.")
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  exit 1
}
