# Starts the OptiData Studio Java demo at http://localhost:8082
$ErrorActionPreference = 'Stop'

Push-Location $PSScriptRoot
try {
  mvn spring-boot:run
} finally {
  Pop-Location
}
