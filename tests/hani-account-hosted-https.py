"""Disposable runner only: actual HTTPS and PostgreSQL synthetic teacher lifecycle."""
import json, os, ssl, urllib.request, urllib.error, pathlib
assert os.environ.get('GITHUB_ACTIONS') == 'true'
state=pathlib.Path.home()/'.hani-mrfqy-staging'
root='https://127.0.0.1:18443'
ctx=ssl.create_default_context(cafile=str(state/'tls.crt'))
def req(path, data=None, cookie=None):
    headers={'Origin':root}
    if data is not None: headers['Content-Type']='application/json'
    if cookie: headers['Cookie']=cookie
    r=urllib.request.Request(root+path, data=json.dumps(data).encode() if data is not None else None, headers=headers)
    try:
        with urllib.request.urlopen(r,context=ctx,timeout=10) as response:
            body=response.read()
            return response.status, response.headers, json.loads(body) if response.headers.get_content_type()=='application/json' else body
    except urllib.error.HTTPError as e: return e.code,e.headers,None
api='/api/signing/'
assert req('/hani-account-recovery.html')[0]==200
assert req(api+'owner-project.html')[0]==401
teacher='acceptance-teacher'
secret=os.environ['HANI_ACCEPTANCE_TEACHER_PASSWORD']
status,headers,_=req(api+'login',{'account':teacher,'password':secret})
assert status==200
cookie=headers['Set-Cookie'].split(';')[0]
assert 'Secure' in headers['Set-Cookie']
assert req(api+'owner-project.html',cookie=cookie)[0]==403
setup={'expectedAccount':teacher,'currentPassword':secret}
assert req(api+'account-recovery/enroll',setup)[0]==401
status,_,enrolled=req(api+'account-recovery/enroll',setup,cookie)
assert status==200 and len(enrolled['codes'])==5
alias='acceptance-teacher-hosted-ci'
assert req(api+'account-recovery/username',{**setup,'loginName':alias},cookie)[0]==200
assert req(api+'me',cookie=cookie)[0]==401
new_password='86192573'
status,_,recovered=req(api+'account-recovery/recover',{'code':enrolled['codes'][0],'newPassword':new_password})
assert status==200 and recovered=={'account':alias}
assert req(api+'account-recovery/recover',{'code':enrolled['codes'][0],'newPassword':new_password})[0]!=200
status,headers,_=req(api+'login',{'account':alias,'password':new_password})
assert status==200
cookie=headers['Set-Cookie'].split(';')[0]
assert req(api+'me',cookie=cookie)[2]=={'id':teacher,'role':'teacher'}
assert req(api+'owner-project.html',cookie=cookie)[0]==403
assert req(api+'v5/index.html',cookie=cookie)[0]==403
print('HANI_ACCOUNT_HOSTED_TLS_RENAME_RECOVERY_ROLE_ISOLATION_OK')
