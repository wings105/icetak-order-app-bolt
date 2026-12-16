-- Phase 6 candidate. Dedicated engineering-only bearer credentials; no live enrollment.
begin;
create table icetak_engineering.agents(
 id uuid primary key, owner_uid uuid not null, label text not null check(length(label) between 1 and 120),
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 resources text[] not null check(cardinality(resources) between 1 and 100),
 expires_at timestamptz not null, revoked_at timestamptz, created_at timestamptz not null default clock_timestamp()
);
create table icetak_engineering.agent_tasks(
 task_id uuid primary key references icetak_engineering.tasks(id) on delete restrict,
 agent_id uuid not null references icetak_engineering.agents(id) on delete restrict,
 assigned_at timestamptz not null default clock_timestamp()
);
create index engineering_agent_tasks_agent on icetak_engineering.agent_tasks(agent_id,task_id);
create table icetak_engineering.agent_receipts(
 agent_id uuid not null references icetak_engineering.agents(id) on delete restrict,
 request_id uuid not null, task_id uuid not null references icetak_engineering.tasks(id) on delete restrict,
 action text not null, request jsonb not null, result jsonb not null,
 created_at timestamptz not null default clock_timestamp(), primary key(agent_id,request_id)
);
create table icetak_engineering.agent_admin_events(
 id bigint generated always as identity primary key, agent_id uuid not null references icetak_engineering.agents(id) on delete restrict,
 actor_uid uuid not null, action text not null, task_id uuid, created_at timestamptz not null default clock_timestamp()
);
alter table icetak_engineering.agents enable row level security;
alter table icetak_engineering.agent_tasks enable row level security;
alter table icetak_engineering.agent_receipts enable row level security;
alter table icetak_engineering.agent_admin_events enable row level security;
revoke all on icetak_engineering.agents,icetak_engineering.agent_tasks,icetak_engineering.agent_receipts,icetak_engineering.agent_admin_events from public,anon,authenticated,service_role;
create trigger agent_receipt_immutable before update or delete on icetak_engineering.agent_receipts for each row execute function icetak_engineering.immutable_event();
create trigger agent_receipt_no_truncate before truncate on icetak_engineering.agent_receipts for each statement execute function icetak_engineering.immutable_event();
create trigger agent_admin_immutable before update or delete on icetak_engineering.agent_admin_events for each row execute function icetak_engineering.immutable_event();
create trigger agent_admin_no_truncate before truncate on icetak_engineering.agent_admin_events for each statement execute function icetak_engineering.immutable_event();

create function icetak_engineering.agent_scope(p_scope jsonb,p_allowed text[]) returns void
language plpgsql set search_path='' as $$
declare k text;
begin
 if p_scope is null or jsonb_typeof(p_scope)<>'array' or jsonb_array_length(p_scope) not between 1 and 100 then raise exception 'invalid agent resource scope' using errcode='22023'; end if;
 if (select count(distinct v) from jsonb_array_elements_text(p_scope) as q(v))<>jsonb_array_length(p_scope) then raise exception 'duplicate or null resource scope' using errcode='22023'; end if;
 for k in select value from jsonb_array_elements_text(p_scope) loop
  if k is null or k<>icetak_engineering.resource_key(k) or k like 'release:%' or not (k=any(p_allowed)) then raise exception 'resource outside agent grant' using errcode='42501'; end if;
 end loop;
end $$;
revoke all on function icetak_engineering.agent_scope(jsonb,text[]) from public,anon,authenticated,service_role;

