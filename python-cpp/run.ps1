# Starts the OptiData Studio Python/C++ demo at http://localhost:8080
$ErrorActionPreference = 'Stop'

$python = '..\sidecar-venv\Scripts\python.exe'
if (-not (Test-Path $python)) { $python = 'python' }

Push-Location $PSScriptRoot
try {
  & $python app.py
} finally {
  Pop-Location
}
