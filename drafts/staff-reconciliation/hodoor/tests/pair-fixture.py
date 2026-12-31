from openpyxl import Workbook, load_workbook
import io, sys, sqlite3
from pathlib import Path
root=Path(sys.argv[1])
if sys.argv[2]=='check':
    db=sqlite3.connect(root/'.hani-hodoor-acceptance/pairs.sqlite3')
    pairs=db.execute("SELECT attendance,permissions FROM pairs ORDER BY rowid").fetchall()
    assert len(pairs)==2
    assert db.execute("SELECT code FROM codes ORDER BY code").fetchall()==[(1,),(2,),(3,)]
    for idx,pair in enumerate(pairs):
        sheets=[list(load_workbook(io.BytesIO(b)).active.values) for b in pair]
        assert [r[0] for r in sheets[0][1:]]==([1,2] if idx==0 else [2,3])
        assert sheets[1][1][0]==2
        assert not any(x in repr(sheets) for x in ('TEST-','اسم وهمي','REQ-'))
    print('Decoded both stored XLSX pairs: [1,2] then [2,3], permission linked to 2, no raw identity, name or request ID')
else:
    folder=root/'Downloads'
    folder.mkdir(exist_ok=True)
    def save(name,headers,rows):
        book=Workbook()
        sheet=book.active
        for row in [[],['بيانات وهمية'],[],headers,*rows]:sheet.append(row)
        book.save(folder/name)
    header=['السجل المدني','الإسم','التاريخ','حالة التحضير','توقيت الحضور','توقيت الإنصراف']
    for file,ids in [('attendance','ABA'),('next','CB'),('invalid','DX')]:
        rows=[['TEST-'+x if x!='X' else 'INVALID','اسم وهمي '+x,'2026-12-31','مكتمل','07:00','11:23'] for x in ids]
        save(file+'.xlsx',header,rows)
    save('permissions.xlsx',['رقم الطلب','السجل المدني','اسم الموظف','حالة الطلب','نوع الطلب','من وقت','إلى وقت','من تاريخ','إلى تاريخ'],
         [['REQ-B','TEST-B','اسم وهمي','مقبول','شخصي','06:45','07:00','2026-12-31','2026-12-31']])
