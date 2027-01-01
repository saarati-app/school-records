"""Run synthetic XLSX parsing with actual desktop WebKit; never visits an account."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from threading import Thread
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import json
p=Path(__file__).parent
f=p/'fixture'/'Downloads'
handler=partial(SimpleHTTPRequestHandler,directory=str(p))
server=ThreadingHTTPServer(('127.0.0.1',0),handler)
Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as w:
  browser=w.webkit.launch()
  page=browser.new_page(viewport={'width':1024,'height':768},has_touch=True,is_mobile=True)
  page.goto('http://127.0.0.1:%d/'%server.server_port)
  page.add_script_tag(path=str(p/'decoder.js'))
  def run(a,b='permissions.xlsx',mapping={'TEST-A':1,'TEST-B':2,'TEST-C':3}):
   return page.evaluate('''async ({a,b,m}) => {try {return await HodoorIPadPrototype.syntheticPair(Uint8Array.from(a),Uint8Array.from(b),new Map(Object.entries(m)),'2026-12-28','2026-12-31')} catch(e){return {error:e.message}}}''',{'a':list((f/a).read_bytes()),'b':list((f/b).read_bytes()),'m':mapping})
  first=run('attendance.xlsx')
  assert [r['teacher'] for r in first['attendance']]==[1,2],first
  assert first['permissions'][0]['teacher']==2
  assert not any(s in json.dumps(first,ensure_ascii=False) for s in ['TEST-','اسم وهمي','REQ-'])
  numeric=run('numeric-attendance.xlsx','numeric-permissions.xlsx',{'TEST-B':2})
  assert numeric['attendance'][0]['arrival']=='07:00',numeric
  assert numeric['permissions'][0]['to']=='07:00'
  assert numeric['permissions'][0]['requestId']==first['permissions'][0]['requestId']
  assert 'error' in run('invalid.xlsx')
  assert 'error' in run('attendance.xlsx',mapping={'TEST-A':1})
  print('PASS desktop WebKit synthetic fixtures; not an actual iPad session.')
  browser.close()
finally:server.shutdown()
