$ErrorActionPreference = 'Stop'
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf} | Select-Object -First 1
if (!$edge) { throw 'Microsoft Edge was not found' }
$path = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'تحديث حضوري.lnk'
if (Test-Path -LiteralPath $path) { throw 'Shortcut already exists. Nothing changed.' }
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
$link.TargetPath = $edge
$link.Arguments = 'https://hather-ui.moe.gov.sa/dashboard'
$link.Description = 'فتح حضوري الرسمي في Microsoft Edge'
$link.Save()
