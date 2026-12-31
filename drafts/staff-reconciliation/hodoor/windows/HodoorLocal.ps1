param([switch]$NativeImport,[string]$FromDay,[string]$ToDay,[switch]$SelfTest,[switch]$GuiTest,[switch]$GuiSelfTest,[string]$Attendance,[string]$Permissions,[switch]$PreviewOnly)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.Security
function Text($v){ if($null -eq $v){return ''}; $s=([string]$v).Trim(); for($i=0;$i -lt 10;$i++){ $s=$s.Replace(('٠١٢٣٤٥٦٧٨٩'[$i]),([char](48+$i))).Replace(('۰۱۲۳۴۵۶۷۸۹'[$i]),([char](48+$i))) }; return $s }
function Read-SafeXml($entry) {
 if($entry.Length -gt 16MB){throw 'XML size limit'}
 $settings=[System.Xml.XmlReaderSettings]::new();$settings.DtdProcessing=[System.Xml.DtdProcessing]::Prohibit;$settings.XmlResolver=$null;$settings.MaxCharactersInDocument=16MB
 $stream=$entry.Open();$reader=[System.Xml.XmlReader]::Create($stream,$settings)
 try{$doc=[System.Xml.XmlDocument]::new();$doc.XmlResolver=$null;$doc.Load($reader);return ,$doc}finally{$reader.Dispose();$stream.Dispose()}
}
function Read-Sheet([string]$path) {
 $item=Get-Item -LiteralPath $path;if($item.Extension -ne '.xlsx' -or $item.Length -gt 8MB){throw 'XLSX only, maximum 8 MB'}
 $z=[IO.Compression.ZipFile]::OpenRead($item.FullName)
 try{
  if($z.Entries.Count -gt 128){throw 'Archive limit'}
  $total=0L;$entries=@{};foreach($ent in $z.Entries){$name=$ent.FullName;$total += $ent.Length;if($total -gt 48MB -or $ent.Length -gt 16MB -or $name.StartsWith('/') -or $name.Contains('\') -or $name.Split('/') -contains '..' -or $name -match 'vbaProject|externalLinks|embeddings|activeX' -or $entries.ContainsKey($name)){throw 'Unsafe workbook'};$entries[$name]=$ent}
  $wb=Read-SafeXml $entries['xl/workbook.xml'];$sheets=@($wb.SelectNodes("//*[local-name()='sheet']"));if($sheets.Count -ne 1){throw 'Single sheet required'}
  $rid=$sheets[0].GetAttribute('id','http://schemas.openxmlformats.org/officeDocument/2006/relationships');$rels=Read-SafeXml $entries['xl/_rels/workbook.xml.rels']
  $rel=@($rels.SelectNodes("//*[local-name()='Relationship']") | Where-Object {$_.GetAttribute('Id') -eq $rid});if($rel.Count -ne 1 -or $rel[0].GetAttribute('TargetMode') -eq 'External'){throw 'Unsafe relationship'}
  $target=$rel[0].GetAttribute('Target');if($target.StartsWith('/')){$target=$target.TrimStart('/')}else{$target='xl/'+$target}
  if(-not $target.StartsWith('xl/worksheets/') -or -not $entries.ContainsKey($target)){throw 'Invalid worksheet'}
  $strings=@();if($entries.ContainsKey('xl/sharedStrings.xml')){$ss=Read-SafeXml $entries['xl/sharedStrings.xml'];$strings=@($ss.SelectNodes("//*[local-name()='si']") | ForEach-Object {(@($_.SelectNodes(".//*[local-name()='t']")|ForEach-Object InnerText) -join '')})}
  $ws=Read-SafeXml $entries[$target];$rows=[Collections.Generic.List[object]]::new()
  foreach($row in $ws.SelectNodes("//*[local-name()='row']")) {
   $n=[int]$row.GetAttribute('r');if($n -lt 1 -or $n -gt 20000){throw 'Row limit'}
   $cells=@{};foreach($c in $row.SelectNodes("./*[local-name()='c']")){
    $ref=$c.GetAttribute('r');if($ref -notmatch '^([A-Z]+)[0-9]+$'){throw 'Invalid cell reference'}
    $col=$Matches[1];$idx=0;foreach($ch in $col.ToCharArray()){$idx=$idx*26+[int]$ch-64};if($idx -gt 80){throw 'Column limit'}
    if($null -ne $c.SelectSingleNode("./*[local-name()='f']")){throw 'Formula not accepted'}
    $v=$c.SelectSingleNode("./*[local-name()='v']");$val=if($v){$v.InnerText}else{''};$kind=$c.GetAttribute('t')
    if($kind -eq 's'){$index=[int]$val;if($index -lt 0 -or $index -ge $strings.Count){throw 'Invalid shared string'};$val=$strings[$index]}elseif($kind -eq 'inlineStr'){$val=(@($c.SelectNodes(".//*[local-name()='t']")|ForEach-Object InnerText)-join '')}
    $cells[$idx]=Text $val
   };$rows.Add([pscustomobject]@{number=$n;cells=$cells})
  };return ,$rows.ToArray()
 }finally{$z.Dispose()}
}
$headerMaps=@{
 attendance=@{identity=@('السجل المدني');name=@('الإسم','الاسم','اسم الموظف');date=@('التاريخ');state=@('حالة التحضير');arrival=@('توقيت الحضور');departure=@('توقيت الإنصراف','توقيت الانصراف')}
 permissions=@{identity=@('السجل المدني');request=@('رقم الطلب');status=@('حالة الطلب');type=@('نوع الطلب');fromDate=@('من تاريخ');toDate=@('إلى تاريخ','الى تاريخ');from=@('من وقت');to=@('إلى وقت','الى وقت')}
}
$attendanceStates=@{'غياب'='absent';'مكتمل'='present';'دوام مكتمل'='present';'إجازة سنوية'='leave';'اجازة سنوية'='leave';'إجازة عمل'='leave';'استئذان طارئ'='present';'استئذان عمل'='present';'خروج تلقائي'='unrecorded';'إجازة مرضية'='leave'}
$permissionStates=@{'مقبول'='approved';'مرفوض'='rejected';'تحت الإجراء'='pending';'تحت الاجراء'='pending'}
function Map-Header($rows,$kind){$candidates=@();foreach($row in @($rows|Where-Object {$_.number -le 12})){$map=@{};$valid=$true;foreach($field in $headerMaps[$kind].Keys){$matches=@($row.cells.Keys|Where-Object {$headerMaps[$kind][$field] -contains $row.cells[$_]});if($matches.Count -ne 1){$valid=$false;break};$map[$field]=$matches[0]};if($valid){$candidates+=@([pscustomobject]@{number=$row.number;map=$map})}};if($candidates.Count -ne 1){throw 'Headers do not match official report'};return $candidates[0]}
function Day([string]$s){$value=Text $s;$w=$null;if($value -match '^(?:([A-Za-z]+|[\u0600-\u06ff]+)\s+)?(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$'){$w=$Matches[1];$y=[int]$Matches[4];if($y -lt 100){$y+=2000};$d=[datetime]::new($y,[int]$Matches[3],[int]$Matches[2]);if($w){$map=@{'Sunday'=0;'Monday'=1;'Tuesday'=2;'Wednesday'=3;'Thursday'=4;'Friday'=5;'Saturday'=6;'الأحد'=0;'الاحد'=0;'الاثنين'=1;'الإثنين'=1;'الثلاثاء'=2;'الأربعاء'=3;'الاربعاء'=3;'الخميس'=4;'الجمعة'=5;'السبت'=6};if(-not $map.ContainsKey($w) -or [int]$d.DayOfWeek -ne $map[$w]){throw 'Weekday mismatch'}};return $d.ToString('yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture)};return [datetime]::ParseExact($value,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture).ToString('yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture)}
function Clock([string]$s){$v=Text $s;if($v -in @('','-')){return '-'};if($v -notmatch '^(\d{1,2}):(\d{2})(?::\d{2})?$' -or [int]$Matches[1] -gt 23 -or [int]$Matches[2] -gt 59){throw 'Invalid clock'};return ('{0:00}:{1:00}' -f [int]$Matches[1],[int]$Matches[2])}
function Private-Id([string]$id,[byte[]]$key){$h=[Security.Cryptography.HMACSHA256]::new($key);try{return 'staff-'+[Convert]::ToHexString($h.ComputeHash([Text.Encoding]::UTF8.GetBytes($id))).ToLowerInvariant()}finally{$h.Dispose()}}
function Decode-Batch([string]$a,[string]$p,[byte[]]$key) {
 $out=@{attendance=@();permissions=@();roster=@();issues=@();attendanceDigest=(Get-FileHash -LiteralPath $a -Algorithm SHA256).Hash.ToLowerInvariant();permissionDigest=(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant()}
 $teachers=@{};foreach($kind in @('attendance','permissions')){$path=if($kind -eq 'attendance'){$a}else{$p};$rows=Read-Sheet $path;$head=Map-Header $rows $kind
  foreach($row in @($rows|Where-Object {$_.number -gt $head.number})) {
   $g={param($field) Text $row.cells[$head.map[$field]]};if(-not @($row.cells.Values|Where-Object {$_}).Count){continue}
   try{$id=&$g 'identity';if(-not $id){throw 'No identity'};$teacher=Private-Id $id $key
    if($kind -eq 'attendance'){$name=&$g 'name';if(-not $name -or $name.Length -gt 200){throw 'No name'};if($teachers.ContainsKey($teacher) -and $teachers[$teacher] -ne $name){throw 'Conflicting names'};$teachers[$teacher]=$name;$st=&$g 'state';if(-not $attendanceStates.ContainsKey($st)){throw 'Unknown status'};$out.attendance+=@(@{teacher=$teacher;day=(Day (&$g 'date'));state=$attendanceStates[$st];sourceLabel=$st;arrival=(Clock (&$g 'arrival'));departure=(Clock (&$g 'departure'));exits=@()})}
    else{$st=&$g 'status';if(-not $permissionStates.ContainsKey($st)){throw 'Unknown permission status'};$d=Day (&$g 'fromDate');$end=Day (&$g 'toDate');$f=Clock (&$g 'from');$t=Clock (&$g 'to');$req=&$g 'request';if($d -ne $end -or $f -eq '-' -or $t -eq '-' -or $f -ge $t -or $req -notmatch '^[A-Za-z0-9_-]{1,100}$'){throw 'Permission needs review'};$out.permissions+=@(@{teacher=$teacher;day=$d;requestId=(Private-Id ('request:'+ $req) $key);status=$permissionStates[$st];type=(&$g 'type');from=$f;to=$t})}
   }catch{$out.issues+=@(@{kind=$kind;row=$row.number;reason='needs-review'})}
  }
 };foreach($v in $teachers.GetEnumerator()){$out.roster+=@(@{id=$v.Key;name=$v.Value})};return $out
}
function Invoke-Engine($request){
 $portable=Join-Path $env:USERPROFILE 'MohammadPrivateAssistant\runtime\node-v24.24.0-win-x64\node.exe'; $exe=if(Test-Path -LiteralPath $portable){$portable}else{(Get-Command node -ErrorAction Stop).Source};$script=Join-Path $PSScriptRoot 'local-ledger.cjs';$psi=[Diagnostics.ProcessStartInfo]::new($exe);$psi.ArgumentList.Add($script);$psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true;$psi.StandardInputEncoding=[Text.UTF8Encoding]::new($false);$psi.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
 $proc=[Diagnostics.Process]::Start($psi);try{$proc.StandardInput.Write(($request|ConvertTo-Json -Depth 100 -Compress));$proc.StandardInput.Close();$result=$proc.StandardOutput.ReadToEnd();$null=$proc.StandardError.ReadToEnd();$proc.WaitForExit();$data=$result|ConvertFrom-Json -AsHashtable;if(-not $data.ok){throw $data.error};return $data.result}finally{$proc.Dispose()}
}
function Protect-Bytes([byte[]]$b){return ,[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)}
function Unprotect-Bytes([byte[]]$b){return ,[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)}
if($SelfTest){
 if(-not $Attendance -or -not $Permissions){throw 'Synthetic paths required'}
 $key=[Security.Cryptography.RandomNumberGenerator]::GetBytes(32);$sealed=Protect-Bytes $key;$open=Unprotect-Bytes $sealed;if([Convert]::ToBase64String($key) -ne [Convert]::ToBase64String($open)){throw 'DPAPI test failure'}
 $batch=Decode-Batch $Attendance $Permissions $open;if($batch.attendance[0].day -ne '2027-01-31' -or $batch.permissions[0].day -ne '2027-01-31'){throw 'Gregorian date must remain 2027-01-31 on Arabic Windows'};if($batch.issues.Count){throw "Synthetic decode issues: $($batch.issues.Count)"}
 $json=$batch|ConvertTo-Json -Depth 30 -Compress;if($json -match 'TEST-DEMO'){throw 'Raw identifier leaked'}
 $empty=Invoke-Engine @{action='empty'};$preview=Invoke-Engine @{action='preview';state=$empty;batch=$batch};$commit=Invoke-Engine @{action='commit';state=$empty;batch=$batch;options=@{token=$preview.token}}
 $sealedState=Protect-Bytes ([Text.Encoding]::UTF8.GetBytes(($commit.state|ConvertTo-Json -Compress -Depth 100)));$restored=[Text.Encoding]::UTF8.GetString((Unprotect-Bytes $sealedState))|ConvertFrom-Json -AsHashtable
 $replay=Invoke-Engine @{action='preview';state=$restored;batch=$batch};if(-not $replay.duplicate){throw 'Replay detected as new'}
 'WINDOWS_LOCAL_XLSX_AND_DPAPI_SELFTEST_PASS';"Attendance normalized: $($batch.attendance.Count); permission normalized: $($batch.permissions.Count); unique stored rows: $($restored.observations.Count); raw ID removed; encrypted recovery verified; repeat prevented.";exit 0
}

# Native local viewer. No browser session, no URL, no server/telemetry.
if($PreviewOnly){return}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$storeDir=if($GuiTest -or $GuiSelfTest){Join-Path (Split-Path -Parent $PSScriptRoot) 'Synthetic-GUI-Data-R4'}else{Join-Path $env:LOCALAPPDATA 'Hani-Hodoor-Review\Data'}
$statePath=Join-Path $storeDir 'ledger.dpapi'
function Read-Ledger {
 if(Test-Path -LiteralPath $statePath){return ([Text.Encoding]::UTF8.GetString((Unprotect-Bytes ([IO.File]::ReadAllBytes($statePath))))|ConvertFrom-Json -AsHashtable)}
 return @{key=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32));state=(Invoke-Engine @{action='empty'})}
}
function Save-Ledger($record){
 [IO.Directory]::CreateDirectory($storeDir)|Out-Null
 $bytes=Protect-Bytes ([Text.Encoding]::UTF8.GetBytes(($record|ConvertTo-Json -Depth 100 -Compress)))
 $tmp=Join-Path $storeDir ('pending-'+[guid]::NewGuid().ToString('N')+'.dpapi');[IO.File]::WriteAllBytes($tmp,$bytes)
 if(Test-Path -LiteralPath $statePath){[IO.File]::Replace($tmp,$statePath,($statePath+'.previous'))}else{[IO.File]::Move($tmp,$statePath)}
}
# Named mutex prevents racing imports across two local windows.
$mutex=[Threading.Mutex]::new($false,'Local\HaniHodoorLedgerCurrentUser');if(-not $mutex.WaitOne(0)){if($NativeImport){throw 'Busy'};[Windows.Forms.MessageBox]::Show('نافذة حضوري المحلية مفتوحة بالفعل.');return}
try{
 $script:ledger=Read-Ledger
 if($NativeImport){
  $key=[Convert]::FromBase64String($script:ledger.key)
  $batch=Decode-Batch $Attendance $Permissions $key
  if(!$batch.attendance.Count -or $batch.issues.Count){throw 'Needs review'}
  $known=@{}
  foreach($row in $batch.attendance){$known[$row.teacher]=$true}
  foreach($row in @($batch.attendance)+@($batch.permissions)){
   if(!$known.ContainsKey($row.teacher) -or $row.day -lt $FromDay -or $row.day -gt $ToDay){throw 'Unexpected period or employee'}
  }
  $coded=Invoke-Engine @{action='coded';batch=$batch;from=$FromDay;to=$ToDay}
  $pre=Invoke-Engine @{action='preview';state=$script:ledger.state;batch=$batch}
  if($pre.duplicate){'duplicate';return}
  if($pre.changed){
   $choice=[Windows.Forms.MessageBox]::Show(("تغيّر مصدر "+$pre.changed+" سجلًا. افتح الاستيراد اليدوي بنفس الملفين لمراجعة الفروق. لن تُحفظ التغييرات الآن."),'مراجعة حضوري','OK','Warning')
   throw 'Review changed source'
  }
  $result=Invoke-Engine @{action='commit';state=$script:ledger.state;batch=$batch;options=@{token=$pre.token}}
  Save-Ledger @{key=$script:ledger.key;state=$result.state;reviewBatch=$coded}
  'saved'
  return
 }
 $f=[Windows.Forms.Form]::new();$f.Text='حضوري المحلي — سجلاتي المدرسية';$f.Width=1050;$f.Height=800;$f.MinimumSize=[Drawing.Size]::new(850,650);$f.RightToLeft='Yes';$f.RightToLeftLayout=$true;$f.StartPosition='CenterScreen';$f.Font=[Drawing.Font]::new('Arial',12);$f.BackColor=[Drawing.Color]::FromArgb(239,246,242)
 $panel=[Windows.Forms.FlowLayoutPanel]::new();$panel.Dock='Top';$panel.Height=325;$panel.AutoScroll=$true;$panel.RightToLeft='Yes';$panel.WrapContents=$true;$f.Controls.Add($panel)
 function Label($txt,$width=260){$l=[Windows.Forms.Label]::new();$l.Text=$txt;$l.Width=$width;$l.Height=29;$l.TextAlign='MiddleRight';$panel.Controls.Add($l);return $l}
 function TextBox($txt='',$width=125){$t=[Windows.Forms.TextBox]::new();$t.Text=$txt;$t.Width=$width;$panel.Controls.Add($t);return $t}
 function Button($txt,$width=200){$b=[Windows.Forms.Button]::new();$b.Text=$txt;$b.Width=$width;$b.Height=40;$b.BackColor=[Drawing.Color]::FromArgb(21,84,71);$b.ForeColor=[Drawing.Color]::White;$b.FlatStyle='Flat';$panel.Controls.Add($b);return $b}
 $null=Label 'وضع محلي: لا رفع إلى مرفقي ولا إصدار حسم آلي' 900
 $aButton=Button 'اختيار ملف الحضور';$aLabel=Label 'لم يُحدد ملف' 285;$pButton=Button 'اختيار ملف الاستئذانات';$pLabel=Label 'لم يُحدد ملف' 285
 $script:ad=$null;$script:pd=$null
 function Pick-File {$dlg=[Windows.Forms.OpenFileDialog]::new();$dlg.Filter='Excel XLSX (*.xlsx)|*.xlsx';$dlg.Multiselect=$false;if($dlg.ShowDialog() -eq 'OK'){return $dlg.FileName};return $null}
 $aButton.Add_Click({$p=Pick-File;if($p){$script:ad=$p;$aLabel.Text=[IO.Path]::GetFileName($p)}})
 $pButton.Add_Click({$p=Pick-File;if($p){$script:pd=$p;$pLabel.Text=[IO.Path]::GetFileName($p)}})
 $null=Label 'بداية الفترة (ميلادي)' 150;$from=TextBox '' 130;$null=Label 'نهاية الفترة' 95;$to=TextBox '' 130;$null=Label 'السنة المالية' 95;$year=TextBox ([datetime]::Now.Year.ToString()) 75
 $null=Label 'بداية الدوام' 105;$start=TextBox '' 75
 $ends=@();foreach($d in @('الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس')){$null=Label $d 70;$ends+=@(TextBox '' 75)}
 $import=Button 'فحص واستيراد';$configure=Button 'حفظ توقيت الفترة';$null=Label 'المعلم' 65;$teachers=[Windows.Forms.ComboBox]::new();$teachers.DropDownStyle='DropDownList';$teachers.Width=230;$panel.Controls.Add($teachers)
 $refresh=Button 'عرض التقريرين';$counts=Label 'لا توجد نتائج بعد.' 900
 $tabs=[Windows.Forms.TabControl]::new();$tabs.Dock='Fill';$tabs.RightToLeft='Yes';$tabs.RightToLeftLayout=$true;$f.Controls.Add($tabs);$tabs.BringToFront()
 function Table($title,$columns){$tab=[Windows.Forms.TabPage]::new($title);$grid=[Windows.Forms.DataGridView]::new();$grid.Dock='Fill';$grid.ReadOnly=$true;$grid.AllowUserToAddRows=$false;$grid.AllowUserToDeleteRows=$false;$grid.RowHeadersVisible=$false;$grid.AutoSizeColumnsMode='Fill';$grid.AutoSizeRowsMode='AllCells';$grid.DefaultCellStyle.WrapMode='True';$grid.RightToLeft='Yes';foreach($col in $columns){$null=$grid.Columns.Add($col,$col)};$tab.Controls.Add($grid);$tabs.TabPages.Add($tab);return $grid}
 $abs=Table 'الغياب وبوابة التعلم' @('اليوم','حالة حضوري','المرجع','بوابة التعلم','المراجعة')
 $tim=Table 'التأخر والخروج والاستئذانات' @('اليوم','نوع الواقعة','من','إلى','المدة بالدقائق','الحالة')
$tasks=Table 'المهام والمسودات المقترحة' @('التاريخ / الحد','النوع','المدة','الحالة')
$null=Label 'مراجعة الواقعة المحددة' 170;$dec=[Windows.Forms.ComboBox]::new();$dec.DropDownStyle='DropDownList';$dec.Width=170;$dec.Items.AddRange(@('عذر مقبول','عذر غير مقبول','موثق'));$panel.Controls.Add($dec)
$null=Label 'المرجع / السبب' 120;$evidence=TextBox '' 260;$linkedRef=[Windows.Forms.CheckBox]::new();$linkedRef.Text='أدخلت مرجعًا موثقًا';$linkedRef.AutoSize=$true;$panel.Controls.Add($linkedRef);$reviewButton=Button 'حفظ قرار المراجعة' 180
$portalCombo=[Windows.Forms.ComboBox]::new();$portalCombo.Width=185;$portalCombo.DropDownStyle='DropDownList';$portalCombo.Items.AddRange(@('أفاد بالرفع','أفاد بعدم الرفع','تم التحقق من الرفع','لم يثبت الرفع'));$panel.Controls.Add($portalCombo);$portalButton=Button 'حفظ حالة بوابة التعلم' 190
$null=Label 'تاريخ التقويم' 110;$calendarDate=TextBox '' 125;$mode=[Windows.Forms.ComboBox]::new();$mode.Width=150;$mode.DropDownStyle='DropDownList';$mode.Items.AddRange(@('عطلة رسمية','إجازة مطولة','دوام عن بعد','دوام اعتيادي'));$panel.Controls.Add($mode);$calendarButton=Button 'حفظ مرجع التقويم' 175
function Save-Decision($res){$candidate=@{key=$script:ledger.key;state=$res};Save-Ledger $candidate;$script:ledger=$candidate;$refresh.PerformClick()}
$reviewButton.Add_Click({try{$target=if($tabs.SelectedIndex -eq 0){$abs.CurrentRow}else{$tim.CurrentRow};if(-not $target -or -not $target.Tag -or $null -eq $target.Tag.version){throw 'حدد واقعة الغياب أو التأخر الفعلية وليس طلب الاستئذان.'};if($dec.SelectedIndex -lt 0){throw 'حدد قرارك.'};$decision=@('accepted','rejected','documented')[$dec.SelectedIndex];$res=Invoke-Engine @{action='review';state=$script:ledger.state;args=@{teacher=$teachers.SelectedItem.Id;id=$target.Tag.id;currentVersion=$target.Tag.version;decision=$decision;hasReference=$linkedRef.Checked;evidence=$evidence.Text}};Save-Decision $res;$linkedRef.Checked=$false;$evidence.Clear()}catch{Error-Box $_.Exception.Message}})
$portalButton.Add_Click({try{if($tabs.SelectedIndex -ne 0 -or -not $abs.CurrentRow -or $portalCombo.SelectedIndex -lt 0){throw 'حدد يوم غياب وحالة بوابة التعلم.'};$status=@('reported','not-raised','verified','not-verified')[$portalCombo.SelectedIndex];$res=Invoke-Engine @{action='portal';state=$script:ledger.state;args=@{teacher=$teachers.SelectedItem.Id;day=[string]$abs.CurrentRow.Cells[0].Value;status=$status;evidence=$evidence.Text}};Save-Decision $res;$evidence.Clear()}catch{Error-Box $_.Exception.Message}})
$calendarButton.Add_Click({try{if($mode.SelectedIndex -lt 0){throw 'حدد نوع اليوم.'};$status=@('official','extended','remote','working')[$mode.SelectedIndex];$res=Invoke-Engine @{action='calendar';state=$script:ledger.state;args=@{day=$calendarDate.Text;mode=$status;evidence=$evidence.Text}};Save-Decision $res;$evidence.Clear()}catch{Error-Box $_.Exception.Message}})
 function Fill-Roster {$teachers.Items.Clear();foreach($r in $script:ledger.state.roster){$null=$teachers.Items.Add([pscustomobject]@{Name=$r.name;Id=$r.id})};$teachers.DisplayMember='Name';if($teachers.Items.Count){$teachers.SelectedIndex=0}}
 function Error-Box($msg){if($GuiSelfTest){$script:lastTestMessage=[string]$msg;return};[Windows.Forms.MessageBox]::Show([string]$msg,'حضوري المحلي','OK','Warning')|Out-Null}
 $import.Add_Click({try{if(-not $script:ad -or -not $script:pd){throw 'اختر ملفي Excel أولًا.'};$batch=Decode-Batch $script:ad $script:pd ([Convert]::FromBase64String($script:ledger.key));if($batch.issues.Count){throw ('صفوف تحتاج مراجعة: '+$batch.issues.Count+'. لم يتم الحفظ.')}
  $pre=Invoke-Engine @{action='preview';state=$script:ledger.state;batch=$batch};if($pre.duplicate){Error-Box 'هذه الدفعة محفوظة مسبقًا. لا تكرار.';return}
  if($pre.changed -and !$GuiSelfTest){
   foreach($diff in $pre.differences){
    $person=@($batch.roster|Where-Object {$_.id -eq $diff.teacher})
    $label=if($person.Count){$person[0].name}else{'معلم غير مطابق'}
    if(!$person.Count){throw 'تعذرت مطابقة صاحب التغيير'}
    $answer=[Windows.Forms.MessageBox]::Show(($label+' · '+$diff.day+[Environment]::NewLine+'السابق: '+$diff.before+[Environment]::NewLine+'الوارد: '+$diff.after+[Environment]::NewLine+'هل توافق على هذا التغيير ضمن الدفعة؟'),'مراجعة تغيير المصدر','YesNo','Question')
    if($answer -ne 'Yes'){return}
   }
  }
  $reply=if($GuiSelfTest){'Yes'}else{[Windows.Forms.MessageBox]::Show(("جديد: "+$pre.added+" — تغييرات مصادر: "+$pre.changed+". راجع أي تغييرات قبل الحفظ. هل تعتمد الاستيراد المحلي؟"),'معاينة الاستيراد','YesNo','Question')};if($reply -ne 'Yes'){return}
  $result=Invoke-Engine @{action='commit';state=$script:ledger.state;batch=$batch;options=@{token=$pre.token;acknowledgeChanges=$true}}
  $candidate=@{key=$script:ledger.key;state=$result.state};Save-Ledger $candidate;$script:ledger=$candidate;Fill-Roster;$abs.Rows.Clear();$tim.Rows.Clear();$tasks.Rows.Clear();$counts.Text='تم الحفظ مشفرًا على هذا الكمبيوتر فقط.'
 }catch{Error-Box $_.Exception.Message}})
 $configure.Add_Click({try{$candidateState=Invoke-Engine @{action='configure';state=$script:ledger.state;config=@{from=$from.Text;to=$to.Text;weekdayStart=$start.Text;weekdayEnd=@($ends|ForEach-Object Text)}};$candidate=@{key=$script:ledger.key;state=$candidateState};Save-Ledger $candidate;$script:ledger=$candidate;$abs.Rows.Clear();$tim.Rows.Clear();$tasks.Rows.Clear();$counts.Text='حُفظ توقيت الفترة محليًا؛ تحقق من مطابقته للجدول المعتمد.'}catch{Error-Box $_.Exception.Message}})
 function Time-Label($n){if($null -eq $n){return '—'};return ('{0:00}:{1:00}' -f [math]::Floor($n/60),($n%60))}
 $refresh.Add_Click({try{if(-not $teachers.SelectedItem){throw 'اختر معلماً.'};$r=Invoke-Engine @{action='report';state=$script:ledger.state;args=@{teacher=$teachers.SelectedItem.Id;termFrom=$from.Text;termTo=$to.Text;financialYear=$year.Text}};$counts.Text=('أيام الغياب: {0} | بلا مرجع: {1} | المقبول: {2} د | غير المقبول: {3} د' -f $r.counts.absenceDays,$r.counts.unreferencedAbsenceDays,$r.counts.acceptedMinutes,$r.counts.rejectedMinutes);$abs.Rows.Clear();$tim.Rows.Clear();$tasks.Rows.Clear()
  foreach($x in $r.absenceReport){$i=$abs.Rows.Add($x.day,$x.rawStatus,($(if($x.'مرجع'.Count){'مرجع موجود'}else{'بلا مرجع'})),$x.learningPortal,$x.'نتيجة');$abs.Rows[$i].Tag=$x;if($x.red){$abs.Rows[$i].DefaultCellStyle.BackColor=[Drawing.Color]::MistyRose}elseif($x.'مرجع'.Count){$abs.Rows[$i].DefaultCellStyle.BackColor=[Drawing.Color]::AliceBlue}}
  foreach($row in $r.timeReport){foreach($x in $row.incidents){$duration=if($x.Contains('مدة_الطلب')){'طلب '+$x.'مدة_الطلب'}else{$x.'مدة'};$i=$tim.Rows.Add($row.day,$x.'نوع',(Time-Label $x.'من'),(Time-Label $x.'إلى'),$duration,((@($x.'نوع_الاستئذان')+@($x.'حالة_حضوري')+@($x.'نتيجة'))-join ' · '));$tim.Rows[$i].Tag=$x;if($x.red){$tim.Rows[$i].DefaultCellStyle.BackColor=[Drawing.Color]::MistyRose}elseif($x.'مرجع'.Count){$tim.Rows[$i].DefaultCellStyle.BackColor=[Drawing.Color]::AliceBlue}}}
  $drafts=Invoke-Engine @{action='proposed-tasks';state=$script:ledger.state;args=@{teacher=$teachers.SelectedItem.Id;termFrom=$from.Text;termTo=$to.Text;financialYear=$year.Text}}
  foreach($x in $drafts.individual){$null=$tasks.Rows.Add($x.day,$x.kind,$x.minutes,$x.text)}
  foreach($x in $drafts.thresholds){$null=$tasks.Rows.Add(('حد '+$x.hours+' ساعات'),$(if($x.hours -eq 2){'تنبيه شفهي'}elseif($x.hours -eq 7){'مسودة إحالة حسم'}else{'تنبيه تراكمي'}),$drafts.reviewedUnacceptedMinutes,$x.text)}
 }catch{Error-Box $_.Exception.Message}})
 if($GuiTest -or $GuiSelfTest){$f.Text='حضوري المحلي — اختبار وهمي فقط'; $script:ad=$Attendance;$script:pd=$Permissions;$aLabel.Text='ملف حضور وهمي';$pLabel.Text='ملف استئذان وهمي';$from.Text='2027-01-31';$to.Text='2027-02-04';$year.Text='2027';$start.Text='06:45';for($i=0;$i -lt 5;$i++){$ends[$i].Text=if($i -eq 4){'10:57'}else{'11:33'}}};Fill-Roster;[Windows.Forms.Application]::EnableVisualStyles()
if($GuiSelfTest){
 $script:lastTestMessage='';$script:qaFailure=$null
 $f.Add_Shown({try{
   $configure.PerformClick();if($script:lastTestMessage){throw $script:lastTestMessage}
   $import.PerformClick();if($script:lastTestMessage -and $script:lastTestMessage -notmatch 'محفوظة مسبقًا'){throw $script:lastTestMessage}
   if($teachers.Items.Count -ne 1){throw 'Roster count mismatch'}
   $refresh.PerformClick();if($tim.Rows.Count -ne 3){throw ('Time rows: '+$tim.Rows.Count)};if($tasks.Rows.Count -ne 1){throw ('Expected one unreferenced incident draft: '+$tasks.Rows.Count)}
   $tabs.SelectedIndex=1;$tim.CurrentCell=$tim.Rows[0].Cells[0];$dec.SelectedIndex=1;$evidence.Text='SYNTHETIC-REVIEW';$script:lastTestMessage='';$reviewButton.PerformClick();if($script:lastTestMessage){throw $script:lastTestMessage}
   $report=Invoke-Engine @{action='report';state=$script:ledger.state;args=@{teacher=$teachers.SelectedItem.Id;termFrom=$from.Text;termTo=$to.Text;financialYear=$year.Text}};if($report.counts.rejectedMinutes -ne 15){throw ('Wrong reviewed minutes: '+$report.counts.rejectedMinutes)}
   $calendarDate.Text='2027-01-31';$mode.SelectedIndex=0;$evidence.Text='SYNTHETIC-HOLIDAY';$calendarButton.PerformClick();if($script:lastTestMessage){throw $script:lastTestMessage};if($tim.Rows.Count -ne 0){throw 'Holiday not excluded'};if($tasks.Rows.Count -ne 0){throw 'Holiday generated draft'}
   $mode.SelectedIndex=3;$evidence.Text='SYNTHETIC-WORKDAY';$calendarButton.PerformClick();if($script:lastTestMessage){throw $script:lastTestMessage};if($tim.Rows.Count -ne 3){throw 'Workday not restored'}
   $before=$script:ledger.state.observations.Count;$import.PerformClick();if($script:ledger.state.observations.Count -ne $before){throw 'Duplicate changed ledger'}
   $restored=Read-Ledger;if($restored.state.observations.Count -ne 1){throw 'Encrypted ledger restore mismatch'}
   Write-Output 'WINDOWS_NATIVE_GUI_EVENT_PIPELINE_PASS'
 }catch{$script:qaFailure=$_.Exception.Message}finally{$f.Close()}})
}
$null=$f.ShowDialog()
if($GuiSelfTest -and $script:qaFailure){throw $script:qaFailure};if($GuiSelfTest){Write-Output 'WINDOWS_NATIVE_REVIEW_AND_CALENDAR_PIPELINE_PASS'}
}finally{$mutex.ReleaseMutex();$mutex.Dispose()}

