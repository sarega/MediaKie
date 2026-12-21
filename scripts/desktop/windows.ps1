# Run on a Windows x64 test machine after npm ci. Does not install the app.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
if ($env:OS -ne 'Windows_NT') { throw 'Use Windows for this test' }
foreach ($tool in @('node','cargo','rustc','npm.cmd')) {
    Get-Command $tool -ErrorAction Stop | Out-Null
}
if (!$env:FFMPEG_PATH) { $env:FFMPEG_PATH = (Get-Command ffmpeg.exe).Source }
if (!$env:FFPROBE_PATH) { $env:FFPROBE_PATH = (Get-Command ffprobe.exe).Source }
function Invoke-MediaKieCheck([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with $LASTEXITCODE" }
}
Invoke-MediaKieCheck 'npm.cmd' @('run','lint')
Invoke-MediaKieCheck 'npm.cmd' @('run','check:shooting')
Invoke-MediaKieCheck 'npm.cmd' @('run','desktop:prepare')
Invoke-MediaKieCheck 'node' @('scripts/check-production-library.mjs')
Invoke-MediaKieCheck 'node' @('scripts/check-shared-library.mjs')
Invoke-MediaKieCheck 'node' @('--import','tsx','scripts/desktop/check.ts')
Invoke-MediaKieCheck 'cargo' @('test','--manifest-path','src-tauri/Cargo.toml','--locked')
Invoke-MediaKieCheck 'node' @('scripts/desktop/accept.mjs','--report')
Invoke-MediaKieCheck 'node' @('scripts/desktop/accept.mjs','--guide-export','--report')
Invoke-MediaKieCheck '.\node_modules\.bin\tauri.cmd' @('build','--bundles','nsis')
Invoke-MediaKieCheck 'node' @('scripts/desktop/verify-package.mjs')
$installers = @(Get-ChildItem 'src-tauri/target/release/bundle/nsis/*.exe' -File)
if ($installers.Count -eq 0) { throw 'No NSIS installer found.' }
$installers | Get-FileHash -Algorithm SHA256
Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion
Write-Output 'Runtime smoke passed. Complete the manual installation and GPU checks separately.'
