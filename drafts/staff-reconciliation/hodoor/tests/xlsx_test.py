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
