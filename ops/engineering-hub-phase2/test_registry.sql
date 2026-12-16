-- Run after fixture.sql and registry.sql in a fresh isolated database.
\set ON_ERROR_STOP on
begin;
create function public.eng_test_assert(ok boolean, name text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',name; end if; raise notice 'PASS: %',name; end; $$;
create function public.eng_test_error(stmt text, code text, name text) returns void language plpgsql security invoker as $$
begin
  begin execute stmt; exception when others then
    if sqlstate<>code then raise exception 'FAIL: %, expected %, got % (%)',name,code,sqlstate,sqlerrm; end if;
    raise notice 'PASS: %',name; return;
  end;
  raise exception 'FAIL: % did not reject',name;
end; $$;
select public.eng_test_assert(not has_function_privilege('anon','public.icetak_engineering_read(uuid,text,bigint,integer,integer)','execute'),'anon read ACL');
select public.eng_test_assert(not has_function_privilege('service_role','public.icetak_engineering_mutate(text,uuid,uuid,uuid,bigint,jsonb)','execute'),'service role not blanket-authorized');
select public.eng_test_assert(not has_table_privilege('authenticated','icetak_engineering.tasks','select'),'no direct task reads');
select public.eng_test_assert(not has_table_privilege('authenticated','icetak_engineering.events','insert'),'no forged event inserts');
select public.eng_test_assert((select bool_and(relrowsecurity) from pg_class where oid in ('icetak_engineering.tasks'::regclass,'icetak_engineering.events'::regclass)),'both tables RLS enabled');
set local role anon;
select public.eng_test_error('select public.icetak_engineering_read()','42501','anonymous RPC blocked');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select public.eng_test_error('select public.icetak_engineering_read()','42501','active staff cannot read');
select public.eng_test_error('select icetak_engineering.read_registry(null,null,0,10,0)','42501','private helper also checks owner');
select public.eng_test_error($q$select public.icetak_engineering_mutate('start',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),0,'{}')$q$,'42501','staff cannot mutate');
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select public.eng_test_error('select public.icetak_engineering_read()','42501','inactive owner blocked');
select set_config('request.jwt.claim.sub','',true);
select public.eng_test_error('select public.icetak_engineering_read()','42501','missing identity blocked');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.eng_test_error('select * from icetak_engineering.tasks','42501','owner direct table read blocked');
select public.eng_test_error('select public.icetak_engineering_read(null,null,0,101,0)','22023','bounded list');
do $$
declare
  tid uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  tid2 uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  sess uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  sess2 uuid:='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  req uuid:=gen_random_uuid(); req2 uuid:=gen_random_uuid();
  start_payload jsonb:=jsonb_build_object('title','Synthetic task','objective','Test registry','agent','Agent A','module','UI','branch','feat/test','base_sha',repeat('a',40),'resources',jsonb_build_array('file:ui.ts'),'sop_version','v1.28','module_version','v1.41','rule_ids',jsonb_build_array('KB-ENG-001','KB-GOV-001'),'sop_checked_at',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'next_action','Test');
  cp jsonb:='{"summary":"Changed synthetic source","next_action":"Run test","files":["ui.ts"]}';
  resume_payload jsonb;
  s jsonb; r jsonb;
