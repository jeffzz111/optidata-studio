# Builds the native C++ core with the installed Visual Studio toolchain.
$ErrorActionPreference = 'Stop'

$vs = 'C:\Program Files\Microsoft Visual Studio\18\Professional'
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path $vcvars)) {
  throw "vcvars64.bat not found at $vcvars - is the C++ workload installed?"
}

Push-Location $PSScriptRoot
try {
  cmd /c "`"$vcvars`" >nul 2>&1 && cl /nologo /EHsc /O2 /std:c++17 core.cpp /Fe:core.exe"
  if ($LASTEXITCODE -ne 0) { throw "C++ build failed with exit code $LASTEXITCODE" }
  Write-Host "Built $PSScriptRoot\core.exe"
} finally {
  Pop-Location
}
