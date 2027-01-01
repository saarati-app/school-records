"""Synthetic additional Excel dates and times, no real data."""
from openpyxl import Workbook
from datetime import date,time
from pathlib import Path
f=Path('fixture/Downloads')
f.mkdir(parents=True,exist_ok=True)
a=Workbook();s=a.active;s.append(['السجل المدني','الإسم','التاريخ','حالة التحضير','توقيت الحضور','توقيت الإنصراف']);s.append(['TEST-B','اسم وهمي ب',date(2026,12,31),'مكتمل',time(7,0),time(11,23)]);a.save(f/'numeric-attendance.xlsx')
p=Workbook();s=p.active;s.append(['رقم الطلب','السجل المدني','اسم الموظف','حالة الطلب','نوع الطلب','من وقت','إلى وقت','من تاريخ','إلى تاريخ']);s.append(['REQ-B','TEST-B','اسم وهمي ب','مقبول','شخصي',time(6,45),time(7,0),date(2026,12,31),date(2026,12,31)]);p.save(f/'numeric-permissions.xlsx')
