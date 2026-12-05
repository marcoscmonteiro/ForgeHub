[CmdletBinding()]
param(
    [ValidateSet("portable", "nsis", "dir", "dmg", "AppImage", "deb")]
    [string]$Target = "",
    [switch]$SkipBackend
)

$ErrorActionPreference = "Stop"

function Invoke-Checked {
    param(
        [Parameter(Mandatory)][string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$WorkingDirectory = (Get-Location).Path
    )
    Push-Location $WorkingDirectory
    try {
        & $FilePath @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "Comando falhou (exit code $LASTEXITCODE): $FilePath $($Arguments -join ' ')"
        }
    } finally {
        Pop-Location
    }
}

function Get-StationPlatform {
    # PowerShell 5.1 only runs on Windows ($IsWindows is undefined there).
    if ($PSVersionTable.PSEdition -eq "Desktop" -or $IsWindows) {
        return "win"
    }
    if ($IsMacOS) {
        return "mac"
    }
    if ($IsLinux) {
        return "linux"
    }
    throw "Sistema operacional nao suportado."
}

function Normalize-Arch {
    param([string]$Raw)
    switch ($Raw.ToUpperInvariant()) {
        { $_ -in @("X64", "AMD64", "X86_64") } { return "x64" }
        { $_ -in @("ARM64", "AARCH64") }       { return "arm64" }
        { $_ -in @("X86", "IA32", "I386", "I686") } { return "ia32" }
        default { throw "Arquitetura nao suportada: '$Raw'" }
    }
}

function Get-StationArch {
    try {
        $osArch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
        if ($osArch) {
            return Normalize-Arch $osArch
        }
    } catch {}

    if ($env:PROCESSOR_ARCHITEW6432) {
        return Normalize-Arch $env:PROCESSOR_ARCHITEW6432
    }
    if ($env:PROCESSOR_ARCHITECTURE) {
        return Normalize-Arch $env:PROCESSOR_ARCHITECTURE
    }
    $uname = (& uname -m 2>$null)
    if ($uname) {
        return Normalize-Arch $uname.Trim()
    }
    throw "Nao foi possivel detectar a arquitetura da estacao."
}

$RepoRoot = $PSScriptRoot
$AppDir   = Join-Path $RepoRoot "forgehub-app"

$Platform = Get-StationPlatform
$Arch     = Get-StationArch

if (-not $Target) {
    $Target = switch ($Platform) {
        "win"   { "portable" }
        "mac"   { "dmg" }
        "linux" { "AppImage" }
    }
}

$NpmCmd = if ($Platform -eq "win") { "npm.cmd" } else { "npm" }
$NpxCmd = if ($Platform -eq "win") { "npx.cmd" } else { "npx" }

$VenvPython = if ($Platform -eq "win") {
    Join-Path $RepoRoot ".venv\Scripts\python.exe"
} else {
    Join-Path $RepoRoot ".venv/bin/python"
}

Write-Host "=== ForgeHub Desktop Build ===" -ForegroundColor Cyan
Write-Host "Plataforma : $Platform"
Write-Host "Arquitetura: $Arch"
Write-Host "Alvo       : $Target"
Write-Host "Repositorio: $RepoRoot"

# 1. Validar Python/.venv e alinhamento de arquitetura com a estacao
if (-not $SkipBackend) {
    if (-not (Test-Path $VenvPython)) {
        throw "Python da virtualenv nao encontrado em: $VenvPython"
    }

    $pyMachineRaw = (& $VenvPython -c "import platform; print(platform.machine())").Trim()
    $pyArch = Normalize-Arch $pyMachineRaw
    Write-Host "Python venv: $pyArch ($pyMachineRaw)"

    if ($pyArch -ne $Arch) {
        Write-Warning "Arquitetura do Python ($pyArch) difere da estacao ($Arch). O PyInstaller gera o backend na arquitetura do Python; ajustando o build do Electron para '$pyArch' para manter o pacote consistente."
        $Arch = $pyArch
    }

    # Garantir PyInstaller instalado na .venv
    & $VenvPython -m PyInstaller --version *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "`n[1/3] Instalando PyInstaller na .venv..." -ForegroundColor Yellow
        Invoke-Checked -FilePath $VenvPython -Arguments @("-m", "pip", "install", "pyinstaller") -WorkingDirectory $RepoRoot
    }

    Write-Host "`n[1/3] Empacotando backend Python ($Arch) com PyInstaller..." -ForegroundColor Yellow
    Invoke-Checked -FilePath $VenvPython -Arguments @(
        "-m", "PyInstaller",
        "packaging/backend_entry.py",
        "--name", "forgehub-backend",
        "--onedir",
        "--noconfirm",
        "--clean",
        "--distpath", "backend-dist",
        "--workpath", "backend-build",
        "--paths", ".",
        "--collect-submodules", "uvicorn",
        "--collect-data", "certifi",
        "--collect-binaries", "imageio_ffmpeg"
    ) -WorkingDirectory $RepoRoot
} else {
    Write-Host "`n[1/3] Empacotamento do backend ignorado (-SkipBackend)." -ForegroundColor DarkGray
}

# 2. Build do frontend (Vite + TypeScript + Electron main/preload)
Write-Host "`n[2/3] Compilando frontend e scripts do Electron..." -ForegroundColor Yellow
Invoke-Checked -FilePath $NpmCmd -Arguments @("run", "build") -WorkingDirectory $AppDir

# 3. Empacotamento final com electron-builder alinhado a plataforma e arquitetura
Write-Host "`n[3/3] Gerando executavel ($Platform / $Target / $Arch)..." -ForegroundColor Yellow
$builderArgs = @("electron-builder", "--$Platform", $Target, "--$Arch", "--publish", "never")
Invoke-Checked -FilePath $NpxCmd -Arguments $builderArgs -WorkingDirectory $AppDir

Write-Host "`nBuild concluido com sucesso!" -ForegroundColor Green
$ReleaseDir = Join-Path $AppDir "release"
if (Test-Path $ReleaseDir) {
    Get-ChildItem $ReleaseDir -File | Sort-Object LastWriteTime -Descending | Select-Object -First 5 | ForEach-Object {
        Write-Host ("  - {0} ({1:N1} MB)" -f $_.FullName, ($_.Length / 1MB))
    }
}
