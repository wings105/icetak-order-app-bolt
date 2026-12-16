-- Candidate: release coordination ledger, not provider-side enforcement.
begin;
create table icetak_engineering.releases(
 id uuid primary key, task_id uuid not null references icetak_engineering.tasks(id) on delete restrict,
 session_id uuid not null, actor_uid uuid not null,
 state text not null check(state in ('reserved','applying','needs_recovery','verified','cancelled','rolled_back')),
 version bigint not null default 1, plan jsonb not null, detail jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp()
);
-- A sticky slot: expiry of a lease does not permit another release during uncertain provider effects.
create unique index engineering_single_release on icetak_engineering.releases((true)) where state in ('reserved','applying','needs_recovery');
create table icetak_engineering.release_events(
 release_id uuid not null references icetak_engineering.releases(id) on delete restrict,
 request_id uuid not null, version bigint not null, actor_uid uuid not null,
 request jsonb not null, snapshot jsonb not null, created_at timestamptz not null default clock_timestamp(),
 primary key(release_id,request_id),unique(release_id,version)
);
alter table icetak_engineering.releases enable row level security;
alter table icetak_engineering.release_events enable row level security;
revoke all on icetak_engineering.releases,icetak_engineering.release_events from public,anon,authenticated,service_role;
create trigger engineering_release_events_immutable before update or delete on icetak_engineering.release_events for each row execute function icetak_engineering.immutable_event();
create trigger engineering_release_events_no_truncate before truncate on icetak_engineering.release_events for each statement execute function icetak_engineering.immutable_event();

