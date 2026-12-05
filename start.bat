@echo off
REM ForgeHub launcher (Windows): sets up the Python env via uv, builds the
REM frontend if needed, then starts the backend (API + GUI on FORGEHUB_PORT,
REM default 8484).
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "APP_DIR=forgehub-app"
set "DIST_DIR=%APP_DIR%\dist"
set "PATH=%USERPROFILE%\.local\bin;%USERPROFILE%\.cargo\bin;%PATH%"

REM ── uv ──
where uv >nul 2>&1
if errorlevel 1 (
    echo [*] uv non trovato - installo (astral.sh)...
    powershell -ExecutionPolicy Bypass -c "irm https://astral.sh/uv/install.ps1 | iex"
    set "PATH=%USERPROFILE%\.local\bin;%USERPROFILE%\.cargo\bin;%PATH%"
)

REM ── Python env ──
if not exist ".venv\Scripts\python.exe" (
    echo [*] Creo .venv e installo il backend (uv)...
    uv venv .venv || exit /b 1
    uv pip install -e . --python .venv\Scripts\python.exe || exit /b 1
)

REM ── .env ──
if not exist ".env" (
    echo [!] .env mancante - copio da .env.example, compilalo e rilancia.
    copy .env.example .env >nul
    exit /b 1
)

REM ── Frontend ──
set "DEV_MODE=0"
set "FORCE_BUILD=0"
set "CLI_DATA_DIR="

:parse_start_args
if "%~1"=="" goto :start_args_done
if /i "%~1"=="--dev"   (set "DEV_MODE=1"    & shift & goto :parse_start_args)
if /i "%~1"=="--build" (set "FORCE_BUILD=1" & shift & goto :parse_start_args)
if /i "%~1"=="--data-dir" (
    if not "%~2"=="" (set "CLI_DATA_DIR=%~2" & shift & shift & goto :parse_start_args)
)
set "_ARG=%~1"
if /i "!_ARG:~0,11!"=="--data-dir=" (
    set "CLI_DATA_DIR=!_ARG:~11!"
    shift & goto :parse_start_args
)
shift
goto :parse_start_args

:start_args_done
if "%DEV_MODE%"=="1" goto :dev

where npm >nul 2>&1
if errorlevel 1 (
    echo [x] npm non trovato - installa Node.js (https://nodejs.org) e rilancia.
    exit /b 1
)
if not exist "%APP_DIR%\node_modules" (
    echo [*] npm install...
    pushd %APP_DIR% && call npm install && popd || exit /b 1
)
if "%FORCE_BUILD%"=="1" goto :build
if not exist "%DIST_DIR%\index.html" goto :build
REM dist exists - skip stale check (cheap on Windows); use --build to force
goto :serve

:build
echo [*] Building frontend...
pushd %APP_DIR% && call npm run build && popd || exit /b 1

:serve
echo [*] ForgeHub -^> http://127.0.0.1:8484
if defined CLI_DATA_DIR (
    .venv\Scripts\python.exe -m forgehub_backend.main --data-dir "%CLI_DATA_DIR%"
) else (
    .venv\Scripts\python.exe -m forgehub_backend.main
)
exit /b 0

:dev
echo [*] Dev mode: backend su :8484 + vite su :5173
if defined CLI_DATA_DIR (
    start "forgehub-backend" .venv\Scripts\python.exe -m forgehub_backend.main --data-dir "%CLI_DATA_DIR%"
) else (
    start "forgehub-backend" .venv\Scripts\python.exe -m forgehub_backend.main
)
pushd %APP_DIR% && call npm run dev && popd
exit /b 0
