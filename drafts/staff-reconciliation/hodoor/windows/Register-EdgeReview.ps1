# PowerShell 7. Current user only. No developer-mode or security setting changes.
# The approved lane is invoked only after the manager has approved installation
# and the exact extension ID in Edge. Never replace an existing native host.
param([Parameter(Mandatory)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId,
      [switch]$Approved,
      [ValidatePattern('^[a-fA-F0-9]{64}$')][string]$PackageSHA256)
$ErrorActionPreference='Stop'
if(!$IsWindows){throw 'Windows only'}
$reg='HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\sa.hani.hodoor'
$local=Join-Path $env:LOCALAPPDATA 'Hani-Hodoor-Review'
$dir=Join-Path $local 'Host'
if((Test-Path $reg) -or (Test-Path -LiteralPath $dir)){throw 'Existing installation. Review first.'}
$node=(Get-Command node.exe -CommandType Application).Source
if($node -match '[^\x20-\x7e]|[%"]'){throw 'Unsupported Node path'}
function Assert-LocalItem([string]$Path){
 $item=Get-Item -LiteralPath $Path
 if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse point not permitted'}
 return $item
}
if($Approved){
 if(!$PackageSHA256){throw 'Verified package manifest SHA256 required'}
 $package=Join-Path $local 'Package'
 if([IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot)) -ine [IO.Path]::GetFullPath($package)){throw 'Install only from the reviewed local package directory'}
 foreach($p in @($local,$package,$PSScriptRoot,(Join-Path $package 'extension'),(Join-Path $package 'server'))){Assert-LocalItem $p|Out-Null}
 $manifestFile=Join-Path $package 'PACKAGE-SHA256.json'
 Assert-LocalItem $manifestFile|Out-Null
 if((Get-FileHash -Algorithm SHA256 -LiteralPath $manifestFile).Hash -ine $PackageSHA256){throw 'Package manifest hash mismatch'}
 $hashes=Get-Content -Raw -Encoding utf8 -LiteralPath $manifestFile|ConvertFrom-Json -AsHashtable
 foreach($entry in $hashes.GetEnumerator()){
  if($entry.Key -notmatch '^(?:extension|server|windows)/[A-Za-z0-9_.-]+$|^approved-package\.json$' -or $entry.Value -notmatch '^[a-f0-9]{64}$'){throw 'Unexpected package manifest entry'}
  $file=Join-Path $package $entry.Key
  Assert-LocalItem $file|Out-Null
  if((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ine $entry.Value){throw 'Package code hash mismatch'}
 }
 $cfg=Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $package 'approved-package.json')|ConvertFrom-Json
 $extension=Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $package 'extension\manifest.json')|ConvertFrom-Json
 $uri=[Uri]$cfg.origin
 if($cfg.mode -ne 'approved-coded' -or $uri.Scheme -ne 'https' -or $uri.GetLeftPart([UriPartial]::Authority) -cne $cfg.origin -or @($extension.host_permissions).Count -ne 2 -or $extension.host_permissions -notcontains 'https://hather-ui.moe.gov.sa/*' -or $extension.host_permissions -notcontains ($cfg.origin+'/*') -or $extension.version -ne $cfg.version){throw 'Approved endpoint and manifest mismatch'}
 $settings=Join-Path $PSScriptRoot 'native-settings.json'
 if(Test-Path -LiteralPath $settings){throw 'Existing settings. Review first.'}
 $protected=Join-Path $local 'Protected'
 $user=[Security.Principal.WindowsIdentity]::GetCurrent().User
 $system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
 if(!(Test-Path -LiteralPath $protected)){
  New-Item -ItemType Directory -Path $protected|Out-Null
  $acl=[Security.AccessControl.DirectorySecurity]::new()
  $acl.SetOwner($user)
  $acl.SetAccessRuleProtection($true,$false)
  foreach($sid in @($user,$system)){
   $rule=[Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
   $acl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $protected -AclObject $acl
 }
 Assert-LocalItem $protected|Out-Null
 $checkAcl=Get-Acl -LiteralPath $protected
 if(!$checkAcl.AreAccessRulesProtected){throw 'Protected folder must not inherit broad access'}
 foreach($rule in $checkAcl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
  if($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin @($user.Value,$system.Value)){throw 'Protected folder contains unexpected access'}
 }
 $hostCode=Join-Path $PSScriptRoot 'host.cjs'
 Assert-LocalItem $hostCode|Out-Null
 if($hostCode -match '[^\x20-\x7e]|[%"]'){throw 'Unsupported local package path'}
 # Settings are generated locally after Edge returns the exact approved ID.
 @{id=$ExtensionId;mode='approved-coded';origin=$cfg.origin}|ConvertTo-Json|Set-Content -Encoding utf8NoBOM -LiteralPath $settings
 New-Item -ItemType Directory -Path $dir|Out-Null
 $description='Hani coded local processing'
}else{
 New-Item -ItemType Directory -Path $dir|Out-Null
 $win=New-Item -ItemType Directory -Path (Join-Path $dir 'windows')
 $server=New-Item -ItemType Directory -Path (Join-Path $dir 'server')
 foreach($f in 'host.cjs'){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $win.FullName}
 foreach($f in 'reconcile.cjs','drop.cjs'){Copy-Item -LiteralPath (Join-Path $PSScriptRoot "..\server\$f") -Destination $server.FullName}
 @{id=$ExtensionId}|ConvertTo-Json|Set-Content -Encoding utf8NoBOM -LiteralPath (Join-Path $win.FullName 'native-settings.json')
 $hostCode=Join-Path $win.FullName 'host.cjs'
 $description='Hani local review'
}
if($hostCode -match '[^\x20-\x7e]|[%"]'){throw 'Unsupported local package path'}
$launcher=Join-Path $dir 'start.cmd'
@('@echo off',('@"'+$node+'" "'+$hostCode+'" %1'))|Set-Content -Encoding ascii -LiteralPath $launcher
$file=Join-Path $dir 'host.json'
@{name='sa.hani.hodoor';description=$description;path=$launcher;type='stdio';allowed_origins=@("chrome-extension://$ExtensionId/")}|ConvertTo-Json|Set-Content -Encoding utf8NoBOM -LiteralPath $file
$parent=Split-Path -Parent $reg
if(!(Test-Path $parent)){
 $edgeKey=Split-Path -Parent $parent
 if(!(Test-Path $edgeKey)){throw 'Edge registration location unavailable'}
 New-Item -Path $parent|Out-Null
}
New-Item -Path $reg -Value $file|Out-Null
$installed=(Get-Item -LiteralPath $reg).GetValue('')
if($installed -cne $file){throw 'Native host registration verification failed'}
'Native host registered for the exact extension ID only. Shortcut unchanged.'
