"""Disposable PostgreSQL integration, using two distinct engineering credentials and actual concurrent connections."""
import hashlib,json,os,subprocess,uuid,time
from concurrent.futures import ThreadPoolExecutor
OWNER='11111111-1111-4111-8111-111111111111'
STAFF='22222222-2222-4222-8222-222222222222'
def uid(): return str(uuid.uuid4())
def lit(v): return "'"+str(v).replace("'","''")+"'"
def js(v): return lit(json.dumps(v))+"::jsonb"
def hash_token(t): return hashlib.sha256(t.encode()).hexdigest()
def sql(q,role=None,subject=None,error=None,app='agent-test'):
    prefix='begin;'
    if role: prefix+='set local role '+role+';'
    if subject: prefix+='set local request.jwt.claim.sub='+lit(subject)+';'
    p=subprocess.run(['psql','-X','-Atq','-v','ON_ERROR_STOP=1','-c',prefix+q+';commit;'],text=True,capture_output=True,env=dict(os.environ,PGAPPNAME=app),timeout=20)
    if error:
        assert p.returncode and error in p.stderr,p.stderr
        return None
    assert not p.returncode,p.stderr
    return p.stdout.strip().splitlines()
def result(q,**kw): return json.loads(sql(q,**kw)[0])
def check(s,ok):
    assert ok,s
    print('PASS:',s,flush=True)
def admin(action,aid,**args):
    return result("select public.icetak_engineering_agent_admin("+",".join([lit(action),lit(aid),lit(args['label']) if 'label' in args else 'null',lit(args['hash']) if 'hash' in args else 'null',"ARRAY["+','.join(lit(k) for k in args['scope'])+"]::text[]" if 'scope' in args else 'null',"clock_timestamp()+interval '1 day'" if action in ('create','rotate') else 'null',lit(args['task']) if 'task' in args else 'null'])+")",role='authenticated',subject=OWNER)
def expr(h,a,d): return "select public.icetak_engineering_agent_call("+lit(h)+","+lit(a)+","+js(d)+")"
def call(h,a,d=None,**kw):
    if 'error' in kw: return sql(expr(h,a,d or {}),role='service_role',**kw)
    return result(expr(h,a,d or {}),role='service_role',**kw)
def args(t,s,v,**more): return dict(task_id=t,session_id=s,request_id=uid(),version=v,**more)
def payload(scope):
    return {'title':'Synthetic agent task','objective':'Test scoped identity','module':'Engineering','branch':'feat/test','base_sha':'a'*40,'resources':scope,'sop_version':'v1.32','module_version':'v1.45','rule_ids':['KB-GOV-001','KB-ENG-001'],'sop_checked_at':'2026-01-01T00:00:00Z','next_action':'test'}
a,b=uid(),uid(); ha=hash_token('eng_'+'a'*64); hb=hash_token('eng_'+'b'*64)
ra=admin('create',a,label='Synthetic Agent A',hash=ha,scope=['module:shared','file:a.ts'])
rb=admin('create',b,label='Synthetic Agent B',hash=hb,scope=['module:shared','file:b.ts','file:a.ts'])
check('separate owner-enrolled identities, hash omitted',ra['id']==a and rb['id']==b and 'token_hash' not in ra)
sql("select public.icetak_engineering_agent_admin('revoke',"+lit(a)+")",role='authenticated',subject=STAFF,error='engineering owner access required')
check('staff cannot administer engineering credentials',True)
sql(expr(ha,'context',{}),role='authenticated',subject=OWNER,error='permission denied')
check('ordinary authenticated role cannot invoke server broker',True)
call('0'*64,'context',error='agent unauthorized')
check('unknown credential denied',True)
ta,sa,tb,sb=uid(),uid(),uid(),uid()
pa=args(ta,sa,0,payload=payload(['module:shared','file:a.ts']))
call(ha,'start',dict(pa,payload=payload(['file:b.ts'])),error='resource outside agent grant')
check('out-of-scope resource refused',True)
call(ha,'start',dict(pa,payload=payload(['module:shared'])|{'agent':'Imposter'}),error='agent cannot set identity')
check('agent cannot spoof its label',True)
ar=call(ha,'start',pa); br=call(hb,'start',args(tb,sb,0,payload=payload(['module:shared','file:b.ts'])))
check('authenticated identity recorded in task label',ar['agent']=='Synthetic Agent A' and br['agent']=='Synthetic Agent B')
check('exact start retry idempotent',call(ha,'start',pa)['replayed'])
check('context lists only assigned tasks',len(call(ha,'context')['tasks'])==1 and call(ha,'context')['tasks'][0]['id']==ta)
call(hb,'context',{'task_id':ta},error='task not assigned')
call(hb,'checkpoint',args(ta,sa,1,payload={'summary':'spoof','next_action':'spoof'}),error='task not assigned')
check('cross-agent task read and mutation denied',True)
ca=args(ta,sa,1,resources={'module:shared':None}); cb=args(tb,sb,1,resources={'module:shared':None,'file:b.ts':None})
def first():
    return json.loads(sql(expr(ha,'claim',ca)+';select pg_sleep(3)',role='service_role',app='engineering-agent-first')[0])
