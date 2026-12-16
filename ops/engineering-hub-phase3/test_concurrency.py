"""Disposable PostgreSQL only; no production connection or credentials."""
import json, os, subprocess, time, uuid
from concurrent.futures import ThreadPoolExecutor

OWNER='11111111-1111-4111-8111-111111111111'
STAFF='22222222-2222-4222-8222-222222222222'
def uid(): return str(uuid.uuid4())
def lit(s): return "'" + str(s).replace("'", "''") + "'"
def j(x): return lit(json.dumps(x))+"::jsonb"
def raw(sql, app='engineering-test', expect_error=False):
    env=dict(os.environ, PGAPPNAME=app)
    p=subprocess.run(['psql','-X','-Atq','-v','ON_ERROR_STOP=1','-c',sql],env=env,text=True,capture_output=True,timeout=25)
    if expect_error:
        assert p.returncode != 0, p.stdout
        return p.stderr
    assert p.returncode == 0, p.stderr
    return p.stdout.strip().splitlines()
def auth(query, actor=OWNER, app='engineering-test', expect_error=False):
    sql="begin; set local role authenticated; set local request.jwt.claim.sub="+lit(actor)+"; "+query+"; commit;"
    return raw(sql,app,expect_error)
def result(q, **kw):
    return json.loads(auth(q,**kw)[0])
def task(resources):
    tid,sid=uid(),uid()
    payload={'title':'Synthetic lease task','objective':'Isolated concurrency','agent':'Test','module':'Engineering','branch':'feat/test','base_sha':'a'*40,'resources':resources,'sop_version':'v1.29','module_version':'v1.42','rule_ids':['KB-ENG-001','KB-GOV-001'],'sop_checked_at':'2026-01-01T00:00:00Z','next_action':'Test'}
    r=result(f"select public.icetak_engineering_mutate('start',{lit(tid)},{lit(uid())},{lit(sid)},0,{j(payload)})")
    assert r['version']==1
    return tid,sid
def expr(action,t,res,request=None,ttl=300):
    return f"select public.icetak_engineering_lease({lit(action)},{lit(t[0])},{lit(t[1])},{lit(request or uid())},{j(res)},{ttl})"
def call(action,t,res,**kw): return result(expr(action,t,res,**kw))
def claim(t,*keys,**kw): return call('claim',t,dict.fromkeys(keys),**kw)
def tokens(r): return {k:v['fence'] for k,v in r['leases'].items()}
def guard(t,tok):
    return auth(f"select public.icetak_engineering_lease_guard({lit(t[0])},{lit(t[1])},{j(tok)})")[0]=='t'
def check(name, condition):
    assert condition, name
    print("PASS:",name,flush=True)
a=task(['module:shared','file:a.ts'])
b=task(['module:shared','file:b.ts'])
c=task(['module:independent'])
req=uid()
# First connection holds the claim transaction open. Confirm its sleep via pg_stat_activity,
# then start second connection while the first transaction is still open.
def first():
    return result(expr('claim',a,{'module:shared':None},req)+"; select pg_sleep(3)",app='eng-phase3-first')
with ThreadPoolExecutor(max_workers=2) as pool:
    f=pool.submit(first)
    deadline=time.monotonic()+8
    while time.monotonic()<deadline:
        if raw("select count(*) from pg_stat_activity where application_name='eng-phase3-first' and wait_event='PgSleep'")[0]=='1': break
        time.sleep(.05)
    else: raise AssertionError('first transaction did not reach overlap barrier')
    start=time.monotonic()
    g=pool.submit(claim,b,'module:shared','file:b.ts')
    # Wait for the second session to be blocked on the advisory transaction lock.
    observed=False
    while time.monotonic()<start+2:
        if raw("select count(*) from pg_stat_activity where application_name='engineering-test' and wait_event_type='Lock' and wait_event='advisory'")[0]!='0':
            observed=True; break
        time.sleep(.05)
    ar=f.result(timeout=12); br=g.result(timeout=12)
    check('real overlapping connections observed waiting on lease lock',observed)
