import importlib.util, pathlib, tempfile, json
from openpyxl import Workbook
root=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('decoder',root/'server/xlsx-preview.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def make(path,headers,rows):
 w=Workbook();s=w.active;s.append([]);s.append(['بيانات وهمية']);s.append([]);s.append(headers)
 for r in rows:s.append(r)
 w.save(path)
with tempfile.TemporaryDirectory() as d:
 d=pathlib.Path(d);a=d/'attendance.xlsx';p=d/'permissions.xlsx'
 make(a,['السجل المدني','الإسم','المسمى الوظيفي','التاريخ','حالة التحضير','ساعات الدوام','توقيت الحضور','مكان الحضور','توقيت الإنصراف','مكان الانصراف','ساعات الدوام الفعلي','تأخير حضور','انصراف مبكر','النقص في الدوام','الاستئذانات','حضور مبكر'],[['TEST1','اسم وهمي','معلم','Sunday 31-01-27','مكتمل','04:48','07:00','-', '11:23','-','04:23','00:15','00:10','00:25','-','-'],['TEST2','اسم وهمي','معلم','Sunday 31-01-27','غياب','-','-','-','-','-','-','-','-','-','-','-']])
 make(p,['رقم الطلب','السجل المدني','اسم الموظف','حالة الطلب','نوع الطلب','من وقت','إلى وقت','من تاريخ','إلى تاريخ','تاريخ الطلب','المدة','الإدارة','الإدارة الرئيسية'],[['REQ1','TEST1','اسم وهمي','مرفوض','شخصي','06:45','07:00','31-01-2027','31-01-2027','31-01-2027','00:15','-','-']])
 x=m.decode(a,'attendance',{'TEST1':'demo1'});y=m.decode(p,'permissions',{'TEST1':'demo1'})
 assert x['headerRow']==4 and y['headerRow']==4
 assert x['records'][0]['teacher']=='demo1' and x['records'][0]['arrival']=='07:00'
 assert x['requiresReview'] and x['issues'][0]['reason']=='identity-not-mapped'
 assert y['records'][0]['status']=='rejected'
 assert 'TEST1' not in json.dumps(x) and 'اسم وهمي' not in json.dumps(x,ensure_ascii=False)
 print('Actual synthetic XLSX files: 2 decoded, header 4, identity mapping enforced, unknown account excluded, permission denial preserved, no names/raw IDs in output.')
assert m.date('Sunday 01-11-26').isoformat()=='2026-11-01'
assert m.date('الأحد ٠١-١١-٢٦').isoformat()=='2026-11-01'
try:m.date('Monday 01-11-26')
except ValueError:pass
else:raise AssertionError('weekday mismatch accepted')
print('Official English and Arabic date labels checked, mismatched weekday rejected.')
# Synthetic copy of the Jan 1 *format*, not any real staff values or rows.
with tempfile.TemporaryDirectory() as d:
 d=pathlib.Path(d);a=d/'official-format.xlsx';p=d/'official-permissions.xlsx'
 headers=['السجل المدني','الإسم','المسمى الوظيفي','التاريخ','حالة التحضير','ساعات الدوام','توقيت الحضور','مكان الحضور','توقيت الإنصراف','تأخير حضور','انصراف مبكر','العمل الإضافي','العمل الإضافي الزائد','إضافي العطلات','الاستئذانات','الإدارة','الإدارة الرئيسية','حضور مبكر']
 rows=[['TEST3','اسم وهمي','معلم','Sunday 27-12-26','مكتملة','04:48','07:01','-', '11:33','00:16','00:00','00:00','00:00','00:00','-','-','-','-'],
       ['TEST3','اسم وهمي','معلم','Monday 28-12-26','انصراف تلقائي','04:48','06:45','-','-','00:00','-','-','-','-','-','-','-','-'],
       ['المجموع',None,None,None,None,'09:36',None,None,None,'00:16','00:00','00:00',None,None,'00:00',None,None,None],
       [],['المجموع','unexpected name',None,None,None,'02:00'],['المجموع',None,None,'Tuesday 29-12-26']]
 make(a,headers,rows)
 make(p,['رقم الطلب','السجل المدني','الموظف','من وقت','إلى وقت','من تاريخ','إلى تاريخ','مدة الاستئذان','حالة الطلب','نوع الاستئذان','تاريخ الطلب','الإدارة','الإدارة الرئيسية'],[['REQ-SYNTH','TEST3','اسم وهمي','06:45','07:00','27-12-2026','27-12-2026','00:15','مقبول','شخصي','27-12-2026','-','-']])
 ar=m.decode(a,'attendance',{'TEST3':'demo3'});pr=m.decode(p,'permissions',{'TEST3':'demo3'})
 assert [r['state'] for r in ar['records']]==['present','unrecorded']
 assert [i['reason'] for i in ar['issues']]==['identity-not-mapped','identity-not-mapped'],ar['issues']
 assert len(pr['records'])==1 and pr['records'][0]['status']=='approved' and not pr['issues']
 assert 'TEST3' not in json.dumps(ar,ensure_ascii=False)
 print('Jan 1 official-format fixture: feminine complete and automatic departure, exact totals skipped, malformed totals rejected, permission alias supported PASS.')
