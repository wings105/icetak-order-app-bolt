"""Isolated PostgreSQL regression. Import helpers without running Phase 3 script."""
import json,os,subprocess,uuid
def uid(): return str(uuid.uuid4())
def lit(s): return "'"+str(s).replace("'","''")+"'"
def j(x): return lit(json.dumps(x))+"::jsonb"
def query(sql,actor='11111111-1111-4111-8111-111111111111',error=None):
 q="begin;set local role authenticated;set local request.jwt.claim.sub="+lit(actor)+";"+sql+";commit;"
 p=subprocess.run(['psql','-X','-Atq','-v','ON_ERROR_STOP=1','-c',q],text=True,capture_output=True,timeout=25)
 if error:
  assert p.returncode and error in p.stderr,p.stderr
  return
 assert not p.returncode,p.stderr
 return json.loads(p.stdout.strip().splitlines()[0])
def check(name,ok):
 assert ok,name
 print('PASS:',name,flush=True)
def task():
 t,s=uid(),uid()
 payload={'title':'Release test','objective':'Synthetic release','agent':'QA','module':'Engineering','branch':'feat/release','base_sha':'a'*40,'resources':['release:production'],'sop_version':'v1.30','module_version':'v1.43','rule_ids':['KB-GOV-001','KB-ENG-001'],'sop_checked_at':'2026-01-01T00:00:00Z','next_action':'test'}
 def mutate(action,v,data): return query(f"select public.icetak_engineering_mutate({lit(action)},{lit(t)},{lit(uid())},{lit(s)},{v},{j(data)})")
 mutate('start',0,payload)
 for v,a in enumerate(['testing','ready_for_review','releasing'],1): mutate(a,v,{'summary':'test','next_action':'test'})
 return t,s
def lease(t):
 r=query(f"select public.icetak_engineering_lease('claim',{lit(t[0])},{lit(t[1])},{lit(uid())},{j({'release:production':None})},300)")
 assert r['ok'],r
 return {k:v['fence'] for k,v in r['leases'].items()}
def release_lease(t,tok):
 return query(f"select public.icetak_engineering_lease('release',{lit(t[0])},{lit(t[1])},{lit(uid())},{j(tok)},300)")
def call(t,tok,r,a,v,d,req=None,**kw):
 return query(f"select public.icetak_engineering_release({lit(a)},{lit(r)},{lit(t[0])},{lit(t[1])},{lit(req or uid())},{v},{j(tok)},{j(d)})",**kw)
a=task(); b=task(); at=lease(a); rid=uid(); req=uid()
base='a'*40; target='b'*40; initial={'shop':'v1'}; merged={'shop':'v2'}; migrated={'shop':'v2','migration':'m1'}
s1={'id':'merge-1','kind':'merge','target':'production','digest':'c'*64}
s2={'id':'mig-1','kind':'migration','target':'order-system','digest':'d'*64}
plan={'base_sha':base,'target_sha':target,'observed_production_sha':base,'pr':'123','checks':['controlled CI pass'],'steps':[s1,s2],'previous_runtime':initial,'rollback_plan':'reconcile source and restore previous version','scope':['release:production']}
call(a,at,rid,'reserve',0,plan|{'observed_production_sha':'f'*40},error='complete fresh release plan')
check('stale baseline rejected',True)
call(a,{},rid,'reserve',0,plan,error='production release lease required')
check('release lease required',True)
r=call(a,at,rid,'reserve',0,plan,req)
check('reserve sticky release slot',r['state']=='reserved')
check('exact retry returns original reservation',call(a,at,rid,'reserve',0,plan,req)['replayed'])
call(a,at,rid,'begin',1,{'observed_production_sha':base,'observed_runtime':merged},error='release baseline drift')
check('runtime drift rejected',True)
r=call(a,at,rid,'begin',1,{'observed_production_sha':base,'observed_runtime':initial})
check('fresh runtime begins release',r['state']=='applying')
receipt=s1|{'evidence':'readback','observed_runtime':merged,'observed_production_sha':target}
call(a,at,rid,'step',2,receipt,error='step unauthorized')
check('unapproved step rejected',True)
authorize=s1|{'evidence':'preflight','observed_runtime':initial,'observed_production_sha':base}
r=call(a,at,rid,'authorize_step',2,authorize)
call(a,at,rid,'authorize_step',3,authorize,error='unresolved step')
check('pending action cannot be reauthorized',True)
r=call(a,at,rid,'step',3,receipt)
check('merge receipt advances observed source',r['detail']['last_sha']==target)
call(a,at,rid,'verify',4,{'observed_production_sha':target,'observed_runtime':merged,'smoke_evidence':'test'},error='incomplete release verification')
check('incomplete release cannot verify',True)
auth2=s2|{'evidence':'preflight','observed_runtime':merged,'observed_production_sha':target}
call(a,at,rid,'authorize_step',4,auth2,error='migration absence must be verified')
check('already applied or unchecked migration rejected',True)
call(a,at,rid,'authorize_step',4,auth2|{'migration_absent':True,'digest':'e'*64},error='step authorization drift')
check('wrong migration digest rejected',True)
r=call(a,at,rid,'authorize_step',4,auth2|{'migration_absent':True})
r=call(a,at,rid,'step',5,s2|{'evidence':'migration history readback','observed_runtime':migrated,'observed_production_sha':target})
check('migration receipt recorded',len(r['detail']['completed'])==2)
call(a,at,rid,'rollback_check',6,{'observed_production_sha':target,'observed_runtime':{'shop':'v3'},'restore_runtime':initial,'evidence':'readback'},error='rollback drift')
check('rollback blocks newer runtime',True)
r=call(a,at,rid,'uncertain',6,{'reason':'provider timeout'})
check('uncertain keeps recovery state',r['state']=='needs_recovery')
release_lease(a,at); bt=lease(b)
call(b,bt,uid(),'reserve',0,plan,error='another release requires resolution')
check('lease loss does not unlock uncertain deployment',True)
release_lease(b,bt); at=lease(a)
r=call(a,at,rid,'recover',7,{'evidence':'actual readback','observed_runtime':migrated})
check('recovery preserves sticky state',r['state']=='needs_recovery')
r=call(a,at,rid,'rollback_check',8,{'observed_production_sha':target,'observed_runtime':migrated,'restore_runtime':initial,'evidence':'checked'})
call(a,at,rid,'rollback_done',9,{'observed_runtime':merged,'smoke_evidence':'test','source_reconciliation':'reverted'},error='rollback verification required')
check('wrong restore rejected',True)
r=call(a,at,rid,'rollback_done',9,{'observed_runtime':initial,'smoke_evidence':'test','source_reconciliation':'reverted'})
check('verified rollback closes sticky slot',r['state']=='rolled_back')
release_lease(a,at); bt=lease(b); r2=uid()
r=call(b,bt,r2,'reserve',0,plan)
check('new release allowed after resolved rollback',r['state']=='reserved')
call(b,bt,r2,'cancel',1,{'observed_production_sha':base,'observed_runtime':merged},error='cannot cancel')
check('cancel requires unchanged runtime',True)
r=call(b,bt,r2,'cancel',1,{'observed_production_sha':base,'observed_runtime':initial})
check('unused reservation safely cancelled',r['state']=='cancelled')
call(b,bt,uid(),'reserve',0,plan,actor='22222222-2222-4222-8222-222222222222',error='owner access required')
check('staff cannot reserve release',True)
query('select * from icetak_engineering.release_events',error='permission denied')
check('owner cannot directly read event table',True)
print('Release gate tests passed.',flush=True)
