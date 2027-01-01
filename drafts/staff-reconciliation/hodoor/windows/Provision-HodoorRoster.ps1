# Run only on the school Windows device. Raw identifiers stay in this process.
param([Parameter(Mandatory)][ValidateSet('Roster','Reference','Status','Pair')][string]$Action,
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
function Select-LocalReport([string]$title){
 Add-Type -AssemblyName System.Windows.Forms
 $dialog=New-Object System.Windows.Forms.OpenFileDialog
 try{
  $dialog.Title=$title
  $dialog.Filter='Excel workbook (*.xlsx)|*.xlsx'
  $dialog.CheckFileExists=$true
  $dialog.Multiselect=$false
  if($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK){return $null}
  return [IO.Path]::GetFullPath($dialog.FileName)
 }finally{$dialog.Dispose()}
}
function Read-LocalReport([string]$file){
 if($file -notmatch '^[A-Za-z]:\\' -or [IO.Path]::GetExtension($file) -ine '.xlsx'){throw 'Select a local Excel workbook'}
 $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($file))
 if($drive.DriveType -ne [IO.DriveType]::Fixed){throw 'Select a local fixed disk'}
 $item=Get-Item -LiteralPath $file
 if($item.PSIsContainer){throw 'Select a workbook'}
 $p=$item
 while($null -ne $p){
  if($p.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Redirected workbook or folder is not permitted'}
  if($p -is [IO.FileInfo]){$p=$p.Directory}else{$p=$p.Parent}
 }
 $stream=[IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
 try{
  if($stream.Length -lt 1 -or $stream.Length -gt 5MB){throw 'Workbook size out of range'}
  $memory=[IO.MemoryStream]::new()
  try{$stream.CopyTo($memory);return [Convert]::ToBase64String($memory.ToArray())}finally{$memory.Dispose()}
 }finally{$stream.Dispose()}
}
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
 'Pair' {
  $attendance=Select-LocalReport 'اختر تقرير الحضور والانصراف'
  if(!$attendance){return}
  $permissions=Select-LocalReport 'اختر تقرير الاستئذانات'
  if(!$permissions){return}
  if($attendance -ieq $permissions){throw 'Select two different workbooks'}
  $from=Read-Host 'من تاريخ (yyyy-MM-dd)'
  $to=Read-Host 'إلى تاريخ (yyyy-MM-dd)'
  $dateFormat='yyyy-MM-dd'
  $culture=[Globalization.CultureInfo]::InvariantCulture
  $start=[datetime]::ParseExact($from,$dateFormat,$culture)
  $end=[datetime]::ParseExact($to,$dateFormat,$culture)
  if($start -gt $end -or ($end-$start).TotalDays -gt 366 -or $end -gt [datetime]::Today){throw 'Invalid report period'}
  $review=Read-Host 'Confirm both reports cover the selected period (type REVIEWED)'
  if($review -cne 'REVIEWED'){return}
  $payload=@{attendance=(Read-LocalReport $attendance);permissions=(Read-LocalReport $permissions);from=$from;to=$to}
  $mode='approved-receive'
 }
}
try{
 $json=$payload|ConvertTo-Json -Compress -Depth 8
 $result=$json|& $py -I -B $runner $dir $mode
 if($LASTEXITCODE -ne 0){throw 'Local registry operation refused'}
 # Only the coded result may appear on screen. No original identity is echoed.
 $result
}finally{$payload=$null;$reference=$null;$json=$null;$attendance=$null;$permissions=$null}