with ThreadPoolExecutor(max_workers=2) as pool:
    f=pool.submit(first)
    deadline=time.monotonic()+8
    while time.monotonic()<deadline:
        if sql("select count(*) from pg_stat_activity where application_name='engineering-agent-first' and wait_event='PgSleep'")[0]=='1': break
        time.sleep(.05)
    else: raise AssertionError('overlap barrier missing')
    g=pool.submit(call,hb,'claim',cb)
    observed=False
    while time.monotonic()<deadline:
        if sql("select count(*) from pg_stat_activity where application_name='agent-test' and wait_event_type='Lock' and wait_event='advisory'")[0]!='0':
            observed=True;break
        if g.done(): break
        time.sleep(.05)
    lr=f.result(); conflict=g.result()
check('two distinct authenticated connections overlap on same resource',observed and lr['ok'] and not conflict['ok'])
check('no partial claim on conflict',sql("select count(*) from icetak_engineering.resource_leases where resource_key='file:b.ts'")[0]=='0')
tok={k:v['fence'] for k,v in lr['leases'].items()}
other=call(ha,'claim',args(ta,sa,1,resources={'file:a.ts':None}))
tok.update({k:v['fence'] for k,v in other['leases'].items()})
r=call(ha,'heartbeat',args(ta,sa,1,tokens=tok))
check('heartbeat renews leases and increments task version',r['ok'] and r['task']['version']==2)
d=call(ha,'deploy_check',{'task_id':ta,'session_id':sa,'tokens':tok})
check('all declared locks checked but no deploy authority',d['all_declared_locks_held'] and not d['authorized'])
call(ha,'checkpoint',args(ta,sa,1,payload={'summary':'stale','next_action':'test'}),error='stale task version')
check('stale version rejected',True)
call(ha,'checkpoint',args(ta,sa,2,payload={'summary':'progress','next_action':'test','evidence_level':'production','evidence':['unverified']}),error='agent cannot set identity or production evidence')
check('cannot claim production verification',True)
call(ha,'blocked',args(ta,sa,2,payload={'summary':'Stopped','next_action':'handoff','blocker':'synthetic'}))
admin('assign',b,task=ta)
call(ha,'context',{'task_id':ta},error='task not assigned')
check('old agent loses task access after explicit owner handoff',True)
s2=uid(); r=call(hb,'resume',args(ta,s2,3,payload={'current_base_sha':'b'*40,'sop_version':'v1.32','module_version':'v1.45','sop_checked_at':'2026-01-01T00:00:00Z','rule_ids':['KB-GOV-001','KB-ENG-001'],'next_action':'resume'}))
check('new agent resumes stopped task with authenticated label',r['agent']=='Synthetic Agent B' and r['version']==4 and r['session_id']==s2)
call(hb,'testing',args(ta,s2,4,payload={'summary':'test','next_action':'finish'}))
r=call(hb,'finish',args(ta,s2,5,payload={'summary':'test passed','next_action':'owner review','evidence_level':'verified','evidence':['synthetic test']}))
check('tested task finish',r['status']=='finished')
newhash=hash_token('eng_'+'c'*64);admin('rotate',b,hash=newhash)
call(hb,'context',error='agent unauthorized')
check('rotation invalidates old credential',call(newhash,'context')['agent_id']==b)
admin('revoke',b)
call(newhash,'context',error='agent unauthorized')
check('revocation immediately denies calls',True)
check('agent receipts identify actual actors',sql("select count(distinct agent_id) from icetak_engineering.agent_receipts")[0]=='2')
sql('delete from icetak_engineering.agent_receipts',error='append-only')
check('agent receipts append-only',True)
check('credential hash not in agent receipts',sql("select count(*) from icetak_engineering.agent_receipts where request::text like "+lit('%'+ha+'%')+" or result::text like "+lit('%'+ha+'%'))[0]=='0')
print('All multi-agent credential integration cases passed.',flush=True)
