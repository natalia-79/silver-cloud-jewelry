@echo off
setlocal
set "ROOT_DIR=%~dp0.."
set "MIGRATION=%ROOT_DIR%\db\migrations\008_commission_persistence.sql"

if /I "%~1"=="--help" goto help
if /I "%~1"=="--compose" goto compose
if not "%~1"=="" goto invalid

if defined DATABASE_URL (
    psql -X "%DATABASE_URL%" -v ON_ERROR_STOP=1 -q -f "%MIGRATION%"
) else (
    psql -X -v ON_ERROR_STOP=1 -q -f "%MIGRATION%"
)
if errorlevel 1 exit /b 1
goto done

:compose
docker compose --project-directory "%ROOT_DIR%" -f "%ROOT_DIR%\docker-compose.yml" exec -T postgres psql -X -U atelier -d silver_cloud -v ON_ERROR_STOP=1 -q < "%MIGRATION%"
if errorlevel 1 exit /b 1

:done
echo Commission persistence migration completed.
exit /b 0

:help
echo Usage: scripts\migrate-db.bat [--compose]
echo Applies commission migration 008 after migration 001.
echo Uses DATABASE_URL or the standard PostgreSQL environment variables.
exit /b 0

:invalid
echo Unknown argument. Use --help for usage.
exit /b 2
