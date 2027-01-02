from pathlib import Path
import json, tempfile, subprocess, os, shutil, base64
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
os.chdir(Path(__file__).resolve().parent)
school='https://localhost:8443'
official='https://hather-ui.moe.gov.sa'
intake=school+'/clean-v5/hodoor-intake.html'
source=Path('../../../staff-reconciliation.js')
f=Path('../fixture/Downloads')
files=[(f/name).read_bytes() for name in ['attendance.xlsx','permissions.xlsx']]
from datetime import datetime,timedelta,timezone
today=datetime.now(timezone(timedelta(hours=3))).date()
first=str(today-timedelta(days=10));last=str(today-timedelta(days=1))
headers=['نوع التقرير','حالة التقرير','نوع ملف التصدير','تاريخ الطلب','تاريخ التعديل','تحميل']
kinds=['الحضور والانصراف لجميع الموظفين','الاستئذانات']
paths=['/app-users-work-report','/Leaves-report']
downloads=[]; exports=[]; seen=set();calls=[]
def route(r):
 u=urlsplit(r.request.url); path=u.path
 if u.netloc=='localhost:8443':
  if path.endswith('.html'):
   html=source.with_suffix('.html').read_text().replace('<html ','<html data-generation="'+'a'*40+'" ')
   return r.fulfill(body=html,content_type='text/html; charset=utf-8')
  if path=='/staff-reconciliation.js':return r.fulfill(body=source.read_text(),content_type='application/javascript; charset=utf-8')
  if path.endswith('/me'):return r.fulfill(json=dict(role='manager',id='demo'))
  if path.endswith('/coded-status'):return r.fulfill(json=dict(ready=True,mode='approved-coded',termFrom=first,pendingDay=first,latestDay=last))
  if '/coded-pair/' in path:
   en=r.request.post_data_json['envelope']
   assert all(t not in str(en) for t in ['TEST-', 'REQ-', 'اسم وهمي'])
   calls.append(path.split('/')[-1])
   if path.endswith('preview'):
    subprocess.run(['node','-e',"""const e=require('../../server/coded-pair-transport.cjs').validate(JSON.parse(require('fs').readFileSync(0)));
    const b=require('../../server/receipt-import.cjs').resolvePair({id:e.receipt,...e},new Map([[1,'demoA'],[2,'demoB']]));
    if(b.attendance.length!==2||b.permissions[0].teacher!=='demoB')throw Error('binding')"""],input=json.dumps(en),text=True,check=True)
    return r.fulfill(json={'count':3,'teachers':2,'from':en['from'],'to':en['to'],'reviewToken':'a'*64,'requiresReview':False})
   duplicate=en['receipt'] in seen;seen.add(en['receipt'])
   return r.fulfill(json=dict(duplicate=duplicate,changes=0 if duplicate else 3))
 if u.netloc!='hather-ui.moe.gov.sa':return r.abort()
 html='<meta charset=utf-8>'
 if path in paths:
  i=paths.index(path)
  html+='<input type=date><input type=date><button>عرض التقرير</button><button aria-haspopup=menu>تصدير</button><button role=menuitem onclick="console.log(\'EXPORT:\'+[...document.querySelectorAll(\'input\')].map(n=>n.value));sessionStorage.setItem(\'r'+str(i)+'\',new Date().toISOString())">تصدير الكل Excel</button>'
 elif path=='/exported-reports':
  html+='<button>تحديث</button><table><tr>'+''.join('<th>'+h+'</th>' for h in headers)+'</tr></table>'
  html+='''<script>const fmt=d=>new Intl.DateTimeFormat('en-US',{month:'numeric',day:'numeric',year:'2-digit',hour:'numeric',minute:'2-digit'}).format(new Date(d)).replace(',','').replace(/\\s+/g,' ');
  const kinds='''+json.dumps(kinds)+''';
  kinds.forEach((kind,i)=>{let d=sessionStorage.getItem('r'+i);if(!d)return;
  let row=document.querySelector('table').insertRow();
  for(let x of [kind,'تم التصدير','اكسل',fmt(d),fmt(d)])row.insertCell().textContent=x;
  const a=document.createElement('a');a.innerText='تحميل';a.onclick=()=>location.assign('/dummy'+i);row.insertCell().append(a)
  })</script>'''
 elif path.startswith('/dummy'):
  i=int(path[-1]);return r.fulfill(body=files[i],headers={'Content-Disposition':'attachment; filename="'+['Unknown.xlsx','Leaves.xlsx'][i]+'"','Content-Type':'application/octet-stream'})
 elif path!='/dashboard':return r.abort()
 return r.fulfill(body=html,content_type='text/html; charset=utf-8')
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as p:
 ext=str(Path('out').resolve())
 c=p.chromium.launch_persistent_context(tmp,channel='chromium',headless=True,args=['--disable-extensions-except='+ext,'--load-extension='+ext],accept_downloads=True)
 c.route('**/*',route);page=c.new_page()
 page.set_default_timeout(5000)
 page.on('download',lambda d:downloads.append(d))
 def record(msg):
  if msg.text.startswith('EXPORT:'):exports.append(msg.text)
 page.on('console',record)
 page.on('pageerror',lambda e:print('ERROR',e))
 page.on('framenavigated',lambda f:print(urlsplit(f.url).path,flush=True))
 page.add_init_script('Object.defineProperty(navigator,"standalone",{value:true})')
 page.goto(intake);page.get_by_text('تحديث حضوري',exact=True).wait_for(timeout=4000)
 page.goto('about:blank');page.goto(intake+'#orion-test')
 for i in range(110):
  page.wait_for_timeout(400)
  if len(downloads)==2 and page.url==intake:break
 print('downloads',len(downloads),urlsplit(page.url).path)
 print(page.locator('body').aria_snapshot()[-420:])
 print(exports)
 assert exports==['EXPORT:'+first+','+last]*2
 assert [d.suggested_filename for d in downloads]==['Unknown.xlsx','Leaves.xlsx']
 for d in downloads:d.save_as(Path(tmp)/d.suggested_filename)
 page.wait_for_timeout(800)
 def select(indices):
  box=page.locator('#hani-orion-review').bounding_box()
  with page.expect_file_chooser(timeout=2500) as pick:page.mouse.click(box['x']+box['width']-65,box['y']+box['height']-37)
  pick.value.set_files([Path(tmp)/downloads[i].suggested_filename for i in indices])
  page.wait_for_timeout(800)
 select([0,0]);assert not calls
 select([1,0]);print(calls,page.locator('#hodoorReceipt').inner_text())
 assert calls==['preview','commit'] and len(seen)==1
 page.goto(official+'/dashboard')
 page.wait_for_timeout(500)
 for word in ['ملفان، دفعة واحدة','سبق الاستلام']:
  box=page.locator('#hani-orion-review').bounding_box()
  if not page.locator('#hani-orion-review').evaluate('(x)=>document.activeElement===x'):page.keyboard.press('Tab')
  page.keyboard.press('Enter')
  page.wait_for_timeout(500)
  snap=page.locator('#hani-orion-review').get_attribute('aria-label')
  print(snap[-450:])
  assert word in snap
 print('PASS two exports, no href, reverse order, duplicate file rejection, V5 preview + commit with stub HTTP, local replay')
 c.close()
