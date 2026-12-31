# PowerShell 7. Current user only. Never replace an existing native host.
param([Parameter(Mandatory)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId)
$ErrorActionPreference='Stop'
$reg='HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\sa.hani.hodoor'
$dir=Join-Path $env:LOCALAPPDATA 'Hani-Hodoor-Review\Host'
if((Test-Path $reg) -or (Test-Path $dir)){throw 'Existing installation. Review first.'}
$node=(Get-Command node.exe -CommandType Application).Source
$pwsh=(Get-Command pwsh.exe -CommandType Application).Source
if($node -match '[^\x20-\x7e]|[%"]'){throw 'Unsupported Node path'}
New-Item -ItemType Directory -Path $dir | Out-Null
$win=New-Item -ItemType Directory -Path (Join-Path $dir 'windows')
$server=New-Item -ItemType Directory -Path (Join-Path $dir 'server')
foreach($f in 'host.cjs','HodoorLocal.ps1','local-ledger.cjs'){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $win.FullName}
foreach($f in 'reconcile.cjs','reports.cjs','coded-batch.cjs'){Copy-Item -LiteralPath (Join-Path $PSScriptRoot "..\server\$f") -Destination $server.FullName}
@{id=$ExtensionId;pwsh=$pwsh}|ConvertTo-Json|Set-Content -Encoding utf8NoBOM (Join-Path $win.FullName 'native-settings.json')
$launcher=Join-Path $dir 'start.cmd'
@('@echo off',('@"'+$node+'" "%~dp0windows\host.cjs" %1'))|Set-Content -Encoding ascii $launcher
$file=Join-Path $dir 'host.json'
@{name='sa.hani.hodoor';description='Hani local review';path=$launcher;type='stdio';allowed_origins=@("chrome-extension://$ExtensionId/")}|ConvertTo-Json|Set-Content -Encoding utf8NoBOM $file
New-Item -Path $reg -Value $file | Out-Null
