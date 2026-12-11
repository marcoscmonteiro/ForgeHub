@echo off
setlocal enabledelayedexpansion

REM ============================================================================
REM ForgeHub launcher / restarter (Windows)
REM Uso:
REM   forgehub.bat                 -> inicia ou reinicia (padrao: restart)
REM   forgehub.bat start           -> inicia (nao reinicia se ja estiver rodando)
REM   forgehub.bat restart         -> para (se ativo) e inicia novamente
REM   forgehub.bat stop            -> para o servidor
REM   forgehub.bat status          -> verifica se o servidor esta rodando
REM   forgehub.bat logs            -> exibe as ultimas linhas do log
REM
REM Opcoes adicionais (combinaveis com start / restart):
REM   --build                      -> recompila o frontend antes de iniciar
REM   --fg                         -> executa em primeiro plano (logs no terminal)
REM   --open                       -> abre o navegador ao concluir o inicio (padrao)
REM   --no-open                    -> nao abre o navegador ao concluir o inicio
REM   --data-dir <caminho>         -> usa pasta de dados alternativa (sobrepoe config)
REM ============================================================================

cd /d "%~dp0"

set "SCRIPT_NAME=%~nx0"
set "ROOT_DIR=%CD%"
set "DATA_DIR=%ROOT_DIR%\data"
set "PID_FILE=%DATA_DIR%\forgehub.pid"
set "LOG_FILE=%DATA_DIR%\forgehub.log"
set "OUT_LOG=%DATA_DIR%\forgehub.out.log"
set "VENV_PY=%ROOT_DIR%\.venv\Scripts\python.exe"
set "APP_DIR=%ROOT_DIR%\forgehub-app"

set "ACTION=restart"
set "DO_BUILD=0"
set "FOREGROUND=0"
set "OPEN_BROWSER=1"
set "CLI_DATA_DIR="

:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="start"   (set "ACTION=start"   & shift & goto :parse_args)
if /i "%~1"=="restart" (set "ACTION=restart" & shift & goto :parse_args)
if /i "%~1"=="stop"    (set "ACTION=stop"    & shift & goto :parse_args)
if /i "%~1"=="status"  (set "ACTION=status"  & shift & goto :parse_args)
if /i "%~1"=="logs"    (set "ACTION=logs"    & shift & goto :parse_args)
if /i "%~1"=="--build" (set "DO_BUILD=1"     & shift & goto :parse_args)
if /i "%~1"=="--fg"    (set "FOREGROUND=1"   & shift & goto :parse_args)
if /i "%~1"=="--open"    (set "OPEN_BROWSER=1" & shift & goto :parse_args)
if /i "%~1"=="--no-open" (set "OPEN_BROWSER=0" & shift & goto :parse_args)
if /i "%~1"=="--data-dir" (
    if "%~2"=="" (
        echo [!] --data-dir requer um caminho.
        goto :usage
    )
    set "CLI_DATA_DIR=%~2"
    shift & shift & goto :parse_args
)
set "_ARG=%~1"
if /i "!_ARG:~0,11!"=="--data-dir=" (
    set "CLI_DATA_DIR=!_ARG:~11!"
    shift & goto :parse_args
)
if /i "%~1"=="-h"      goto :usage
if /i "%~1"=="--help"  goto :usage
echo [!] Argumento desconhecido: %~1
goto :usage

:args_done

REM -- Carrega FORGEHUB_HOST e FORGEHUB_PORT do .env (se existir) --
set "FH_HOST=127.0.0.1"
set "FH_PORT=8484"
if exist "%ROOT_DIR%\.env" (
    for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%ROOT_DIR%\.env") do (
        set "K=%%A"
        set "V=%%B"
        if /i "!K!"=="FORGEHUB_HOST" if not "!V!"=="" set "FH_HOST=!V!"
        if /i "!K!"=="FORGEHUB_PORT" if not "!V!"=="" set "FH_PORT=!V!"
    )
)
set "CHECK_HOST=%FH_HOST%"
if "%CHECK_HOST%"=="0.0.0.0" set "CHECK_HOST=127.0.0.1"
set "BASE_URL=http://%CHECK_HOST%:%FH_PORT%"

if /i "%ACTION%"=="status"  goto :cmd_status
if /i "%ACTION%"=="logs"    goto :cmd_logs
if /i "%ACTION%"=="stop"    goto :cmd_stop
if /i "%ACTION%"=="start"   goto :cmd_start
if /i "%ACTION%"=="restart" goto :cmd_restart

:usage
echo Uso: %SCRIPT_NAME% [start^|restart^|stop^|status^|logs] [--build] [--fg] [--open^|--no-open] [--data-dir ^<caminho^>]
exit /b 1

