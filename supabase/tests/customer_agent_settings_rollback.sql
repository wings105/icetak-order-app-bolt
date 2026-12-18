-- Unified Inbox only. Use a quiet, disabled instance. Never commit the test.
begin;
set local lock_timeout='2s';
set local statement_timeout='6s';
set local role service_role;
do $test$
declare
 cfg customer_agent.control;
 payload jsonb;
 result jsonb;
 models jsonb;
 snapshot jsonb;
 initial_events bigint;
 target regprocedure;
 writes text[];
begin
 -- SQL editor sessions may not preload safeupdate like PostgREST does.
 foreach target in array array[
  'customer_agent.save_order_options(jsonb,text)'::regprocedure,
  'public.icetak_agent_media(text,jsonb,text)'::regprocedure,
  'public.icetak_customer_agent(text,jsonb,text)'::regprocedure,
  'public.icetak_agent_handoff(text,jsonb,text)'::regprocedure
 ] loop
   select array_agg(m[1]) into writes from pg_proc p,
     lateral regexp_matches(p.prosrc,'update[[:space:]]+customer_agent[.]control[[:space:]]+set[^;]+','gi') m
     where p.oid=target;
   if cardinality(writes) is distinct from 1 or writes[1] !~* 'where singleton is true and (revision=cfg\.revision|model_version=cfg\.model_version)'
     then raise exception 'Expected a single scoped settings update in %',target;end if;
 end loop;
 select * into strict cfg from customer_agent.control where singleton is true for update;
 if cfg.enabled or exists(select 1 from customer_agent.jobs where state in ('working','queued','creating','sending'))
   then raise exception 'Need idle disabled agent';end if;
 select count(*) into initial_events from customer_agent.events where event in ('settings','models');
 payload:=jsonb_build_object('enabled',true,'whatsapp','draft','shopee','off','vision_enabled',false,
   'daily_limit',100,'vision_limit',10,'revision',cfg.revision,'order_options',cfg.order_options);
 result:=public.icetak_agent_buttons('save',jsonb_build_object('preview',payload),'QA rollback');
 if result->>'preview_only' is distinct from 'true' or (result->'settings' @> (payload||jsonb_build_object('revision',cfg.revision+1))) is not true
   then raise exception 'Incorrect preview';end if;
 if (select to_jsonb(c) from customer_agent.control c where c.singleton) is distinct from to_jsonb(cfg)
   or (select count(*) from customer_agent.events where event in ('settings','models'))<>initial_events
   then raise exception 'Preview was persisted';end if;
 if public.icetak_agent_buttons('save','{"preview":{"preview":{}}}','QA rollback')->>'error' is distinct from 'INVALID_PREVIEW'
   or public.icetak_agent_buttons('save',payload||'{"preview":{}}','QA rollback')->>'error' is distinct from 'INVALID_PREVIEW'
   then raise exception 'Unsafe preview';end if;
 result:=public.icetak_agent_buttons('save',payload,'QA rollback');
 snapshot:=public.icetak_agent_media('snapshot','{"state":"health"}','QA rollback')->'settings';
 if (result @> (payload||jsonb_build_object('revision',cfg.revision+1))) is not true
   or snapshot is distinct from result then raise exception 'Draft save / snapshot mismatch';end if;
 if public.icetak_agent_buttons('save',payload,'QA rollback')->>'error' is distinct from 'STALE_SETTINGS'
   then raise exception 'Stale write accepted';end if;
 models:=public.icetak_agent_handoff('models','{}','QA rollback');
 models:=jsonb_build_object('version',cfg.model_version,'chat',coalesce(models->>'chat','test-model'),'vision',coalesce(models->>'vision','test-model'));
 result:=public.icetak_agent_handoff('set_models',models,'QA rollback');
 if result is distinct from (models||jsonb_build_object('version',cfg.model_version+1))
   or public.icetak_agent_handoff('set_models',models,'QA rollback')->>'error' is distinct from 'STALE_SETTINGS'
   then raise exception 'Model version mismatch';end if;
 result:=public.icetak_agent_buttons('save',to_jsonb(cfg)||jsonb_build_object('revision',cfg.revision+1),'QA rollback');
 if result->>'enabled' is distinct from 'false' or (result->>'revision')::int is distinct from cfg.revision+2
   or (result->>'model_version')::int is distinct from cfg.model_version+1
   or (select count(*) from customer_agent.events where event in ('settings','models'))<>initial_events+3
   then raise exception 'Stop, independent versions or audit mismatch';end if;
end $test$;
select 'PASS: scoped writes, preview rollback, Draft, snapshot, stale protection, models, stop and audit' as settings;
rollback;
