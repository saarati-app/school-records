param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf} | Select-Object -First 1
if (!$edge) { throw 'Microsoft Edge was not found' }
$folder = if ($SelfTest) { [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ('Hani-Shortcut-'+[guid]::NewGuid().ToString('N')))).FullName } else { [Environment]::GetFolderPath('DesktopDirectory') }
$path = Join-Path $folder 'تحديث حضوري.lnk'
if (Test-Path -LiteralPath $path) { throw 'Shortcut already exists. Nothing changed.' }
$shell = New-Object -ComObject WScript.Shell
try {
$link = $shell.CreateShortcut($path)
$link.TargetPath = $edge
$link.Arguments = 'https://hather-ui.moe.gov.sa/dashboard'
$link.Description = 'سجّل الدخول في حضوري، ثم اضغط تحديث حضوري في Edge'
$link.Save()

$verify = $shell.CreateShortcut($path)
if ($verify.TargetPath -ne $edge -or $verify.Arguments -cne 'https://hather-ui.moe.gov.sa/dashboard') { throw 'Shortcut verification failed' }
if ($SelfTest) { 'Shortcut target verified in temporary folder' }
} finally {
 if ($SelfTest) {
  if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
  [IO.Directory]::Delete($folder)
 }
}