check('exactly one simultaneous overlapping claim succeeds',ar['ok'] and not br['ok'])
check('conflicting batch makes no partial claim',raw("select count(*) from icetak_engineering.resource_leases where resource_key='file:b.ts'")[0]=='0')
check('conflict reports blocking task',br['conflicts'][0]['task_id']==a[0])
at=tokens(ar)
check('valid fence guard',guard(a,at))
check('other task cannot use token',not guard(b,at))
cr=claim(c,'module:independent')
check('independent resource claim succeeds',cr['ok'])
retry=claim(a,'module:shared',request=req)
check('exact claim retry does not allocate another fence',retry['replayed'] and tokens(retry)==at)
check('claim request collision rejected','idempotency mismatch' in auth(expr('claim',a,{'file:a.ts':None},req),expect_error=True))
check('undeclared resource rejected','resource not declared' in auth(expr('claim',a,{'module:other':None}),expect_error=True))
check('noncanonical key rejected','canonical resource keys required' in auth(expr('claim',a,{'Module:Shared':None}),expect_error=True))
check('unauthorized staff denied','owner access required' in auth(expr('claim',b,{'file:b.ts':None}),actor=STAFF,expect_error=True))
check('heartbeat renew preserves token',tokens(call('renew',a,at))==at)
check('wrong token renewal rejected',not call('renew',a,{'module:shared':'999999'})['ok'])
check('direct lease read denied','permission denied' in auth('select * from icetak_engineering.resource_leases',expect_error=True))
# Expire fixture lease using administrator in isolated database, never in production.
raw("update icetak_engineering.resource_leases set expires_at=clock_timestamp()-interval '1 second' where resource_key='module:shared'")
check('expired token rejected',not guard(a,at))
br=claim(b,'module:shared','file:b.ts')
bt=tokens(br)
check('expired resource recovered by another task',br['ok'] and int(bt['module:shared'])>int(at['module:shared']))
check('stale token cannot renew or release newer claim',not call('renew',a,at)['ok'] and not call('release',a,at)['ok'])
check('new holder remains valid',guard(b,bt))
check('release valid batch succeeds',call('release',b,bt)['ok'] and not guard(b,bt))
ar=claim(a,'module:shared','file:a.ts')
at2=tokens(ar)
check('reclaim increments fence',int(at2['module:shared'])>int(bt['module:shared']))
result(f"select public.icetak_engineering_mutate('block',{lit(a[0])},{lit(uid())},{lit(a[1])},1,{j({'summary':'blocked','next_action':'resume','blocker':'synthetic'})})")
check('blocked task releases all claims',raw(f"select count(*) from icetak_engineering.resource_leases where task_id={lit(a[0])}")[0]=='0' and not guard(a,at2))
new=(a[0],uid())
resume={'agent':'Agent B','current_base_sha':'b'*40,'sop_version':'v1.29','module_version':'v1.42','sop_checked_at':'2026-01-01T00:00:00Z','rule_ids':['KB-ENG-001','KB-GOV-001'],'next_action':'resume'}
result(f"select public.icetak_engineering_mutate('resume',{lit(new[0])},{lit(uid())},{lit(new[1])},2,{j(resume)})")
nr=claim(new,'module:shared')
check('resumed session can acquire fresh fence',nr['ok'] and int(tokens(nr)['module:shared'])>int(at2['module:shared']))
check('old session cannot claim','stale task session' in auth(expr('claim',a,{'module:shared':None}),expect_error=True))
result(f"select public.icetak_engineering_mutate('checkpoint',{lit(new[0])},{lit(uid())},{lit(new[1])},3,{j({'summary':'scope changed','next_action':'reclaim','resources':['file:a.ts']})})")
check('scope change invalidates prior claims',not guard(new,tokens(nr)))
check('lease events append only','append-only' in raw('delete from icetak_engineering.lease_events',expect_error=True))
check('anonymous wrapper execution denied',raw("select has_function_privilege('anon','public.icetak_engineering_lease(text,uuid,uuid,uuid,jsonb,integer)','execute')")[0]=='f')
print('All concurrent and lifecycle lease checks passed.',flush=True)