:cmd_logs
if not exist "%LOG_FILE%" (
    echo [i] Arquivo de log ainda nao existe: %LOG_FILE%
    exit /b 0
)
powershell -NoProfile -Command "Get-Content -Path '%LOG_FILE%' -Tail 40"
exit /b 0

:cmd_status
call :find_running_pid RUNNING_PID
if defined RUNNING_PID (
    echo [OK] ForgeHub em execucao ^(PID !RUNNING_PID!^) -^> %BASE_URL%
    exit /b 0
) else (
    echo [--] ForgeHub parado ^(porta %FH_PORT% livre^).
    exit /b 1
)

:cmd_stop
call :stop_server
exit /b %ERRORLEVEL%

:cmd_start
call :find_running_pid RUNNING_PID
if defined RUNNING_PID (
    echo [i] ForgeHub ja esta em execucao ^(PID !RUNNING_PID!^) -^> %BASE_URL%
    echo     Use "%SCRIPT_NAME% restart" para reiniciar.
    if "%OPEN_BROWSER%"=="1" call :open_browser
    exit /b 0
)
call :ensure_setup || exit /b 1
call :start_server
exit /b %ERRORLEVEL%

:cmd_restart
call :stop_server
call :ensure_setup || exit /b 1
call :start_server
exit /b %ERRORLEVEL%

REM ============================================================================
REM Subrotinas
REM ============================================================================

:find_running_pid
set "%~1="
for /f "tokens=5" %%P in ('netstat -ano -p TCP 2^>nul ^| findstr /R /C:":%FH_PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        set "%~1=%%P"
        goto :eof
    )
)
if exist "%PID_FILE%" (
    set /p FILE_PID=<"%PID_FILE%"
    if defined FILE_PID (
        tasklist /FI "PID eq !FILE_PID!" 2>nul | findstr /C:"!FILE_PID!" >nul
        if not errorlevel 1 (
            set "%~1=!FILE_PID!"
            goto :eof
        )
    )
)
goto :eof

:stop_server
set "STOPPED=0"

if exist "%PID_FILE%" (
    set /p OLD_PID=<"%PID_FILE%"
    if defined OLD_PID (
        tasklist /FI "PID eq !OLD_PID!" 2>nul | findstr /C:"!OLD_PID!" >nul
        if not errorlevel 1 (
            echo [*] Encerrando ForgeHub ^(PID !OLD_PID!^)...
            taskkill /F /T /PID !OLD_PID! >nul 2>&1
            set "STOPPED=1"
        )
    )
    del /q "%PID_FILE%" >nul 2>&1
)

for /f "tokens=5" %%P in ('netstat -ano -p TCP 2^>nul ^| findstr /R /C:":%FH_PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        echo [*] Encerrando processo na porta %FH_PORT% ^(PID %%P^)...
        taskkill /F /T /PID %%P >nul 2>&1
        set "STOPPED=1"
    )
)

if "%STOPPED%"=="0" (
    echo [i] Nenhum processo do ForgeHub estava em execucao na porta %FH_PORT%.
    exit /b 0
)

REM Aguarda a porta liberar (ate 5 segundos)
for /l %%I in (1,1,10) do (
    netstat -ano -p TCP 2>nul | findstr /R /C:":%FH_PORT% .*LISTENING" >nul
    if errorlevel 1 goto :stop_done
    powershell -NoProfile -Command "Start-Sleep -Milliseconds 500" >nul 2>&1
)
:stop_done
echo [OK] ForgeHub encerrado.
exit /b 0

:ensure_setup
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"

if not exist "%ROOT_DIR%\.env" (
    if exist "%ROOT_DIR%\.env.example" (
        echo [*] .env nao encontrado - criando copia de .env.example...
        copy "%ROOT_DIR%\.env.example" "%ROOT_DIR%\.env" >nul
    )
)

if not exist "%VENV_PY%" (
    echo [*] Criando .venv e instalando dependencias do backend...
    python -m venv "%ROOT_DIR%\.venv" || exit /b 1
    "%VENV_PY%" -m pip install -e "%ROOT_DIR%" || exit /b 1
)

if not exist "%APP_DIR%\node_modules" (
    echo [*] Instalando dependencias do frontend...
    pushd "%APP_DIR%"
    call npm.cmd install
    set "NPM_ERR=!ERRORLEVEL!"
    popd
    if not "!NPM_ERR!"=="0" exit /b !NPM_ERR!
    set "DO_BUILD=1"
)

if not exist "%APP_DIR%\dist\index.html" set "DO_BUILD=1"

