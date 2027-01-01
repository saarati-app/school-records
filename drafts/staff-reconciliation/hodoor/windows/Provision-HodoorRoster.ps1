# Run only on the school Windows device. Raw identifiers stay in this process.
param([Parameter(Mandatory)][ValidateSet('Roster','Reference','Status')][string]$Action,
      [string]$RosterFile)
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'Windows CurrentUser DPAPI is required'}
$local=Join-Path $env:LOCALAPPDATA 'Hani-Hodoor-Review'
$dir=Join-Path $local 'Protected'
if(!(Test-Path -LiteralPath $dir -PathType Container)){throw 'Protected local registry folder has not been provisioned'}
foreach($p in @($local,$dir)){
 if((Get-Item -LiteralPath $p).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Protected registry cannot be redirected'}
}
$py=Join-Path $local 'Runtime\python.exe'
$runner=Join-Path $PSScriptRoot '..\server\pair.py'
if(!(Test-Path -LiteralPath $py -PathType Leaf) -or !(Test-Path -LiteralPath $runner -PathType Leaf)){throw 'Verified candidate/runtime required'}
$payload=@{}
switch($Action){
 'Roster' {
  if(!$RosterFile){
   Add-Type -AssemblyName System.Windows.Forms
   $dialog=New-Object System.Windows.Forms.OpenFileDialog
   $dialog.Filter='Verified local roster (JSON)|*.json'
   if($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK){return}
   $RosterFile=$dialog.FileName
  }
  if((Get-Item -LiteralPath $RosterFile).Length -gt 256KB){throw 'Invalid local roster'}
  $review=Read-Host 'Confirm the roster was checked against the existing school accounts (type REVIEWED)'
  if($review -cne 'REVIEWED'){return}
  $payload=Get-Content -LiteralPath $RosterFile -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable
  $mode='approved-reserve'
 }
 'Reference' {
  $reference=Read-Host 'Enter the local evidence reference; original text remains on this device' -MaskInput
  $payload=@{reference=$reference};$mode='approved-reference'
 }
 'Status' {$mode='approved-status'}
}
try{
 $json=$payload|ConvertTo-Json -Compress -Depth 8
 $result=$json|& $py -I -B $runner $dir $mode
 if($LASTEXITCODE -ne 0){throw 'Local registry operation refused'}
 # Only the coded result may appear on screen. No original identity is echoed.
 $result
}finally{$payload=$null;$reference=$null;$json=$null}