begin
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,0,%L)', 'start',tid,gen_random_uuid(),sess,'{}'),'22023','missing SOP rejected');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,0,%L)', 'start',tid,gen_random_uuid(),sess,start_payload||'{"branch":"main"}'),'22023','main base rejected');
  s:=public.icetak_engineering_mutate('start',tid,req,sess,0,start_payload);
  perform public.eng_test_assert(s->>'status'='working' and (s->>'version')::int=1 and s->>'owner_uid'='11111111-1111-4111-8111-111111111111','start records authenticated actor');
  r:=public.icetak_engineering_mutate('start',tid,req,sess,0,start_payload);
  perform public.eng_test_assert(r=s,'start retry returns original snapshot');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,0,%L)','start',tid,req,sess,start_payload||'{"title":"Other"}'),'22023','request collision rejected');
  r:=public.icetak_engineering_mutate('start',tid2,gen_random_uuid(),sess2,0,start_payload||'{"branch":"feat/other"}');
  perform public.eng_test_assert(r->>'status'='working','independent task can start');
  s:=public.icetak_engineering_mutate('checkpoint',tid,req2,sess,1,cp);
  perform public.eng_test_assert((s->>'version')::int=2 and s#>>'{detail,summary}'='Changed synthetic source','checkpoint persists');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,1,%L)','checkpoint',tid,gen_random_uuid(),sess,cp),'40001','stale version rejected');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,2,%L)','checkpoint',tid,gen_random_uuid(),sess2,cp),'42501','wrong session rejected');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,2,%L)','finish',tid,gen_random_uuid(),sess,cp),'55000','invalid transition rejected');
  s:=public.icetak_engineering_mutate('heartbeat',tid,gen_random_uuid(),sess,2,'{}');
  perform public.eng_test_assert((s->>'version')::int=3 and s#>>'{detail,summary}'='Changed synthetic source','heartbeat preserves checkpoint');
  s:=public.icetak_engineering_mutate('block',tid,gen_random_uuid(),sess,3,'{"summary":"Waiting","next_action":"Resume with owner","blocker":"Synthetic dependency"}');
  perform public.eng_test_assert(s->>'status'='blocked' and s->>'blocker'='Synthetic dependency','block persists reason');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,4,%L)','checkpoint',tid,gen_random_uuid(),sess,cp),'55000','blocked task cannot checkpoint');
  resume_payload:=jsonb_build_object('agent','Agent B','current_base_sha',repeat('b',40),'sop_version','v1.28','module_version','v1.41','sop_checked_at',start_payload->>'sop_checked_at','rule_ids',start_payload->'rule_ids','next_action','Continue');
  s:=public.icetak_engineering_mutate('resume',tid,gen_random_uuid(),sess2,4,resume_payload);
  perform public.eng_test_assert(s->>'status'='working' and s->>'agent'='Agent B' and s->>'blocker' is null and s#>>'{detail,base_sha}'=repeat('a',40) and s#>>'{detail,files,0}'='ui.ts','resume retains original base and files');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,5,%L)','checkpoint',tid,gen_random_uuid(),sess,cp),'42501','former session fenced');
  r:=public.icetak_engineering_mutate('checkpoint',tid,req2,sess,1,cp);
  perform public.eng_test_assert((r->>'version')::int=2,'late exact retry does not mutate resumed task');
  s:=public.icetak_engineering_mutate('testing',tid,gen_random_uuid(),sess2,5,cp);
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,6,%L)','finish',tid,gen_random_uuid(),sess2,cp),'22023','unverified finish rejected');
  s:=public.icetak_engineering_mutate('ready_for_review',tid,gen_random_uuid(),sess2,6,cp||'{"evidence_level":"verified","evidence":["synthetic test"]}');
  s:=public.icetak_engineering_mutate('finish',tid,gen_random_uuid(),sess2,7,cp||'{"evidence_level":"verified","evidence":["synthetic test"]}');
  perform public.eng_test_assert(s->>'status'='finished' and s->>'finished_at' is not null,'verified finish records timestamp');
  perform public.eng_test_error(format('select public.icetak_engineering_mutate(%L,%L,%L,%L,8,%L)','checkpoint',tid,gen_random_uuid(),sess2,cp),'55000','finished task immutable');
  r:=public.icetak_engineering_read(tid,null,0,100,0);
  perform public.eng_test_assert(jsonb_array_length(r->'events')=8 and r#>>'{events,0,action}'='start' and r#>>'{events,7,action}'='finish','one event per accepted revision; history preserved');
  perform public.eng_test_assert(jsonb_array_length(public.icetak_engineering_read(tid,null,5,2,0)->'events')=2,'bounded event cursor');
  perform public.eng_test_assert(jsonb_array_length(public.icetak_engineering_read(null,'working',0,20,0)->'tasks')=1,'status filter');
  s:=public.icetak_engineering_mutate('interrupt',tid2,gen_random_uuid(),sess2,1,cp);
  perform public.eng_test_assert(s->>'status'='interrupted','interrupt leaves resumable checkpoint');
end $$;
reset role;
select public.eng_test_error('update icetak_engineering.events set action=action','55000','event update rejected');
select public.eng_test_error('delete from icetak_engineering.events','55000','event delete rejected');
select public.eng_test_error('truncate icetak_engineering.events','55000','event truncate rejected');
rollback;
