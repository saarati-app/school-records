"""Isolated official-format workbook decoder, synthetic test lane only.
No network, no storage, no payroll actions. Mapping must supply verified internal account IDs.
"""
from pathlib import Path
import datetime as dt, re, json, zipfile, hashlib, sys
from openpyxl import load_workbook, DEFUSEDXML
if not DEFUSEDXML: raise RuntimeError('Hardened XML parser required')
MAX=8*1024*1024
def safe_workbook(path):
    in_memory=hasattr(path,'getbuffer')
    if not in_memory:path=Path(path)
    if (path.getbuffer().nbytes if in_memory else path.stat().st_size)>MAX: raise ValueError("file too large")
    with zipfile.ZipFile(path) as z:
        infos=z.infolist()
        if len(infos)>128 or sum(x.file_size for x in infos)>48*1024*1024:raise ValueError("archive too large")
        if len({x.filename for x in infos})!=len(infos):raise ValueError("duplicate archive path")
        for x in infos:
            if x.flag_bits&1 or '..' in x.filename.split('/') or '\\' in x.filename or x.filename.startswith('/') or re.search('vbaProject|externalLinks|embeddings|activeX',x.filename,re.I):raise ValueError("unsafe document")
    return load_workbook(path,read_only=True,data_only=False,keep_links=False)
def norm(v):
    return str(v if v is not None else '').strip().translate(str.maketrans('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'))
WEEKDAYS={'monday':0,'tuesday':1,'wednesday':2,'thursday':3,'friday':4,'saturday':5,'sunday':6,'الاثنين':0,'الإثنين':0,'الثلاثاء':1,'الأربعاء':2,'الاربعاء':2,'الخميس':3,'الجمعة':4,'السبت':5,'الأحد':6,'الاحد':6}
def date(v):
    if isinstance(v,dt.datetime):return v.date()
    if isinstance(v,dt.date):return v
    t=norm(v)
    m=re.fullmatch(r'(?:([A-Za-z]+|[\u0600-\u06ff]+)\s+)?(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})',t)
    if m:
        w=m[1];d,mo,y=map(int,m.groups()[1:]);val=dt.date(y+(2000 if y<100 else 0),mo,d)
        if w and WEEKDAYS.get(w.lower())!=val.weekday():raise ValueError('weekday/date mismatch')
        return val
    return dt.date.fromisoformat(t)
def clock(v):
    if isinstance(v,dt.datetime):v=v.time()
    if isinstance(v,dt.time):return v.strftime('%H:%M')
    t=norm(v)
    if t in ('','-'):return '-'
    m=re.fullmatch(r'(\d{1,2}):(\d{2})(?::\d{2})?',t)
    if not m or int(m[1])>23 or int(m[2])>59:raise ValueError('invalid time')
    return f'{int(m[1]):02}:{int(m[2]):02}'
HEAD={
 'attendance':{'identity':{'السجل المدني'},'date':{'التاريخ'},'state':{'حالة التحضير'},'arrival':{'توقيت الحضور'},'departure':{'توقيت الإنصراف','توقيت الانصراف'}},
 'permissions':{'identity':{'السجل المدني'},'request':{'رقم الطلب'},'status':{'حالة الطلب'},'type':{'نوع الطلب','نوع الاستئذان'},'from_date':{'من تاريخ'},'to_date':{'إلى تاريخ','الى تاريخ'},'from':{'من وقت'},'to':{'إلى وقت','الى وقت'}}}
PERMISSIONS={'مقبول':'approved','مرفوض':'rejected','تحت الإجراء':'pending','تحت الاجراء':'pending'}
ATT={'غياب':'absent','مكتمل':'present','مكتملة':'present','دوام مكتمل':'present','إجازة سنوية':'leave','اجازة سنوية':'leave','إجازة عمل':'leave','استئذان طارئ':'present','استئذان عمل':'present','خروج تلقائي':'unrecorded','انصراف تلقائي':'unrecorded','إجازة مرضية':'leave'}
def fields(rows,kind):
    candidates=[]
    for i,row in enumerate(rows[:12]):
        names=[norm(v) for v in row]
        mapping={k:[j for j,n in enumerate(names) if n in aliases] for k,aliases in HEAD[kind].items()}
        if all(len(v)==1 for v in mapping.values()):candidates.append((i,{k:v[0] for k,v in mapping.items()}))
    if len(candidates)!=1:raise ValueError('missing or ambiguous header')
    return candidates[0]
