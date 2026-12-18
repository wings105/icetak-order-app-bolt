"""Render actual Roadmap route using mocked transport, never production credentials."""
import base64,json,time,os
from playwright.sync_api import sync_playwright
def b64(v): return base64.urlsafe_b64encode(json.dumps(v).encode()).decode().rstrip('=')
now=int(time.time()); token=b64({'alg':'HS256','typ':'JWT'})+'.'+b64({'sub':'11111111-1111-4111-8111-111111111111','exp':now+7200,'role':'authenticated','aud':'authenticated'})+'.fixture'
session={'access_token':token,'refresh_token':'fixture','token_type':'bearer','expires_at':now+7200,'expires_in':7200,'user':{'id':'11111111-1111-4111-8111-111111111111','aud':'authenticated','role':'authenticated','app_metadata':{},'user_metadata':{},'created_at':'2026-01-01T00:00:00Z'}}
task={'id':'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','agent':'Synthetic Agent','status':'blocked','version':3,'blocker':'Shared API dependency','detail':{'title':'Synthetic UI task <img src=x onerror=alert(1)>','branch':'feat/synthetic','module':'UI','summary':'Checkpoint A','next_action':'Resolve shared dependency','pr_url':'https://github.com/wings105/icetak-order-app-bolt/pull/1'},'last_heartbeat_at':'2026-12-16T14:00:00Z'}
snap={'counts':{'active_sessions':1,'active_tasks':1,'blocked':1,'stale':0,'active_locks':1,'unresolved_releases':1,'finished':0},'tasks':[task],'locks':[{'resource_key':'api:shared','agent':'Synthetic Agent','fence':'9','expires_at':'2026-12-16T14:30:00Z'}],'conflicts':[{'agent':'Synthetic Agent','created_at':'2026-12-16T14:00:00Z','conflicts':[{'resource':'api:shared'}]}],'releases':[{'id':'synthetic','state':'needs_recovery','plan':{'pr':'1'},'detail':{},'updated_at':'2026-12-16T14:00:00Z'}],'server_time':'2026-12-16T14:00:00Z','limit':40,'offset':0}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('TEST_CHROMIUM') or None)
 for width,height in [(1440,1000),(390,844)]:
  ctx=browser.new_context(viewport={'width':width,'height':height})
  ctx.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(session))+")")
  page=ctx.new_page(); errors=[]; calls=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  def handler(route):
   req=route.request; u=req.url; headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'}
   if req.method=='OPTIONS': return route.fulfill(status=204,headers=headers,body='')
   if 'icetak_roadmap_can_edit' in u: body=True
   elif 'icetak_engineering_dev_activity' in u:
    body={'activity':[{'action':'dev_prepare_change','created_at':'2026-12-17T10:00:00Z','title':'<img src=x onerror=alert(1)>','operation':'migration','label':'Test owner','digest':'f'*64,'rollback':'Revert isolated bundle'}]}
   elif 'icetak_engineering_manager_context' in u:
    body={'agents':[{'id':'agent-a','label':'Fixture A','resources':['module:ui'],'enabled':True,'busy':False,'expires_at':'2026-12-17T14:00:00Z'}],'stopped_tasks':[],'locked_resources':[],'complete':True,'server_time':'2026-12-16T14:00:00Z'}
   elif 'icetak_engineering_agent_admin' in u:
    payload=req.post_data_json; calls.append(payload)
    assert payload['p_action']=='create' and len(payload['p_hash'])==64 and 'eng_' not in json.dumps(payload)
    body={'id':payload['p_agent']}
   elif 'icetak_engineering_monitor' in u:
    payload=req.post_data_json;calls.append(payload)
    body=snap if not payload.get('p_search') else dict(snap,tasks=[])
   elif 'icetak_engineering_read' in u: body={'task':task,'events':[{'version':3,'action':'block','created_at':'2026-12-16T14:00:00Z','snapshot':{'detail':task['detail']}}]}
   elif '/auth/v1/user' in u: body=session['user']
   else: body=[]
   route.fulfill(status=200,headers=headers,body=json.dumps(body))
  page.route('https://fixture.supabase.co/**',handler)
  page.goto('http://127.0.0.1:5173/roadmap/?manage=1&tab=engineering')
  page.get_by_text('AI Engineering Monitor',exact=True).wait_for()
  page.get_by_text('Checkpoint A',exact=True).wait_for()
  assert page.get_by_text('api:shared',exact=True).count()==1
  assert page.locator('.eng-task img').count()==0
  assert page.locator('.eng-monitor').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
  page.get_by_role('button',name='Sejarah & handoff').click()
  page.locator('[data-eng-handoff]').wait_for()
  assert 'Resolve shared dependency' in page.locator('[data-eng-handoff]').input_value()
  page.locator('[data-eng-search]').fill('not-found')
  page.locator('[data-eng-search]').press('Tab')
  page.get_by_text('Tiada task berdaftar untuk filter ini.').wait_for()
  assert calls[-1]['p_search']=='not-found'
  page.get_by_role('button',name='Buka Manager').click()
  page.locator('[data-mgr-body] .eng-line strong').filter(has_text='Fixture A').wait_for()
  page.locator('[data-mgr-jobs]').fill(json.dumps([{'id':'ui','title':'UI','resources':['module:ui'],'depends_on':[]}]))
  page.get_by_role('button',name='Susun pelan').click()
  page.wait_for_function("document.querySelector('[data-mgr-result]').textContent.includes('Fixture A')")
  page.get_by_role('button',name='Semak aktiviti').click()
  page.locator('[data-mgr-records] summary').click()
  page.get_by_text('Revert isolated bundle',exact=True).wait_for()
  assert page.locator('[data-mgr-records] img').count()==0
  assert not page.locator('[name=developer]').is_checked()
  assert page.get_by_text('ID agent agent-a',exact=True).is_visible()
  assert page.locator('[data-mgr-preset]').all_text_contents()==['Roi Plus','Dots Business','Claude','Codex','ChatGPT Work']
  assert page.locator('.eng-server code').inner_text()=='https://icetak-mcp.msg-ebye.workers.dev/developer/mcp' and page.locator('.eng-server code').is_visible()
  before=len(calls)
  if width==390:
   for n,label in enumerate(['Roi Plus','Dots Business','Claude','Codex','ChatGPT Work']):
    if n: page.once('dialog',lambda d:d.accept())
    page.get_by_role('button',name=label,exact=True).click()
    assert page.locator('[name=developer]').is_checked()
    assert page.locator('[name=sop]').input_value()=='module:sop-attest'
    assert page.locator('[name=days]').input_value()=='1'
    assert page.locator('[name=label]').input_value()==label
    assert page.locator('[name=resources]').input_value()=='module:roadmap'
    assert len(calls)==before
   page.once('dialog',lambda d:d.dismiss())
   page.get_by_role('button',name='Claude',exact=True).click()
   assert page.locator('[name=label]').input_value()=='ChatGPT Work'
   page.once('dialog',lambda d:d.dismiss())
   page.get_by_role('button',name='Daftar credential').click()
   assert len(calls)==before and not page.locator('[data-mgr-token]').is_visible()
  page.locator('[data-mgr-enroll] [name=label]').fill('Synthetic pilot')
  page.locator('[data-mgr-enroll] [name=resources]').fill('module:ui')
  page.once('dialog',lambda d:d.accept())
  page.get_by_role('button',name='Daftar credential').click()
  page.locator('[data-mgr-token]').wait_for(state='visible')
  secret=page.locator('[data-mgr-secret]').input_value()
  assert calls[-1]['p_resources']==(['module:ui','module:developer-mcp','module:sop-attest'] if width==390 else ['module:ui'])
  import hashlib
  assert len(secret)==68 and secret.startswith('eng_') and calls[-1]['p_hash']==hashlib.sha256(secret.encode()).hexdigest()
  assert calls[-1]['p_agent'] in page.locator('[data-mgr-new-id]').inner_text()
  page.get_by_role('button',name='Claude',exact=True).click()
  assert page.locator('[name=label]').input_value()=='' and not page.locator('[name=developer]').is_checked()
  assert page.locator('[data-mgr-secret]').input_value()==secret and len(calls)==before+1
  page.get_by_role('button',name='Padam paparan token').click()
  assert page.locator('[data-mgr-secret]').input_value()=='' and not page.locator('[data-mgr-token]').is_visible()
  assert page.locator('.eng-monitor').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
  if os.getenv('TEST_SCREENSHOTS'):
   page.locator('[data-mgr-records] summary').click()
   page.locator('[data-mgr-enroll]').screenshot(path=os.path.join(os.environ['TEST_SCREENSHOTS'],str(width)+'.png'))
  print(f'PASS: manager {width}x{height}, planning, browser-generated hash-only enrollment, secret cleared',flush=True)
  assert not errors,errors
  print(f'PASS: rendered owner monitor {width}x{height}, history, safe text, search and layout',flush=True)
  ctx.close()
 ctx=browser.new_context(viewport={'width':390,'height':844})
 ctx.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(session))+")")
 page=ctx.new_page(); private_calls=[]
 def staff(route):
  u=route.request.url
  if 'icetak_engineering' in u: private_calls.append(u)
  route.fulfill(status=200,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','content-type':'application/json'},body='false' if 'can_edit' in u else '[]')
 page.route('https://fixture.supabase.co/**',staff)
 page.goto('http://127.0.0.1:5173/roadmap/?manage=1&tab=engineering')
 page.get_by_text('Roadmap & Progress',exact=True).wait_for()
 page.wait_for_timeout(500)
 assert page.get_by_role('button',name='Engineering Monitor').count()==0 and not private_calls
 print('PASS: non-owner direct URL does not mount or fetch monitor',flush=True)
 ctx.close();browser.close()