if "%DO_BUILD%"=="1" (
    echo [*] Compilando frontend...
    pushd "%APP_DIR%"
    call npm.cmd run build
    set "BUILD_ERR=!ERRORLEVEL!"
    popd
    if not "!BUILD_ERR!"=="0" exit /b !BUILD_ERR!
)

exit /b 0

:start_server
if "%FOREGROUND%"=="1" (
    echo [*] Iniciando ForgeHub em primeiro plano -^> %BASE_URL%
    if defined CLI_DATA_DIR (
        "%VENV_PY%" -m forgehub_backend.main --data-dir "%CLI_DATA_DIR%"
    ) else (
        "%VENV_PY%" -m forgehub_backend.main
    )
    exit /b %ERRORLEVEL%
)

echo [*] Iniciando ForgeHub em segundo plano ^(%BASE_URL%^)...
if defined CLI_DATA_DIR (
    set "FORGEHUB_CLI_DATA_DIR=%CLI_DATA_DIR%"
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$p = Start-Process -FilePath '%VENV_PY%' -ArgumentList '-m','forgehub_backend.main','--data-dir',$env:FORGEHUB_CLI_DATA_DIR -WorkingDirectory '%ROOT_DIR%' -WindowStyle Hidden -RedirectStandardOutput '%OUT_LOG%' -RedirectStandardError '%LOG_FILE%' -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id -NoNewline"
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$p = Start-Process -FilePath '%VENV_PY%' -ArgumentList '-m','forgehub_backend.main' -WorkingDirectory '%ROOT_DIR%' -WindowStyle Hidden -RedirectStandardOutput '%OUT_LOG%' -RedirectStandardError '%LOG_FILE%' -PassThru; Set-Content -Path '%PID_FILE%' -Value $p.Id -NoNewline"
)

if errorlevel 1 (
    echo [x] Falha ao iniciar o processo do ForgeHub.
    exit /b 1
)

set /p NEW_PID=<"%PID_FILE%"

REM Aguarda o endpoint /health responder (ate 15 segundos)
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ok = $false; for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri '%BASE_URL%/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if (-not $ok) { exit 1 }"

if errorlevel 1 (
    echo [x] Servidor nao respondeu em %BASE_URL%/health dentro do tempo limite.
    echo     Ultimas linhas do log ^(%LOG_FILE%^):
    if exist "%LOG_FILE%" powershell -NoProfile -Command "Get-Content -Path '%LOG_FILE%' -Tail 20"
    exit /b 1
)

echo [OK] ForgeHub iniciado ^(PID %NEW_PID%^) -^> %BASE_URL%
echo      Logs: %LOG_FILE%
if "%OPEN_BROWSER%"=="1" call :open_browser
exit /b 0

:open_browser
set "FF_DEV="
if exist "%ProgramFiles%\Firefox Developer Edition\firefox.exe" set "FF_DEV=%ProgramFiles%\Firefox Developer Edition\firefox.exe"
if not defined FF_DEV if exist "%ProgramFiles(x86)%\Firefox Developer Edition\firefox.exe" set "FF_DEV=%ProgramFiles(x86)%\Firefox Developer Edition\firefox.exe"
if not defined FF_DEV if exist "%LOCALAPPDATA%\Firefox Developer Edition\firefox.exe" set "FF_DEV=%LOCALAPPDATA%\Firefox Developer Edition\firefox.exe"
set "FORGEHUB_OPEN_EXE="
set "FORGEHUB_OPEN_URL=%BASE_URL%"
if defined FF_DEV (
    echo [*] Abrindo Firefox Developer Edition ^(perfil "default"^) -^> %BASE_URL%
    set "FORGEHUB_OPEN_EXE=!FF_DEV!"
) else (
    echo [i] Firefox Developer Edition nao encontrado; abrindo navegador padrao -^> %BASE_URL%
)
REM Lanca via shell do Desktop (explorer.exe) com SW_SHOWNORMAL para evitar herdar SW_HIDE/ConPTY do terminal
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$exe = $env:FORGEHUB_OPEN_EXE; $url = $env:FORGEHUB_OPEN_URL; $target = if ($exe) { $exe } else { $url }; $q = [char]34; $argsStr = if ($exe) { '-P ' + $q + 'default' + $q + ' ' + $q + $url + $q } else { '' }; $launched = $false; try { $shell = New-Object -ComObject Shell.Application; $desktop = $shell.Windows().FindWindowSW(0, $null, 8, [ref]0, 1); if ($desktop) { $desktop.Document.Application.ShellExecute($target, $argsStr, '', 'open', 1); $launched = $true } } catch {}; if (-not $launched) { if ($exe) { Start-Process -FilePath $exe -ArgumentList '-P','default',$url -WindowStyle Normal } else { Start-Process -FilePath $url -WindowStyle Normal } }"
goto :eof