# The official detailed report has one aggregate footer per employee.
# Recognize only an exact summary marker with no name, date, attendance state
# or punches. Unknown/malformed rows still require review; never guess.
TOTAL_COLUMNS={'ساعات الدوام','ساعات الدوام الفعلي','تأخير حضور','انصراف مبكر','العمل الإضافي','العمل الإضافي الزائد','إضافي العطلات','النقص في الدوام','الاستئذانات','حضور مبكر'}
def attendance_total(row,header,cols):
    def g(k):return norm(row[cols[k]]) if cols[k]<len(row) else ''
    if g('identity') not in ('المجموع','الإجمالي') or any(g(k) for k in ('date','state','arrival','departure')):return False
    for j,v in enumerate(row):
        if not norm(v) or j==cols['identity']:continue
        if j>=len(header) or norm(header[j]) not in TOTAL_COLUMNS or isinstance(v,str) and v.startswith('='):return False
    return True

def decode(path,kind,mapping):
    if kind not in HEAD:raise ValueError('unsupported kind')
    if not isinstance(mapping,dict) or any(not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',str(v)) for v in mapping.values()):raise ValueError('invalid map')
    wb=safe_workbook(path);result=[];issues=[]
    if len(wb.worksheets)!=1:raise ValueError('expected one sheet; require explicit review')
    s=wb.worksheets[0]
    if s.max_row>20000 or s.max_column>80:raise ValueError('dimensions')
    rows=list(s.values);wb.close();first,cols=fields(rows,kind)
    def issue(i,reason):issues.append({'row':i,'reason':reason})
    for i,row in enumerate(rows[first+1:],first+2):
        def g(k):return row[cols[k]] if cols[k]<len(row) else None
        id_=norm(g('identity'))
        if not id_:
            if any(norm(v) for v in row):issue(i,'missing-identity')
            continue
        if kind=='attendance' and attendance_total(row,rows[first],cols):continue
        if id_ not in mapping:
            issue(i,'identity-not-mapped');continue
        teacher=mapping[id_]
        try:
            if any(isinstance(g(k),str) and g(k).startswith('=') for k in cols):raise ValueError('formula')
            if kind=='attendance':
                st=ATT.get(norm(g('state')))
                if not st:issue(i,'unknown-attendance-state');continue
                result.append({'teacher':teacher,'day':date(g('date')).isoformat(),'state':st,'sourceLabel':norm(g('state')),'arrival':clock(g('arrival')),'departure':clock(g('departure')),'exits':[]})
            else:
                st=PERMISSIONS.get(norm(g('status')))
                if not st:issue(i,'unknown-permission-state');continue
                a,b=date(g('from_date')),date(g('to_date'))
                if a>b or (b-a).days>366:issue(i,'invalid-permission-range');continue
                f,t=clock(g('from')),clock(g('to'))
                req=norm(g('request'))
                if not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',req):issue(i,'invalid-request-number');continue
                if a==b and f!='-' and t!='-' and f<t:
                    result.append({'teacher':teacher,'day':a.isoformat(),'requestId':req,'status':st,'from':f,'to':t,'type':norm(g('type'))[:100]})
                elif a!=b or f=='-' or t=='-':
                    # Preserve the source date range and endpoints, but never
                    # assume these are repeated daily or actual exit punches.
                    for n in range((b-a).days+1):
                        if len(result)>=20000:raise ValueError('expanded rows exceed limit')
                        result.append({'teacher':teacher,'day':(a+dt.timedelta(days=n)).isoformat(),'requestId':req,'status':st,'from':'-','to':'-','type':norm(g('type'))[:100],
                            'scope':'range-review' if a!=b else 'untimed-review','originFromDay':a.isoformat(),'originToDay':b.isoformat(),'originFromClock':f,'originToClock':t})
                else:issue(i,'permission-interval-review');continue
        except (ValueError,TypeError):issue(i,'invalid-date-time-or-formula')
    return {'fileDigest':hashlib.sha256(path.getbuffer() if hasattr(path,'getbuffer') else Path(path).read_bytes()).hexdigest(),'kind':kind,'headerRow':first+1,'records':result,'issues':issues,'requiresReview':bool(issues)}
if __name__=='__main__':
    raise SystemExit("Use the isolated test harness; no live upload route.")
