@echo off
setlocal enabledelayedexpansion
set ROOT_DIR=%~dp0..
if "%PORT%"=="" set PORT=8088
if "%PROVENANCE_PORT%"=="" set PROVENANCE_PORT=8092
if "%WEB_PORT%"=="" set WEB_PORT=8000

echo Building and testing Silver Cloud Atelier API (Rust)...
pushd "%ROOT_DIR%\services\atelier-api"
cargo test --quiet || exit /b 1
cargo build --quiet || exit /b 1
popd

echo Starting atelier-api on http://127.0.0.1:%PORT%...
start "Silver Cloud Atelier API" /B "%ROOT_DIR%\services\atelier-api\target\debug\atelier-api.exe"

where go >nul 2>nul
if %errorlevel%==0 (
  echo Starting provenance-ledger on http://127.0.0.1:%PROVENANCE_PORT%...
  pushd "%ROOT_DIR%\services\provenance-ledger"
  go build -o "%TEMP%\silver-cloud-provenance-ledger.exe" ./cmd/provenance-ledger || exit /b 1
  popd
  set PORT=%PROVENANCE_PORT%
  start "Silver Cloud Provenance Ledger" /B "%TEMP%\silver-cloud-provenance-ledger.exe"
)

echo Starting storefront on http://127.0.0.1:%WEB_PORT%...
pushd "%ROOT_DIR%"
python -m http.server %WEB_PORT%
popd
endlocal
