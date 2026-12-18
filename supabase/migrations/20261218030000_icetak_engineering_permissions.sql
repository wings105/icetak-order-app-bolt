-- In-place owner permissions. No enrollment, token, expiry or release change.
-- All changes run behind the existing active owner ACL. Requests are proposals only.
begin;
-- Abort on drift from the reviewed phase 6-13 routines. Never rebuild from an unknown live body.
do $guard$
begin
 if exists (
    select 1 from (values
      ('agent_admin','93dafe559469fb92db381d1fcbca8639'),
      ('agent_call','ae2c3bc468b93d48a95bcee174f3ae9e'),
      ('claim_provider','78cf023189e989d4ff29a3842e551a86'),
      ('dev_context','92b4db2cec8ac0b6df594a46256808cd'),
      ('dev_inspect','9ed9b1e0190c9fbccca4d27efda207d6'),
      ('developer_call','064c23535ceb5091e43a06b77c539906'),
      ('manager_context','d676a0a9dee4606f5b728f41efa7cfbd')
    ) expected(name,signature)
    where (select md5(p.prosrc) from pg_proc p where p.pronamespace='icetak_engineering'::regnamespace
           and p.proname=expected.name) is distinct from expected.signature
 ) then raise exception 'engineering baseline changed, review before applying'; end if;
end $guard$;
alter table icetak_engineering.agents
  add column permission_profile text not null default 'custom'
    check (permission_profile in ('custom','read_only','full_developer')),
  add column permission_revision integer not null default 0 check (permission_revision >= 0);

create table icetak_engineering.scope_requests (
  agent_id uuid not null references icetak_engineering.agents,
  request_id uuid not null,
  revision integer not null,
  requested text[] not null,
  reason text not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(agent_id,request_id)
);
create table icetak_engineering.scope_events (
  id bigint generated always as identity primary key,
  agent_id uuid not null references icetak_engineering.agents,
  request_id uuid,
  actor_uid uuid not null,
  decision text not null check (decision in ('edit','approve','reject')),
  old_profile text not null, new_profile text not null,
  old_resources text[] not null, new_resources text[] not null,
  revision integer not null, created_at timestamptz not null default clock_timestamp(),
  foreign key(agent_id,request_id) references icetak_engineering.scope_requests,
  unique(agent_id,request_id),
  check ((decision='edit')=(request_id is null))
);
alter table icetak_engineering.scope_requests enable row level security;
alter table icetak_engineering.scope_events enable row level security;
revoke all on icetak_engineering.scope_requests,icetak_engineering.scope_events from public,anon,authenticated,service_role;
revoke all on sequence icetak_engineering.scope_events_id_seq from public,anon,authenticated,service_role;
create trigger immutable_scope_request before update or delete on icetak_engineering.scope_requests for each row execute function icetak_engineering.immutable_event();
create trigger preserve_scope_request before truncate on icetak_engineering.scope_requests for each statement execute function icetak_engineering.immutable_event();
create trigger immutable_scope_event before update or delete on icetak_engineering.scope_events for each row execute function icetak_engineering.immutable_event();
create trigger preserve_scope_event before truncate on icetak_engineering.scope_events for each statement execute function icetak_engineering.immutable_event();

-- A profile only authorizes exact work keys. It cannot mint credentials, grant a SOP
-- source, access raw data, invoke a provider, or acquire a production release lease.
create function icetak_engineering.work_key(k text) returns boolean
language sql immutable strict set search_path='' as $$
  select k=icetak_engineering.resource_key(k)
    and k not in ('module:developer-mcp','module:sop','module:sop-attest')
    and k !~ '(^|/)(\.env|\.git|\.ssh|secrets?)(/|\.|$)'
    and (k in ('api:github','file:changelog.md','file:agents.md')
      or k ~ '^file:(src|apps|icetak-admin|supabase|ops|tests|scripts|docs|workers|public)/[a-z0-9_./-]+$'
      or k ~ '^module:[a-z0-9][a-z0-9._/-]*$'
      or k ~ '^(job|worker|edge):[a-z0-9][a-z0-9_-]*$'
      or k ~ '^db:(table|rpc):[a-z][a-z0-9_]*$'
      or k ~ '^db:migration:[0-9]{14}$')
$$;
revoke all on function icetak_engineering.work_key(text) from public,anon,authenticated,service_role;