-- Owner-only enrollment/rotation/revocation and explicit stopped-task handoff.
-- Hash must be SHA-256 of a locally generated eng_ + 64 lowercase hex random bearer.
-- No raw token ever returned or persisted here.
create function icetak_engineering.agent_admin(p_action text,p_agent uuid,p_label text,p_hash text,p_resources text[],p_expires timestamptz,p_task uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); a icetak_engineering.agents%rowtype; t icetak_engineering.tasks%rowtype; k text;
begin
 if p_agent is null or p_action is null or p_action not in ('create','rotate','revoke','assign') then raise exception 'invalid agent administration' using errcode='22023'; end if;
 if p_action in ('create','rotate') and (p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_expires is null or p_expires<=clock_timestamp() or p_expires>clock_timestamp()+interval '30 days') then raise exception 'invalid credential hash or expiry' using errcode='22023'; end if;
 if p_action='create' then
  if p_label is null or length(btrim(p_label)) not between 1 and 120 or p_resources is null or cardinality(p_resources) not between 1 and 100 then raise exception 'invalid agent grant' using errcode='22023'; end if;
  foreach k in array p_resources loop
   if k is null or k<>icetak_engineering.resource_key(k) or k like 'release:%' then raise exception 'invalid grant resource' using errcode='22023'; end if;
  end loop;
  insert into icetak_engineering.agents(id,owner_uid,label,token_hash,resources,expires_at) values(p_agent,u,btrim(p_label),p_hash,p_resources,p_expires) returning * into a;
 else
  select * into a from icetak_engineering.agents where id=p_agent and owner_uid=u for update;
  if not found then raise exception 'agent not found or forbidden' using errcode='42501'; end if;
  if p_action='rotate' then
   -- Revoked identities stay revoked; provision a fresh agent if needed.
   if a.revoked_at is not null or p_hash=a.token_hash then raise exception 'revoked agent or unchanged token' using errcode='55000'; end if;
   update icetak_engineering.agents set token_hash=p_hash,expires_at=p_expires where id=p_agent returning * into a;
  elsif p_action='revoke' then
   update icetak_engineering.agents set revoked_at=coalesce(revoked_at,clock_timestamp()) where id=p_agent returning * into a;
  else
   if p_task is null or a.revoked_at is not null or a.expires_at<=clock_timestamp() then raise exception 'inactive agent or missing task' using errcode='42501'; end if;
   perform pg_advisory_xact_lock(hashtextextended(p_task::text,0));
   select * into t from icetak_engineering.tasks where id=p_task and owner_uid=u for update;
   if not found or t.status not in ('blocked','interrupted') then raise exception 'only stopped owned task can be assigned' using errcode='55000'; end if;
   perform icetak_engineering.agent_scope(t.detail->'resources',a.resources);
   insert into icetak_engineering.agent_tasks(task_id,agent_id) values(p_task,p_agent)
    on conflict(task_id) do update set agent_id=excluded.agent_id,assigned_at=clock_timestamp();
  end if;
 end if;
 insert into icetak_engineering.agent_admin_events(agent_id,actor_uid,action,task_id) values(p_agent,u,p_action,case when p_action='assign' then p_task else null end);
 return to_jsonb(a)-'token_hash';
