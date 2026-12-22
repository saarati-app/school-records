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
assert req(api+'me',cookie=cookie)[2]==dict({'id':teacher,'role':'teacher','school':'hani-acceptance-synthetic'},**({'teacherPortfolio':True} if pathlib.Path('deploy/school-features-release.txt').is_file() else {}))
assert req(api+'owner-project.html',cookie=cookie)[0]==403
assert req(api+'v5/index.html',cookie=cookie)[0]==403
print('HANI_ACCOUNT_HOSTED_TLS_RENAME_RECOVERY_ROLE_ISOLATION_OK')
# Full staging rehearsal can additionally pass the already-activated disposable
# exclusive owner's password, never the user's private hosted credentials.
if os.environ.get('HANI_CI_ACTIVATED_OWNER_PASSWORD'):
    owner='owner-ci-fixture'
    old=os.environ['HANI_CI_ACTIVATED_OWNER_PASSWORD']
    status,headers,_=req(api+'login',{'account':owner,'password':old})
    assert status==200
    cookie=headers['Set-Cookie'].split(';')[0]
    assert req(api+'owner-project.html',cookie=cookie)[0]==200
    setup={'expectedAccount':owner,'currentPassword':old}
    status,_,codes=req(api+'account-recovery/enroll',setup,cookie)
    assert status==200 and len(codes['codes'])==5
    alias='owner-hosted-ci-alias'
    assert req(api+'account-recovery/username',{**setup,'loginName':alias},cookie)[0]==200
    assert req(api+'me',cookie=cookie)[0]==401
    new='58369274'
    status,_,recovered=req(api+'account-recovery/recover',{'code':codes['codes'][0],'newPassword':new})
    assert status==200 and recovered=={'account':alias}
    status,headers,_=req(api+'login',{'account':alias,'password':new})
    assert status==200
    cookie=headers['Set-Cookie'].split(';')[0]
    assert req(api+'me',cookie=cookie)[2]==dict({'id':owner,'role':'manager','school':'hani-acceptance-synthetic'},**({'teacherPortfolio':True} if pathlib.Path('deploy/school-features-release.txt').is_file() else {}))
    assert req(api+'owner-project.html',cookie=cookie)[0]==200
    assert req(api+'v5/index.html',cookie=cookie)[0]==200
    print('HANI_ACCOUNT_HOSTED_OWNER_IMMUTABLE_GRANT_OK')