create function icetak_engineering.release_change(p_action text,p_id uuid,p_task uuid,p_session uuid,p_request uuid,p_version bigint,p_tokens jsonb,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=icetak_engineering.require_owner(); r icetak_engineering.releases%rowtype; e icetak_engineering.release_events%rowtype;
 req jsonb; s jsonb; k text; m jsonb; completed jsonb; idx integer; expected jsonb; actual jsonb;
begin
 if p_action is null or p_action not in ('reserve','begin','authorize_step','step','uncertain','recover','verify','cancel','rollback_check','rollback_done') or p_id is null or p_task is null or p_session is null or p_request is null or p_version is null or p_version<0 or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>24000 then
  raise exception 'invalid release request' using errcode='22023';
 end if;
 if p_tokens is null or jsonb_typeof(p_tokens)<>'object' or not (p_tokens?'release:production') then raise exception 'production release lease required' using errcode='42501'; end if;
 -- Consistent lock order with Phase 3: task, lease coordination, then global release ledger.
 if not icetak_engineering.lease_guard(p_task,p_session,p_tokens) then raise exception 'release lease invalid or expired' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(1836934951,4);
 req:=jsonb_build_object('action',p_action,'task',p_task,'session',p_session,'version',p_version,'data',p_data,'tokens',p_tokens);
 select * into e from icetak_engineering.release_events where release_id=p_id and request_id=p_request;
 if found then
  if e.actor_uid<>u or e.request<>req then raise exception 'release request mismatch' using errcode='22023'; end if;
  return e.snapshot||jsonb_build_object('replayed',true);
 end if;
 select * into r from icetak_engineering.releases where id=p_id for update;
 if p_action='reserve' then
  if found or p_version<>0 then raise exception 'release already exists' using errcode='40001'; end if;
  if exists(select 1 from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')) then raise exception 'another release requires resolution' using errcode='55000'; end if;
  if not exists(select 1 from icetak_engineering.tasks where id=p_task and status='releasing') then raise exception 'task must be releasing' using errcode='55000'; end if;
  if not (p_data ?& array['base_sha','target_sha','observed_production_sha','pr','checks','steps','previous_runtime','rollback_plan','scope']) or
   coalesce(p_data->>'base_sha','') !~ '^[0-9a-f]{40}$' or coalesce(p_data->>'target_sha','') !~ '^[0-9a-f]{40}$' or
   p_data->>'observed_production_sha' is distinct from p_data->>'base_sha' or p_data->>'target_sha'=p_data->>'base_sha' or
   coalesce(p_data->>'pr','') !~ '^[1-9][0-9]*$' or jsonb_typeof(p_data->'checks') is distinct from 'array' or jsonb_array_length(p_data->'checks')=0 or
   jsonb_typeof(p_data->'steps') is distinct from 'array' or jsonb_array_length(p_data->'steps') not between 1 and 20 or
   jsonb_typeof(p_data->'previous_runtime') is distinct from 'object' or p_data->'previous_runtime'='{}' or
   coalesce(length(btrim(p_data->>'rollback_plan')),0)=0 or jsonb_typeof(p_data->'scope') is distinct from 'array' or jsonb_array_length(p_data->'scope')=0
   then raise exception 'complete fresh release plan required' using errcode='22023'; end if;
  if (select count(distinct x->>'id') from jsonb_array_elements(p_data->'steps') x)<>jsonb_array_length(p_data->'steps') then raise exception 'unique step IDs required' using errcode='22023'; end if;
  for m in select value from jsonb_array_elements(p_data->'steps') loop
   if jsonb_typeof(m)<>'object' or coalesce(m->>'id','') !~ '^[a-zA-Z0-9._:-]{1,100}$' or coalesce(m->>'kind','') not in ('merge','worker','edge','migration') or coalesce(m->>'target','')='' or coalesce(m->>'digest','') !~ '^[0-9a-f]{64}$' then raise exception 'invalid release step' using errcode='22023'; end if;
  end loop;
  insert into icetak_engineering.releases(id,task_id,session_id,actor_uid,state,plan,detail) values(p_id,p_task,p_session,u,'reserved',p_data,jsonb_build_object('completed','[]'::jsonb,'last_runtime',p_data->'previous_runtime','last_sha',p_data->>'base_sha')) returning * into r;
 else
  if not found or r.task_id<>p_task then raise exception 'release not found' using errcode='P0002'; end if;
  if r.version<>p_version then raise exception 'stale release version' using errcode='40001'; end if;
  if r.state in ('verified','cancelled','rolled_back') then raise exception 'terminal release' using errcode='55000'; end if;
  if p_action<>'recover' and r.session_id<>p_session then raise exception 'stale release session' using errcode='42501'; end if;
  completed:=r.detail->'completed';
  if p_action='begin' then
   if r.state<>'reserved' or p_data->>'observed_production_sha' is distinct from r.plan->>'base_sha' or p_data->'observed_runtime' is distinct from r.plan->'previous_runtime' then raise exception 'release baseline drift' using errcode='55000'; end if;
   r.state:='applying';
  elsif p_action='authorize_step' then
   if r.state<>'applying' or r.detail?'pending' then raise exception 'unresolved step or release not applying' using errcode='55000'; end if;
   idx:=jsonb_array_length(completed); expected:=r.plan->'steps'->idx;
   if expected is null or p_data->>'id' is distinct from expected->>'id' or p_data->>'kind' is distinct from expected->>'kind' or p_data->>'target' is distinct from expected->>'target' or p_data->>'digest' is distinct from expected->>'digest' or p_data->'observed_runtime' is distinct from r.detail->'last_runtime' or p_data->>'observed_production_sha' is distinct from r.detail->>'last_sha' or coalesce(p_data->>'evidence','')='' then raise exception 'step authorization drift or scope mismatch' using errcode='55000'; end if;
   if expected->>'kind'='migration' and p_data->'migration_absent' is distinct from 'true'::jsonb then raise exception 'migration absence must be verified' using errcode='55000'; end if;
   r.detail:=r.detail||jsonb_build_object('pending',expected);
  elsif p_action='step' then
   if r.state<>'applying' then raise exception 'release not applying' using errcode='55000'; end if;
   idx:=jsonb_array_length(completed); expected:=r.plan->'steps'->idx;
   if expected is null or r.detail->'pending' is distinct from expected or p_data->>'id' is distinct from expected->>'id' or p_data->>'kind' is distinct from expected->>'kind' or p_data->>'target' is distinct from expected->>'target' or p_data->>'digest' is distinct from expected->>'digest' or coalesce(p_data->>'evidence','')='' or jsonb_typeof(p_data->'observed_runtime') is distinct from 'object' or coalesce(p_data->>'observed_production_sha','') !~ '^[0-9a-f]{40}
  elsif p_action='uncertain' then
   if r.state not in ('reserved','applying') or coalesce(p_data->>'reason','')='' then raise exception 'uncertainty reason required' using errcode='55000'; end if;
   r.state:='needs_recovery'; r.detail:=r.detail||jsonb_build_object('uncertainty',p_data);
  elsif p_action='recover' then
   if r.state not in ('applying','needs_recovery','reserved') or coalesce(p_data->>'evidence','')='' or jsonb_typeof(p_data->'observed_runtime') is distinct from 'object' then raise exception 'recovery readback required' using errcode='55000'; end if;
   -- Recovery never authorizes blind retry. Keep slot sticky, record observed state.
   r.session_id:=p_session; r.state:='needs_recovery'; r.detail:=r.detail||jsonb_build_object('recovery',p_data);
  elsif p_action='verify' then
   if r.state not in ('applying','needs_recovery') or jsonb_array_length(completed)<>jsonb_array_length(r.plan->'steps') or p_data->>'observed_production_sha' is distinct from r.plan->>'target_sha' or coalesce(p_data->>'smoke_evidence','')='' or p_data->'observed_runtime' is distinct from r.detail->'last_runtime' or r.detail?'pending' then raise exception 'incomplete release verification' using errcode='55000'; end if;
   r.state:='verified'; r.detail:=r.detail||jsonb_build_object('verification',p_data);
  elsif p_action='cancel' then
   if r.state<>'reserved' or p_data->'observed_runtime' is distinct from r.plan->'previous_runtime' or p_data->>'observed_production_sha' is distinct from r.plan->>'base_sha' then raise exception 'cannot cancel after uncertain effects' using errcode='55000'; end if;
   r.state:='cancelled';
  elsif p_action='rollback_check' then
   -- An owner records actual readback; no external command is executed here.
   if r.state not in ('applying','needs_recovery') or p_data->>'observed_production_sha' is distinct from r.plan->>'target_sha' or jsonb_typeof(p_data->'observed_runtime') is distinct from 'object' or p_data->'observed_runtime' is distinct from r.detail->'last_runtime' or p_data->'restore_runtime' is distinct from r.plan->'previous_runtime' or coalesce(p_data->>'evidence','')='' then raise exception 'rollback drift or missing readback' using errcode='55000'; end if;
   r.state:='needs_recovery'; r.detail:=r.detail||jsonb_build_object('rollback_check',p_data);
  elsif p_action='rollback_done' then
   if r.state<>'needs_recovery' or not (r.detail?'rollback_check') or p_data->'observed_runtime' is distinct from r.plan->'previous_runtime' or coalesce(p_data->>'smoke_evidence','')='' or coalesce(p_data->>'source_reconciliation','')='' then raise exception 'rollback verification required' using errcode='55000'; end if;
   r.state:='rolled_back'; r.detail:=r.detail||jsonb_build_object('rollback_verification',p_data);
  end if;
  update icetak_engineering.releases set state=r.state,session_id=r.session_id,detail=r.detail,version=version+1,updated_at=clock_timestamp() where id=p_id returning * into r;
 end if;
 s:=to_jsonb(r);
 insert into icetak_engineering.release_events(release_id,request_id,version,actor_uid,request,snapshot) values(p_id,p_request,r.version,u,req,s);
 return s||jsonb_build_object('replayed',false);
end $$;
revoke all on function icetak_engineering.release_change(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.release_change(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) to authenticated;
create function public.icetak_engineering_release(p_action text,p_id uuid,p_task uuid,p_session uuid,p_request uuid,p_version bigint,p_tokens jsonb,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
select icetak_engineering.release_change(p_action,p_id,p_task,p_session,p_request,p_version,p_tokens,p_data);
$$;
revoke all on function public.icetak_engineering_release(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_release(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) to authenticated;
commit;
 then raise exception 'step unauthorized, out of order, wrong target/digest or missing evidence' using errcode='55000'; end if;
   if (expected->>'kind'='merge' and p_data->>'observed_production_sha' is distinct from r.plan->>'target_sha') or (expected->>'kind'<>'merge' and p_data->>'observed_production_sha' is distinct from r.detail->>'last_sha') then raise exception 'unexpected source change' using errcode='55000'; end if;
   r.detail:=(r.detail-'pending')||jsonb_build_object('completed',completed||jsonb_build_array(p_data),'last_runtime',p_data->'observed_runtime','last_sha',p_data->>'observed_production_sha');
  elsif p_action='uncertain' then
   if r.state not in ('reserved','applying') or coalesce(p_data->>'reason','')='' then raise exception 'uncertainty reason required' using errcode='55000'; end if;
   r.state:='needs_recovery'; r.detail:=r.detail||jsonb_build_object('uncertainty',p_data);
  elsif p_action='recover' then
   if r.state not in ('applying','needs_recovery','reserved') or coalesce(p_data->>'evidence','')='' or jsonb_typeof(p_data->'observed_runtime') is distinct from 'object' then raise exception 'recovery readback required' using errcode='55000'; end if;
   -- Recovery never authorizes blind retry. Keep slot sticky, record observed state.
   r.session_id:=p_session; r.state:='needs_recovery'; r.detail:=r.detail||jsonb_build_object('recovery',p_data);
  elsif p_action='verify' then
   if r.state not in ('applying','needs_recovery') or jsonb_array_length(completed)<>jsonb_array_length(r.plan->'steps') or p_data->>'observed_production_sha' is distinct from r.plan->>'target_sha' or coalesce(p_data->>'smoke_evidence','')='' or jsonb_typeof(p_data->'observed_runtime') is distinct from 'object' then raise exception 'incomplete release verification' using errcode='55000'; end if;
   r.state:='verified'; r.detail:=r.detail||jsonb_build_object('verification',p_data);
  elsif p_action='cancel' then
   if r.state<>'reserved' or p_data->'observed_runtime' is distinct from r.plan->'previous_runtime' or p_data->>'observed_production_sha' is distinct from r.plan->>'base_sha' then raise exception 'cannot cancel after uncertain effects' using errcode='55000'; end if;
   r.state:='cancelled';
  elsif p_action='rollback_check' then
   -- An owner records actual readback; no external command is executed here.
   if r.state not in ('applying','needs_recovery') or p_data->>'observed_production_sha' is distinct from r.plan->>'target_sha' or jsonb_typeof(p_data->'observed_runtime') is distinct from 'object' or p_data->'observed_runtime' is distinct from p_data->'expected_failed_runtime' or p_data->'restore_runtime' is distinct from r.plan->'previous_runtime' or coalesce(p_data->>'evidence','')='' then raise exception 'rollback drift or missing readback' using errcode='55000'; end if;
   r.state:='needs_recovery'; r.detail:=r.detail||jsonb_build_object('rollback_check',p_data);
  elsif p_action='rollback_done' then
   if r.state<>'needs_recovery' or not (r.detail?'rollback_check') or p_data->'observed_runtime' is distinct from r.plan->'previous_runtime' or coalesce(p_data->>'smoke_evidence','')='' or coalesce(p_data->>'source_reconciliation','')='' then raise exception 'rollback verification required' using errcode='55000'; end if;
   r.state:='rolled_back'; r.detail:=r.detail||jsonb_build_object('rollback_verification',p_data);
  end if;
  update icetak_engineering.releases set state=r.state,session_id=r.session_id,detail=r.detail,version=version+1,updated_at=clock_timestamp() where id=p_id returning * into r;
 end if;
 s:=to_jsonb(r);
 insert into icetak_engineering.release_events(release_id,request_id,version,actor_uid,request,snapshot) values(p_id,p_request,r.version,u,req,s);
 return s||jsonb_build_object('replayed',false);
end $$;
revoke all on function icetak_engineering.release_change(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.release_change(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) to authenticated;
create function public.icetak_engineering_release(p_action text,p_id uuid,p_task uuid,p_session uuid,p_request uuid,p_version bigint,p_tokens jsonb,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
select icetak_engineering.release_change(p_action,p_id,p_task,p_session,p_request,p_version,p_tokens,p_data);
$$;
revoke all on function public.icetak_engineering_release(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_release(text,uuid,uuid,uuid,uuid,bigint,jsonb,jsonb) to authenticated;
commit;