end $$;
revoke all on function icetak_engineering.agent_admin(text,uuid,text,text,text[],timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.agent_admin(text,uuid,text,text,text[],timestamptz,uuid) to authenticated;
create function public.icetak_engineering_agent_admin(p_action text,p_agent uuid,p_label text default null,p_hash text default null,p_resources text[] default null,p_expires timestamptz default null,p_task uuid default null)
returns jsonb language sql security invoker set search_path='' as $$ select icetak_engineering.agent_admin(p_action,p_agent,p_label,p_hash,p_resources,p_expires,p_task); $$;
revoke all on function public.icetak_engineering_agent_admin(text,uuid,text,text,text[],timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_agent_admin(text,uuid,text,text,text[],timestamptz,uuid) to authenticated;

-- Only the existing server-side MCP gateway calls this function. It hashes the bearer.
-- Revalidate the dedicated credential and owner ACL in every transaction.
-- Existing phase 2/3 functions are owner-oriented; bridge the owner subject only inside
-- this bounded transaction after authorization, restore it before returning, and record
-- the real agent in the immutable agent receipt. No arbitrary SQL or provider calls.
create function icetak_engineering.agent_call(p_hash text,p_action text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a icetak_engineering.agents%rowtype; t icetak_engineering.tasks%rowtype; receipt icetak_engineering.agent_receipts%rowtype;
 tid uuid; sid uuid; rid uuid; ver bigint; payload jsonb; res jsonb; toks jsonb; oldsub text;
 ttl integer; k text; action text; reply jsonb; all_held boolean:=false;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'agent unauthorized' using errcode='42501'; end if;
 select * into a from icetak_engineering.agents where token_hash=p_hash and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then raise exception 'agent unauthorized' using errcode='42501'; end if;
 oldsub:=current_setting('request.jwt.claim.sub',true);
 perform set_config('request.jwt.claim.sub',a.owner_uid::text,true);
 perform icetak_engineering.require_owner();
 if p_action is null or p_action not in ('context','start','claim','heartbeat','checkpoint','blocked','resume','finish','deploy_check','testing','ready_for_review','release_claim') or p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>32768 then raise exception 'invalid agent operation' using errcode='22023'; end if;
 if p_args-'task_id'-'session_id'-'request_id'-'version'-'payload'-'resources'-'tokens'-'ttl' <> '{}'::jsonb then raise exception 'unknown agent argument' using errcode='22023'; end if;
 tid:=(p_args->>'task_id')::uuid; sid:=(p_args->>'session_id')::uuid; rid:=(p_args->>'request_id')::uuid; ver:=(p_args->>'version')::bigint;
 payload:=coalesce(p_args->'payload','{}'::jsonb); toks:=p_args->'tokens'; ttl:=coalesce((p_args->>'ttl')::integer,300);
 if p_action='context' and tid is null then
  select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc),'[]') into res from
   (select t1.id,t1.status,t1.version,t1.agent,t1.session_id,t1.detail,t1.blocker,t1.updated_at,t1.last_heartbeat_at from icetak_engineering.tasks t1 join icetak_engineering.agent_tasks b on b.task_id=t1.id where b.agent_id=a.id order by t1.updated_at desc limit 40) q;
  reply:=jsonb_build_object('agent_id',a.id,'agent',a.label,'resources',a.resources,'expires_at',a.expires_at,'tasks',res,'limit',40,'provider_enforcement',false);
 else
  if tid is null then raise exception 'task id required' using errcode='22023'; end if;
  if p_action not in ('context','deploy_check') then
   if rid is null or sid is null or ver is null or ver<0 then raise exception 'request/session/version required' using errcode='22023'; end if;
   perform pg_advisory_xact_lock(hashtextextended(a.id::text||rid::text,1));
  end if;
  perform pg_advisory_xact_lock(hashtextextended(tid::text,0));
  select * into t from icetak_engineering.tasks where id=tid for update;
  if p_action='start' and not found then
   if ver<>0 then raise exception 'invalid start version' using errcode='40001'; end if;
  else
   if not found or t.owner_uid<>a.owner_uid or not exists(select 1 from icetak_engineering.agent_tasks b where b.task_id=tid and b.agent_id=a.id) then raise exception 'task not assigned to agent' using errcode='42501'; end if;
   perform icetak_engineering.agent_scope(t.detail->'resources',a.resources);
  end if;
  if p_action='context' then
   reply:=icetak_engineering.read_registry(tid,null,0,50,0);
  elsif p_action='deploy_check' then
   -- Advisory only; never returns deploy authorization.
   if sid is not null and toks is not null and jsonb_typeof(toks)='object' and t.detail->'resources' is not null then
    all_held:=(select count(*)=jsonb_array_length(t.detail->'resources') from jsonb_object_keys(toks) as x(k)) and
      not exists(select 1 from jsonb_array_elements_text(t.detail->'resources') as x(k) where not (toks?x.k)) and icetak_engineering.lease_guard(tid,sid,toks);
   end if;
   reply:=jsonb_build_object('authorized',false,'advisory',true,'all_declared_locks_held',coalesce(all_held,false),'task_status',t.status,'unresolved_release_exists',exists(select 1 from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')),'reason','Provider enforcement not enabled; owner-approved release path and fresh provider checks required');
  else
   select * into receipt from icetak_engineering.agent_receipts where agent_id=a.id and request_id=rid;
   if found then
    if receipt.task_id<>tid or receipt.action<>p_action or receipt.request<>p_args then raise exception 'agent request id reused' using errcode='22023'; end if;
    reply:=receipt.result||jsonb_build_object('replayed',true);
   else
    if p_action<>'start' and (t.version<>ver or (p_action<>'resume' and t.session_id<>sid)) then raise exception 'stale task version or session' using errcode='40001'; end if;
    if payload?'agent' or payload?'release_ref' or payload->>'evidence_level'='production' then raise exception 'agent cannot set identity or production evidence' using errcode='42501'; end if;
    if p_action='start' or payload?'resources' then perform icetak_engineering.agent_scope(payload->'resources',a.resources); end if;
    if p_action in ('claim','release_claim') then
     res:=p_args->'resources'; if res is null or jsonb_typeof(res)<>'object' then raise exception 'resource object required' using errcode='22023'; end if;
     for k in select jsonb_object_keys(res) loop if not (k=any(a.resources)) then raise exception 'resource outside agent grant' using errcode='42501'; end if; end loop;
     reply:=icetak_engineering.lease_change(case when p_action='claim' then 'claim' else 'release' end,tid,sid,rid,res,ttl);
    elsif p_action='heartbeat' then
     if payload<>'{}'::jsonb then raise exception 'heartbeat payload must be empty' using errcode='22023'; end if;
     if toks is not null then
      if jsonb_typeof(toks)<>'object' then raise exception 'token object required' using errcode='22023'; end if;
      for k in select jsonb_object_keys(toks) loop if not (k=any(a.resources)) then raise exception 'resource outside agent grant' using errcode='42501'; end if; end loop;
      res:=icetak_engineering.lease_change('renew',tid,sid,rid,toks,ttl);
      if res->>'ok'<>'true' then
       reply:=jsonb_build_object('ok',false,'lease',res,'task_version',t.version);
      else
       reply:=jsonb_build_object('ok',true,'lease',res,'task',icetak_engineering.mutate('heartbeat',tid,rid,sid,ver,'{}'));
      end if;
     else reply:=jsonb_build_object('ok',true,'task',icetak_engineering.mutate('heartbeat',tid,rid,sid,ver,'{}')); end if;
    else
     action:=case when p_action='blocked' then 'block' else p_action end;
     if action in ('start','resume') then payload:=payload||jsonb_build_object('agent',a.label); end if;
     reply:=icetak_engineering.mutate(action,tid,rid,sid,ver,payload);
     if action='start' then insert into icetak_engineering.agent_tasks(task_id,agent_id) values(tid,a.id); end if;
    end if;
    insert into icetak_engineering.agent_receipts(agent_id,request_id,task_id,action,request,result) values(a.id,rid,tid,p_action,p_args,reply);
   end if;
  end if;
 end if;
 perform set_config('request.jwt.claim.sub',coalesce(oldsub,''),true);
 return reply;
end $$;
revoke all on function icetak_engineering.agent_call(text,text,jsonb) from public,anon,authenticated,service_role;
grant usage on schema icetak_engineering to service_role;
grant execute on function icetak_engineering.agent_call(text,text,jsonb) to service_role;
create function public.icetak_engineering_agent_call(p_hash text,p_action text,p_args jsonb)
returns jsonb language sql security invoker set search_path='' as $$ select icetak_engineering.agent_call(p_hash,p_action,p_args); $$;
revoke all on function public.icetak_engineering_agent_call(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_agent_call(text,text,jsonb) to service_role;
commit;