create function icetak_engineering.permits(a icetak_engineering.agents,k text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(a.permission_profile<>'read_only' and
   (k=any(a.resources) or (a.permission_profile='full_developer' and icetak_engineering.work_key(k))),false)
$$;
revoke all on function icetak_engineering.permits(icetak_engineering.agents,text) from public,anon,authenticated,service_role;

create function icetak_engineering.check_work(a icetak_engineering.agents,keys jsonb) returns void
language plpgsql set search_path='' as $$
begin
 if jsonb_typeof(keys) is distinct from 'array' then raise exception 'invalid work' using errcode='22023'; end if;
 -- Always run the original canonical, duplicate and release-key checks.
 perform icetak_engineering.agent_scope(keys,array(select v from jsonb_array_elements_text(keys) x(v)
   where icetak_engineering.permits(a,v)));
end $$;
revoke all on function icetak_engineering.check_work(icetak_engineering.agents,jsonb) from public,anon,authenticated,service_role;

create function icetak_engineering.request_scope(a icetak_engineering.agents,args jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
 r uuid:=(args->>'request_id')::uuid;
 why text:=btrim(args->>'reason');
 keys text[]; prev icetak_engineering.scope_requests%rowtype; state text;
begin
 if r is null or args-'request_id'-'resources'-'reason'<>'{}'::jsonb
   or jsonb_typeof(args->'reason') is distinct from 'string' or length(why) not between 3 and 400
   or jsonb_typeof(args->'resources') is distinct from 'array'
   or jsonb_array_length(args->'resources') not between 1 and 30 then
   raise exception 'invalid scope proposal' using errcode='22023';
 end if;
 keys:=array(select v from jsonb_array_elements_text(args->'resources') x(v) order by v);
 perform pg_advisory_xact_lock(hashtextextended(a.id::text,12));
 select * into prev from icetak_engineering.scope_requests where agent_id=a.id and request_id=r;
 if found then
   if prev.reason<>why or prev.requested<>keys then raise exception 'different request' using errcode='22023'; end if;
   select decision into state from icetak_engineering.scope_events where agent_id=a.id and request_id=r;
   return jsonb_build_object('request_id',r,'state',coalesce(state,case when prev.revision=a.permission_revision then 'pending' else 'stale' end),'replayed',true,'authorized',false);
 end if;
 if a.permission_profile='full_developer' or cardinality(keys)+cardinality(a.resources)>100
   or cardinality(keys)<>(select count(distinct v) from unnest(keys) x(v))
   or exists(select from unnest(keys) x(v) where not icetak_engineering.work_key(v) or v=any(a.resources))
   or exists(select from icetak_engineering.scope_requests q where q.agent_id=a.id and q.revision=a.permission_revision
     and not exists(select from icetak_engineering.scope_events e where e.agent_id=a.id and e.request_id=q.request_id)) then
   raise exception 'invalid or pending proposal' using errcode='42501';
 end if;
 insert into icetak_engineering.scope_requests(agent_id,request_id,revision,requested,reason)
   values(a.id,r,a.permission_revision,keys,why);
 return jsonb_build_object('request_id',r,'state','pending','authorized',false);
end $$;
revoke all on function icetak_engineering.request_scope(icetak_engineering.agents,jsonb) from public,anon,authenticated,service_role;

create function icetak_engineering.decide_scope(p_agent uuid,p_expected_revision integer,p_decision text,
 p_profile text,p_resources text[],p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=icetak_engineering.require_owner(); a icetak_engineering.agents%rowtype;
 q icetak_engineering.scope_requests%rowtype; keys text[]; profile text; rev integer;
begin
 -- Serializes with agent_call's FOR SHARE, including check-in, token resolution
 -- and provider consumption. Never trust client-side idle or expected grants.
 select * into a from icetak_engineering.agents where id=p_agent and owner_uid=u for update;
 if not found then raise exception 'owner required' using errcode='42501'; end if;
 if p_expected_revision is distinct from a.permission_revision then raise exception 'stale grants' using errcode='40001'; end if;
 rev:=a.permission_revision;
 if p_decision='edit' and p_request is null then
   keys:=p_resources; profile:=p_profile;
 elsif p_decision in ('approve','reject') and p_request is not null and p_resources is null and p_profile is null then
   select * into q from icetak_engineering.scope_requests where agent_id=a.id and request_id=p_request;
   if not found or q.revision<>rev or exists(select from icetak_engineering.scope_events where agent_id=a.id and request_id=p_request)
   then raise exception 'request closed or stale' using errcode='40001'; end if;
   -- Approving a read-only agent's first write scope is an explicit move to Custom.
   keys:=a.resources; profile:=a.permission_profile;
   if p_decision='approve' then keys:=keys||q.requested; profile:='custom'; end if;
 else raise exception 'invalid decision' using errcode='22023';
 end if;
 if p_decision<>'reject' then
   if a.revoked_at is not null or a.expires_at<=clock_timestamp() then raise exception 'inactive agent' using errcode='42501'; end if;
   if exists(select from icetak_engineering.agent_tasks b join icetak_engineering.tasks t on t.id=b.task_id
      where b.agent_id=a.id and (t.status in ('working','testing','ready_for_review','releasing')
       or exists(select from icetak_engineering.resource_leases l where l.task_id=t.id and l.expires_at>clock_timestamp())))
     or exists(select from icetak_engineering.releases where state in ('applying','reserved','needs_recovery'))
   then raise exception 'active work or release' using errcode='55000'; end if;
   if profile is null or profile not in ('custom','read_only','full_developer')
     or keys is null or array_ndims(keys) is distinct from 1 or cardinality(keys) not between 1 and 100
     or cardinality(keys)<>(select count(distinct v) from unnest(keys) x(v))
     or exists(select from unnest(keys) x(v) where v<>icetak_engineering.resource_key(v) or v like 'release:%')
     or ('module:developer-mcp'=any(keys)) is distinct from ('module:developer-mcp'=any(a.resources))
     or ('module:developer-mcp'=any(keys) and not (keys && array['module:sop','module:sop-attest']))
     or (profile<>'custom' and not ('module:developer-mcp'=any(keys)))
     or (profile='read_only' and exists(select from unnest(keys) x(v)
       where v not in ('module:developer-mcp','module:roadmap','module:sop','module:sop-attest')))
     or (profile=a.permission_profile and keys @> a.resources and a.resources @> keys)
   then raise exception 'invalid or unchanged grants' using errcode='22023'; end if;
   -- Unconsumed intents are bound to the earlier revision and fail closed even
   -- after a downgrade/upgrade round trip. Keep identity, token and expiry.
   rev:=rev+1;
   update icetak_engineering.agents set resources=keys,permission_profile=profile,permission_revision=rev where id=a.id;
 end if;
 insert into icetak_engineering.scope_events(agent_id,request_id,actor_uid,decision,old_profile,new_profile,old_resources,new_resources,revision)
   values(a.id,p_request,u,p_decision,a.permission_profile,profile,a.resources,keys,rev);
 return jsonb_build_object('id',a.id,'permission_profile',profile,'resources',keys,'permission_revision',rev,'decision',p_decision);
end $$;
revoke all on function icetak_engineering.decide_scope(uuid,integer,text,text,text[],uuid) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.decide_scope(uuid,integer,text,text,text[],uuid) to authenticated;
create function public.icetak_engineering_update_agent_resources(p_agent uuid,p_expected_revision integer,
 p_decision text,p_profile text default null,p_resources text[] default null,p_request uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select icetak_engineering.decide_scope(p_agent,p_expected_revision,p_decision,p_profile,p_resources,p_request)
$$;
revoke all on function public.icetak_engineering_update_agent_resources(uuid,integer,text,text,text[],uuid) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_update_agent_resources(uuid,integer,text,text,text[],uuid) to authenticated;

-- Replace reviewed routines in place to retain their owner/service ACLs.
create or replace function icetak_engineering.agent_call(p_hash text,p_action text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a icetak_engineering.agents%rowtype; t icetak_engineering.tasks%rowtype; receipt icetak_engineering.agent_receipts%rowtype;
 tid uuid; sid uuid; rid uuid; ver bigint; payload jsonb; res jsonb; toks jsonb; oldsub text;
 ttl integer; k text; action text; reply jsonb; all_held boolean:=false;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'agent unauthorized' using errcode='42501'; end if;
 select * into a from icetak_engineering.agents where token_hash=p_hash and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found then raise exception 'agent unauthorized' using errcode='42501'; end if;
 -- A developer credential cannot switch to legacy mutations to skip the SOP or leases.
 if p_action not in ('context','deploy_check') and (a.permission_profile='read_only' or 'module:developer-mcp'=any(a.resources)) then
   raise exception 'developer lifecycle required' using errcode='42501';
 end if;
 oldsub:=current_setting('request.jwt.claim.sub',true);
 perform set_config('request.jwt.claim.sub',a.owner_uid::text,true);
 perform icetak_engineering.require_owner();
 if p_action is null or p_action not in ('context','start','claim','heartbeat','checkpoint','blocked','resume','finish','deploy_check','testing','ready_for_review','release_claim') or p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>32768 then raise exception 'invalid agent operation' using errcode='22023'; end if;
 if p_args-'task_id'-'session_id'-'request_id'-'version'-'payload'-'resources'-'tokens'-'ttl' <> '{}'::jsonb then raise exception 'unknown agent argument' using errcode='22023'; end if;
 tid:=(p_args->>'task_id')::uuid; sid:=(p_args->>'session_id')::uuid; rid:=(p_args->>'request_id')::uuid; ver:=(p_args->>'version')::bigint;
 payload:=coalesce(p_args->'payload','{}'::jsonb); toks:=p_args->'tokens'; ttl:=coalesce((p_args->>'ttl')::integer,300);
 if p_action='context' and tid is null then
  select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc),'[]') into res from
   (select t1.id,t1.status,t1.version,t1.agent,t1.session_id,t1.detail,t1.blocker,t1.updated_at,t1.last_heartbeat_at from icetak_engineering.tasks t1 join icetak_engineering.agent_tasks b on b.task_id=t1.id where b.agent_id=a.id and a.permission_profile<>'read_only' and not exists(
       select from jsonb_array_elements_text(t1.detail->'resources') x(v) where not icetak_engineering.permits(a,v))
     order by t1.updated_at desc limit 40) q;
  reply:=jsonb_build_object('agent_id',a.id,'agent',a.label,'resources',a.resources,'permission_profile',a.permission_profile,
    'permission_revision',a.permission_revision,'expires_at',a.expires_at,'tasks',res,'limit',40,'provider_enforcement',false);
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
   perform icetak_engineering.check_work(a,t.detail->'resources');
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

create or replace function icetak_engineering.agent_admin(p_action text,p_agent uuid,p_label text,p_hash text,p_resources text[],p_expires timestamptz,p_task uuid)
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
   perform icetak_engineering.check_work(a,t.detail->'resources');
   insert into icetak_engineering.agent_tasks(task_id,agent_id) values(p_task,p_agent)
    on conflict(task_id) do update set agent_id=excluded.agent_id,assigned_at=clock_timestamp();
  end if;
 end if;
 insert into icetak_engineering.agent_admin_events(agent_id,actor_uid,action,task_id) values(p_agent,u,p_action,case when p_action='assign' then p_task else null end);
 return to_jsonb(a)-'token_hash';
end $$;

create or replace function icetak_engineering.dev_context(a icetak_engineering.agents, p_resource text)
returns jsonb language plpgsql stable set search_path='' as $$
declare pending jsonb; changes jsonb; lessons jsonb; locks jsonb; roadmap jsonb; jobs jsonb;
begin
 if p_resource is not null and icetak_engineering.permits(a,p_resource) then
   a.resources:=array_append(a.resources,p_resource);
 end if;
 if p_resource is not null and not (p_resource=any(a.resources)) then raise exception 'resource denied' using errcode='42501'; end if;
 select coalesce(jsonb_agg(q),'[]') into pending from (
   select t.id,t.status,t.version,t.detail->>'title' title,t.detail->>'next_action' next_action,t.updated_at
   from icetak_engineering.tasks t join icetak_engineering.agent_tasks b on b.task_id=t.id
   where b.agent_id=a.id and t.owner_uid=a.owner_uid and t.status<>'finished' and a.permission_profile<>'read_only'
     and not exists(select from jsonb_array_elements_text(t.detail->'resources') x(v) where not icetak_engineering.permits(a,v))
   order by t.updated_at desc,t.id limit 40) q;
 select coalesce(jsonb_agg(q),'[]') into changes from (
   select t.id,t.status,t.version,t.updated_at,t.detail->>'commit_sha' commit_sha,
    array(select k from jsonb_array_elements_text(t.detail->'resources') s(k) where k=any(a.resources)) resources
   from icetak_engineering.tasks t
   where t.owner_uid=a.owner_uid and (t.detail->'resources') ?| a.resources
    and (p_resource is null or (t.detail->'resources') ? p_resource)
   order by t.updated_at desc,t.id limit 40) q;
 select coalesce(jsonb_agg(q),'[]') into lessons from (
   select l.id,l.resource,l.problem,l.cause,l.prevention,l.evidence,l.created_at from icetak_engineering.lessons l
    where l.owner_uid=a.owner_uid and l.resource=any(a.resources)
     and (p_resource is null or l.resource=p_resource) order by l.created_at desc,l.id limit 20) q;
 select coalesce(jsonb_agg(q),'[]') into locks from (
   select resource_key,expires_at from icetak_engineering.resource_leases
    where resource_key=any(a.resources) and expires_at>statement_timestamp() order by resource_key) q;
 select coalesce(jsonb_agg(q),'[]') into roadmap from (
   select i.id,i.title,i.status,i.progress,i.priority,i.updated_at from public.icetak_roadmap_items i
    where i.status<>'completed' and (('module:roadmap'=any(a.resources) and i.is_public)
       or ('module:roadmap/'||i.id::text)=any(a.resources))
    order by i.priority,i.priority_rank,i.id limit 30) q;
 select coalesce(jsonb_agg(q),'[]') into jobs from (
   select j.jobname,j.active,r.status,r.start_time,r.end_time,
    (select count(*) from cron.job_run_details f where f.jobid=j.jobid
       and f.start_time>statement_timestamp()-interval '24 hours' and f.status='failed') failures_24h
   from cron.job j left join lateral
     (select d.status,d.start_time,d.end_time from cron.job_run_details d
       where d.jobid=j.jobid order by d.runid desc limit 1) r on true
    where ('job:'||j.jobname)=any(a.resources) order by j.jobname limit 50) q;
 return jsonb_build_object('pending',pending,'changes',changes,'lessons',lessons,'roadmap',roadmap,
   'leases',locks,'scheduler',jobs,'database','reachable','observed_at',statement_timestamp(),
   'unresolved_release',exists(select from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')),
   'provider_enforcement',false,'limits',jsonb_build_object('changes',40,'pending',40,'roadmap',30,'lessons',20,'scheduler',50));
end $$;

create or replace function icetak_engineering.dev_inspect(a icetak_engineering.agents, k text)
returns jsonb language plpgsql stable set search_path='' as $$
declare n text:=split_part(k,':',3); result jsonb;
begin
 if k is null or not (k=any(a.resources)) and not icetak_engineering.permits(a,k) then raise exception 'missing grant' using errcode='42501'; end if;
 if k='api:clickup-sync' then
   select coalesce(jsonb_agg(q),'[]') into result from (
     select status,count(*) total,max(updated_at) latest from public.clickup_task_sync_queue
     where updated_at>statement_timestamp()-interval '24 hours' group by status order by status limit 20) q;
 elsif k ~ '^db:table:[a-z_][a-z0-9_]{0,62}$' then
   select coalesce(jsonb_agg(q),'[]') into result from (
    select column_name,data_type,is_nullable from information_schema.columns
    where table_schema='public' and table_name=n order by ordinal_position limit 120) q;
 elsif k ~ '^db:rpc:[a-z_][a-z0-9_]{0,62}$' then
   select coalesce(jsonb_agg(q),'[]') into result from (
    select p.proname,pg_get_function_identity_arguments(p.oid) arguments,p.prosecdef definer,
     has_function_privilege('anon',p.oid,'execute') anon_execute,
     has_function_privilege('authenticated',p.oid,'execute') authenticated_execute
    from pg_proc p join pg_namespace s on s.oid=p.pronamespace
    where s.nspname='public' and p.proname=n and p.prokind='f' limit 12) q;
 elsif k ~ '^db:migration:[0-9]{14}$' then
   select jsonb_build_object('version',n,'applied',exists(select from supabase_migrations.schema_migrations where version=n)) into result;
 else raise exception 'unsupported catalog key' using errcode='22023'; end if;
 return jsonb_build_object('resource',k,'result',result,'observed_at',statement_timestamp());
end $$;

create or replace function icetak_engineering.developer_call(p_hash text,p_action text,p_args jsonb,p_observed jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 ctx jsonb; a icetak_engineering.agents%rowtype; t icetak_engineering.tasks%rowtype;
 prev icetak_engineering.agent_receipts%rowtype; oldsub text; result jsonb; payload jsonb; claims jsonb;
 tid uuid; sid uuid; rid uuid; ver bigint; tokens jsonb; k text; action text; held boolean;
 report jsonb; proof jsonb; requested jsonb; target uuid; tr jsonb; check_version bigint;
begin
 if p_action is null or p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>32768
  or p_observed is null or jsonb_typeof(p_observed)<>'object' or octet_length(p_observed::text)>16384
  or p_args::text ~* '(eng_[0-9a-f]{64}|bearer[[:space:]]+[a-z0-9_.-]{8,}|gh[pousr]_[a-z0-9]{15,}|-----BEGIN [A-Z ]*PRIVATE KEY|[?&](token|signature|key)=|eyJ[a-z0-9_-]{10,}\.[a-z0-9_-]+\.)'
 then raise exception 'invalid request' using errcode='22023'; end if;
 ctx:=icetak_engineering.agent_call(p_hash,'context','{}');
 select * into strict a from icetak_engineering.agents where id=(ctx->>'agent_id')::uuid;
 if not ('module:developer-mcp'=any(a.resources)) then raise exception 'developer access required' using errcode='42501'; end if;
 if p_action='context' then return icetak_engineering.dev_context(a,p_args->>'resource'); end if;
 if p_action='inspect' then return icetak_engineering.dev_inspect(a,p_args->>'resource'); end if;
 if p_action='request_scope' then return icetak_engineering.request_scope(a,p_args); end if;
 if a.permission_profile='read_only' then raise exception 'read only' using errcode='42501'; end if;
 if p_action not in ('checkin','heartbeat','checkpoint','checkout','handoff','verify','release','record_lesson','roadmap_note','prepare_change') then
   raise exception 'unknown operation' using errcode='22023'; end if;
 tid:=(p_args->>'task_id')::uuid; sid:=(p_args->>'session_id')::uuid; rid:=(p_args->>'request_id')::uuid;
 ver:=(p_args->>'version')::bigint; tokens:=p_args->'tokens'; payload:=coalesce(p_args->'payload','{}');
 if tid is null or sid is null or rid is null or ver is null or ver<0 then raise exception 'missing identity' using errcode='22023'; end if;
 perform icetak_engineering.validate_payload(payload);
 if payload ?| array['agent','release_ref','evidence_level'] or
  (p_action<>'checkin' and payload ?| array['sop_version','sop_checked_at','module_version','rule_ids','current_base_sha','resources','branch','module'])
  then raise exception 'protected attributes' using errcode='42501'; end if;
 oldsub:=current_setting('request.jwt.claim.sub',true);
 perform set_config('request.jwt.claim.sub',a.owner_uid::text,true);
 perform icetak_engineering.require_owner();
 perform pg_advisory_xact_lock(hashtextextended(a.id::text||rid::text,1));
 perform pg_advisory_xact_lock(hashtextextended(tid::text,0));
 select * into t from icetak_engineering.tasks where id=tid for update;
 if found then
   if t.owner_uid<>a.owner_uid or not exists(select from icetak_engineering.agent_tasks b where b.task_id=tid and b.agent_id=a.id) then
    raise exception 'task not assigned' using errcode='42501'; end if;
   perform icetak_engineering.check_work(a,t.detail->'resources');
 elsif p_action<>'checkin' or ver<>0 then raise exception 'task not assigned' using errcode='42501'; end if;
 select * into prev from icetak_engineering.agent_receipts where agent_id=a.id and request_id=rid;
 if found then
   if prev.task_id<>tid or prev.action<>'dev_'||p_action or prev.request<>p_args then
    raise exception 'request mismatch' using errcode='22023'; end if;
   -- A retry is a receipt, never a renewed lease or a repeatable provider command.
   result:=(prev.result-'tokens'-'leases')||jsonb_build_object('replayed',true,'authorized',false,'refresh_required',true);
 elsif p_action='checkin' then
   action:=case when ver=0 then 'start' else 'resume' end;
   if action='resume' and payload?'resources' then raise exception 'resume preserves scope' using errcode='22023'; end if;
   if not (payload ?& array['sop_checked_at','sop_version','module_version','rule_ids']) or
    (payload->>'sop_checked_at')::timestamptz not between clock_timestamp()-interval '30 minutes' and clock_timestamp()+interval '30 seconds'
    or (p_observed->>'sop' is distinct from 'drive' and not ('module:sop-attest'=any(a.resources)))
    or (p_observed->>'sop'='drive' and (p_observed->>'master' is distinct from payload->>'sop_version'
      or p_observed->>'system' is distinct from payload->>'module_version'))
    or coalesce(payload->>'current_base_sha',payload->>'base_sha','') is distinct from p_observed->>'base_sha'
    or (action='start' and payload?'current_base_sha') then raise exception 'stale baseline or SOP' using errcode='55000'; end if;
   requested:=coalesce(payload->'resources',t.detail->'resources');
   perform icetak_engineering.check_work(a,requested);
   if jsonb_array_length(requested)>50 or requested ?| array['module:developer-mcp','module:sop-attest','module:sop'] then
    raise exception 'invalid work scope' using errcode='22023'; end if;
   select jsonb_object_agg(v,null::text) into claims from jsonb_array_elements_text(requested) s(v);
   begin
     tr:=icetak_engineering.mutate(action,tid,rid,sid,ver,payload||jsonb_build_object('agent',a.label));
     if action='start' then insert into icetak_engineering.agent_tasks(task_id,agent_id) values(tid,a.id); end if;
     result:=icetak_engineering.lease_change('claim',tid,sid,rid,claims,coalesce((p_args->>'ttl')::int,300));
     if result->>'ok'<>'true' then raise exception 'conflict' using errcode='P1001'; end if;
     result:=result||jsonb_build_object('task',tr,'sop_source',p_observed->>'sop','revisions',p_observed->'revisions');
   exception when sqlstate 'P1001' then
     -- All writes inside this block, including start/resume, have rolled back.
     select jsonb_build_object('ok',false,'conflicts',jsonb_agg(x-'task_id'),'retry_with_new_id',true)
       into result from jsonb_array_elements(result->'conflicts') s(x);
   end;
 else
   if t.version<>ver or t.session_id<>sid then raise exception 'stale version' using errcode='40001'; end if;
   if t.status not in ('working','testing','ready_for_review') then raise exception 'inactive task' using errcode='55000'; end if;
   held:=coalesce((select count(*)=jsonb_array_length(t.detail->'resources') from jsonb_object_keys(tokens)),false)
     and not exists(select from jsonb_array_elements_text(t.detail->'resources') r(key) where not (tokens?r.key))
     and icetak_engineering.lease_guard(tid,sid,tokens);
   if held is not true and not (p_action='handoff' or (p_action='checkout' and p_args->>'outcome'='blocked')) then
     raise exception 'lease invalid' using errcode='55000'; end if;
   case p_action
   when 'heartbeat' then
     result:=icetak_engineering.lease_change('renew',tid,sid,rid,tokens,coalesce((p_args->>'ttl')::int,300));
     if result->>'ok'<>'true' then raise exception 'expired' using errcode='55000'; end if;
     tr:=icetak_engineering.mutate('heartbeat',tid,rid,sid,ver,'{}');
     result:=result||jsonb_build_object('task',tr);
   when 'checkpoint' then
     tr:=icetak_engineering.mutate('checkpoint',tid,rid,sid,ver,payload);
     result:=jsonb_build_object('task',tr);
   when 'handoff' then
     target:=(p_args->>'target_agent_id')::uuid;
     if target is null or target=a.id or not exists(select from icetak_engineering.agents g where g.id=target and g.owner_uid=a.owner_uid
        and g.revoked_at is null and g.expires_at>clock_timestamp() and 'module:developer-mcp'=any(g.resources)
        and not exists(select from jsonb_array_elements_text(t.detail->'resources') q(v) where not icetak_engineering.permits(g,v))) then
        raise exception 'target unavailable' using errcode='42501'; end if;
     tr:=icetak_engineering.mutate('block',tid,rid,sid,ver,payload||jsonb_build_object('blocker','Owner assignment required for '||target::text));
     result:=jsonb_build_object('task',tr,'assignment','owner_required','assigned',false);
   when 'verify' then
     report:=p_args->'checks';
     if t.status not in ('working','testing') or jsonb_typeof(report) is distinct from 'array' or jsonb_array_length(report) not between 1 and 20
       or exists(select from jsonb_array_elements_text(payload->'files') x(path) where not (t.detail->'resources' ? ('file:'||lower(x.path))))
       or not(payload ?& array['commit_sha','evidence','files','rollback']) or jsonb_array_length(payload->'evidence')<1
       or jsonb_array_length(payload->'files')<1 or exists(select from jsonb_array_elements(report) q(x)
        where jsonb_typeof(x)<>'object' or coalesce(length(btrim(x->>'name')),0) not between 1 and 100
         or (x?'measured_ms')<>(x?'budget_ms') or (x->>'measured_ms')::bigint>(x->>'budget_ms')::bigint
         or x->'passed' is distinct from 'true'::jsonb or coalesce(length(btrim(x->>'evidence')),0) not between 1 and 500)
       then raise exception 'passing tests required' using errcode='22023'; end if;
     tr:=icetak_engineering.mutate('testing',tid,rid,sid,ver,payload);
     result:=jsonb_build_object('task',tr,'evidence_source','agent_report','production_verified',false,'tests',jsonb_array_length(report));
   when 'release','checkout' then
     if p_action='checkout' and p_args->>'outcome'='blocked' then
       tr:=icetak_engineering.mutate('block',tid,rid,sid,ver,payload);
       result:=jsonb_build_object('task',tr);
     else
       select r.request->'payload',(r.result->'task'->>'version')::bigint into proof,check_version from icetak_engineering.agent_receipts r
       where r.agent_id=a.id and r.task_id=tid and r.action='dev_verify' and r.request->>'session_id'=sid::text
         and (r.result->'task'->>'version')::bigint<=ver order by r.created_at desc limit 1;
       if t.status not in ('testing','ready_for_review') or proof is null or proof->>'commit_sha' is distinct from t.detail->>'commit_sha'
        or exists(select from icetak_engineering.events e where e.task_id=tid and e.version>check_version
          and e.action not in ('heartbeat','ready_for_review')) then raise exception 'verification required' using errcode='55000'; end if;
       if p_action='release' then
         if t.status<>'testing' or p_observed->'passed' is distinct from 'true'::jsonb or
            p_observed->>'head' is distinct from proof->>'commit_sha' or p_observed->>'branch' is distinct from t.detail->>'branch'
            or p_observed->>'base_sha' is distinct from coalesce(t.detail->>'current_base_sha',t.detail->>'base_sha')
            or p_observed->>'master' is distinct from t.detail->>'sop_version' or p_observed->>'system' is distinct from t.detail->>'module_version'
            or p_observed->>'sop' is distinct from 'drive' or jsonb_typeof(p_observed->'revisions') is distinct from 'array'
            or not exists(select from icetak_engineering.agent_receipts h where h.task_id=tid and h.agent_id=a.id
              and h.action='dev_checkin' and h.request->>'session_id'=sid::text and h.result->'revisions'=p_observed->'revisions')
            or p_observed->'files' is distinct from proof->'files'
            or exists(select from jsonb_array_elements_text(proof->'files') x(path) where not (t.detail->'resources' ? ('file:'||lower(x.path)))) then
           raise exception 'release checks failed' using errcode='55000'; end if;
         perform pg_advisory_xact_lock(1836934951,4);
         if exists(select from icetak_engineering.releases where state in ('reserved','applying','needs_recovery')) then
           raise exception 'release unresolved' using errcode='55000'; end if;
         tr:=icetak_engineering.mutate('ready_for_review',tid,rid,sid,ver,jsonb_build_object(
           'summary','Independent CI and diff checks passed. Owner release decision pending.',
           'next_action','Revalidate source, runtime and rollback before owner release.',
           'pr_url','https://github.com/wings105/icetak-order-app-bolt/pull/'||(p_args->>'pr')));
         result:=jsonb_build_object('task',tr,'review',p_observed,'authorized',false,'deployed',false,'state','owner_review_required');
       else
         if p_args->>'outcome' is distinct from 'finished' or payload-array['summary','next_action']<>'{}'::jsonb then
          raise exception 'invalid finish' using errcode='22023'; end if;
         tr:=icetak_engineering.mutate('finish',tid,rid,sid,ver,payload||jsonb_build_object('evidence_level','verified','evidence',proof->'evidence'));
         result:=jsonb_build_object('task',tr,'deployment_claimed',false);
       end if;
     end if;
   when 'record_lesson' then
     k:=p_args->>'resource';
     if k is null or not (t.detail->'resources' ? k) or exists(select from unnest(array['problem','cause','prevention','evidence']) x(v)
       where coalesce(length(btrim(p_args->>v)),0) not between 3 and 500) then raise exception 'invalid lesson' using errcode='22023'; end if;
     insert into icetak_engineering.lessons(id,owner_uid,agent_id,task_id,resource,problem,cause,prevention,evidence)
       values(rid,a.owner_uid,a.id,tid,k,p_args->>'problem',p_args->>'cause',p_args->>'prevention',p_args->>'evidence');
     result:=jsonb_build_object('lesson_id',rid,'resource',k,'policy_changed',false);
   when 'roadmap_note' then
     target:=(p_args->>'item_id')::uuid;
     if target is null or not (t.detail->'resources' ? ('module:roadmap/'||target::text)) or
       coalesce(length(btrim(p_args->>'note')),0) not between 3 and 800 then raise exception 'roadmap scope required' using errcode='42501'; end if;
     insert into public.icetak_roadmap_updates(item_id,body,kind,is_public,created_by)
       values(target,'[Developer MCP '||tid::text||'] '||(p_args->>'note'),'note',false,a.owner_uid);
     result:=jsonb_build_object('recorded',true,'public',false,'status_changed',false);
   when 'prepare_change' then
     k:=p_args->>'resource'; action:=p_args->>'operation';
     if k is null or not (t.detail->'resources'?k) or (action in ('branch','commit','pull_request') and t.detail->>'branch' is distinct from 'dev/'||tid::text) or coalesce(p_args->>'digest','') !~ '^[a-f0-9]{64}$' or
        (case action when 'branch' then k<>'api:github' when 'commit' then k not like 'file:%'
         when 'pull_request' then k<>'api:github' when 'migration' then k not like 'db:migration:%'
         when 'edge_deploy' then k not like 'edge:%' when 'worker_deploy' then k not like 'worker:%'
         when 'rollback' then k !~ '^(edge|worker|db|file):' else true end)
       then raise exception 'operation denied' using errcode='42501'; end if;
     result:=jsonb_build_object('request_id',rid,'operation',action,'resource',k,'digest',p_args->>'digest',
       'branch',t.detail->>'branch','base_sha',coalesce(t.detail->>'current_base_sha',t.detail->>'base_sha'),
       'authorized',false,'executed',false,'state','provider_review_required','permission_revision',a.permission_revision);
   end case;
 end if;
 if not (result?'replayed' and result->>'replayed'='true') and result->>'ok' is distinct from 'false' then
    insert into icetak_engineering.agent_receipts(agent_id,request_id,task_id,action,request,result)
     values(a.id,rid,tid,'dev_'||p_action,p_args,result);
 end if;
 perform set_config('request.jwt.claim.sub',coalesce(oldsub,''),true);
 return result;
end $$;

create or replace function icetak_engineering.claim_provider(p_agent uuid,p_request uuid,p_digest text,p_release uuid,p_step text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); receipt icetak_engineering.agent_receipts%rowtype;
 t icetak_engineering.tasks%rowtype; rel icetak_engineering.releases%rowtype;
 a icetak_engineering.agents%rowtype; op text; pending jsonb; k text; confirmed jsonb;
begin
 select * into a from icetak_engineering.agents where id=p_agent and owner_uid=u
   and revoked_at is null and expires_at>clock_timestamp() for share;
 if not found or a.permission_profile='read_only' or not ('module:developer-mcp'=any(a.resources)) then
   raise exception 'inactive or read-only credential' using errcode='42501'; end if;
 select * into receipt from icetak_engineering.agent_receipts where agent_id=p_agent and request_id=p_request and action='dev_prepare_change';
 if not found or receipt.request->>'digest' is distinct from p_digest or
   coalesce((receipt.result->>'permission_revision')::integer,0)<>a.permission_revision
   or not icetak_engineering.permits(a,receipt.request->>'resource')
 then raise exception 'provider request invalid' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(receipt.task_id::text,0));
 select * into t from icetak_engineering.tasks where id=receipt.task_id and owner_uid=u for update;
 if not found or t.session_id::text is distinct from receipt.request->>'session_id'
  or not exists(select from icetak_engineering.agent_tasks b where b.task_id=t.id and b.agent_id=p_agent)
  then raise exception 'stale provider request' using errcode='42501'; end if;
 perform icetak_engineering.check_work(a,t.detail->'resources');
 op:=receipt.request->>'operation'; k:=receipt.request->>'resource';
 if op in ('branch','commit','pull_request') then
  if p_release is not null or p_step is not null or t.status not in ('working','testing')
   or t.version::text is distinct from receipt.request->>'version'
   or not icetak_engineering.lease_guard(t.id,t.session_id,receipt.request->'tokens')
   or t.detail->>'branch' is distinct from 'dev/'||t.id::text then
    raise exception 'isolated provider branch and live leases required' using errcode='55000'; end if;
 elsif op in ('migration','edge_deploy','worker_deploy') then
  -- A separate owner release task holds the production fence, never the agent.
  perform pg_advisory_xact_lock(1836934951,3);
  perform pg_advisory_xact_lock(1836934951,4);
  select * into rel from icetak_engineering.releases where id=p_release and actor_uid=u for update;
  pending:=rel.detail->'pending';
  if rel.id is null or rel.state<>'applying' or p_step is null or pending->>'id' is distinct from p_step
    or pending->>'target' is distinct from k or pending->>'digest' is distinct from p_digest
    or pending->>'kind' is distinct from replace(op,'_deploy','')
    or not exists(select from icetak_engineering.resource_leases l join icetak_engineering.release_events e
      on e.release_id=rel.id and e.version=rel.version and e.request->>'action'='authorize_step'
      where l.resource_key='release:production' and l.task_id=rel.task_id and l.session_id=rel.session_id
       and l.fence::text=e.request->'tokens'->>'release:production' and l.expires_at>clock_timestamp())
    then raise exception 'owner release step required' using errcode='55000'; end if;
  select r.result->'review' into confirmed from icetak_engineering.agent_receipts r
   where r.agent_id=p_agent and r.task_id=t.id and r.action='dev_release' and r.request->>'session_id'=t.session_id::text
    and r.created_at>=receipt.created_at and r.created_at>clock_timestamp()-interval '30 minutes'
   order by r.created_at desc limit 1;
  if t.status not in ('ready_for_review','finished') or confirmed is null or confirmed->>'head' is distinct from t.detail->>'commit_sha'
   or confirmed->>'pr' is distinct from rel.plan->>'pr' or confirmed->>'base_sha' is distinct from rel.plan->>'base_sha'
   or confirmed->>'head' is distinct from rel.plan->>'reviewed_head'
   or rel.detail->>'last_sha' is distinct from rel.plan->>'target_sha'
   then raise exception 'reviewed source and completed merge required' using errcode='55000'; end if;
 else
  raise exception 'rollback uses owner recovery workflow' using errcode='42501';
 end if;
 insert into icetak_engineering.provider_consumptions(agent_id,request_id,actor_uid,release_id,step_id)
 values (p_agent,p_request,u,p_release,p_step);
 return jsonb_build_object('claimed',true,'operation',op,'resource',k,'digest',p_digest,
   'task_id',t.id,'branch',t.detail->>'branch','base_sha',coalesce(t.detail->>'current_base_sha',t.detail->>'base_sha'),
   'release_id',p_release,'step_id',p_step,'target_sha',rel.plan->>'target_sha');
end $$;

create or replace function icetak_engineering.manager_context()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); agents jsonb; tasks jsonb; locks jsonb; counts jsonb; nowv timestamptz:=statement_timestamp();
begin
 select coalesce(jsonb_agg(to_jsonb(q) order by q.label,q.id),'[]') into agents from (
  select a.id,a.label,a.resources,a.permission_profile,a.permission_revision,a.expires_at,a.revoked_at,
    (a.revoked_at is null and a.expires_at>nowv) as enabled,
    exists(select 1 from icetak_engineering.agent_tasks b join icetak_engineering.tasks t on t.id=b.task_id where b.agent_id=a.id and t.status in ('working','testing','ready_for_review','releasing')) as busy
  from icetak_engineering.agents a where a.owner_uid=u order by a.label,a.id limit 100) q;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc,q.id),'[]') into tasks from (
  select t.id,t.agent,t.status,t.version,t.detail->>'title' as title,t.detail->>'branch' as branch,t.detail->'resources' as resources,
    t.detail->>'next_action' as next_action,t.blocker,t.updated_at,b.agent_id
  from icetak_engineering.tasks t left join icetak_engineering.agent_tasks b on b.task_id=t.id
  where t.owner_uid=u and t.status in ('blocked','interrupted') order by t.updated_at desc,t.id limit 100) q;
 -- Global lock keys only; no unrelated task details are exposed.
 select coalesce(jsonb_agg(q.resource_key order by q.resource_key),'[]') into locks from (
  select resource_key from icetak_engineering.resource_leases where expires_at>nowv order by resource_key limit 1000) q;
 counts:=jsonb_build_object('agents',(select count(*) from icetak_engineering.agents where owner_uid=u),
 'stopped',(select count(*) from icetak_engineering.tasks where owner_uid=u and status in ('blocked','interrupted')),
 'locks',(select count(*) from icetak_engineering.resource_leases where expires_at>nowv));
 return jsonb_build_object('scope_edit_version',2,'scope_requests',(
   select coalesce(jsonb_agg(q order by q.created_at),'[]') from (
     select r.agent_id,r.request_id,r.revision,r.requested,r.reason,r.created_at
     from icetak_engineering.scope_requests r join icetak_engineering.agents a on a.id=r.agent_id
     where a.owner_uid=u and r.revision=a.permission_revision and not exists(
       select from icetak_engineering.scope_events e where e.agent_id=a.id and e.request_id=r.request_id)
     order by r.created_at limit 100) q),
   'agents',agents,'stopped_tasks',tasks,'locked_resources',locks,'counts',counts,
 'complete',((counts->>'agents')::bigint<=100 and (counts->>'stopped')::bigint<=100 and (counts->>'locks')::bigint<=1000),
 'server_time',nowv,'dispatch_available',false,'provider_enforcement',false);
end $$;

commit;
