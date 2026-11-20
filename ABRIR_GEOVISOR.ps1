$ErrorActionPreference = 'Stop'
$folder = Join-Path $PSScriptRoot 'public'
$port = 8790
Write-Host "Geovisor AMVA disponible en http://127.0.0.1:$port"
python -m http.server $port --bind 127.0.0.1 --directory $folder
