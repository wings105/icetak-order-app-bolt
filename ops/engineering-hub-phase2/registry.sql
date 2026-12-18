-- Phase 2 candidate, manually promoted only after isolated tests and release review.
-- No existing application objects or customer rows are changed.
begin;
create schema icetak_engineering;
revoke all on schema icetak_engineering from public, anon, authenticated, service_role;
grant usage on schema icetak_engineering to authenticated;

create table icetak_engineering.tasks (
  id uuid primary key,
  owner_uid uuid not null,
  session_id uuid not null,
  agent text not null check (length(agent) between 1 and 120),
  status text not null check (status in ('working','testing','ready_for_review','releasing','blocked','interrupted','finished')),
  version bigint not null default 1 check (version > 0),
  evidence_level text not null default 'attempted' check (evidence_level in ('attempted','verified','production')),
  detail jsonb not null check (jsonb_typeof(detail)='object' and octet_length(detail::text)<=32768),
  blocker text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  last_heartbeat_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  check ((status='finished')=(finished_at is not null)),
  check ((status='blocked')=(blocker is not null))
);
create index engineering_tasks_status_time on icetak_engineering.tasks(status,updated_at desc,id);
create table icetak_engineering.events (
  task_id uuid not null references icetak_engineering.tasks(id) on delete restrict,
  version bigint not null check (version > 0),
  request_id uuid not null,
  actor_uid uuid not null,
  session_id uuid not null,
  action text not null check(action in ('start','checkpoint','heartbeat','block','interrupt','resume','testing','ready_for_review','releasing','finish')),
  request jsonb not null,
  snapshot jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(task_id,version), unique(task_id,request_id)
);
alter table icetak_engineering.tasks enable row level security;
alter table icetak_engineering.events enable row level security;
revoke all on all tables in schema icetak_engineering from public, anon, authenticated, service_role;
-- No table policies/grants for clients: audited RPCs are the sole application path.
-- A privileged database administrator can always alter/drop database objects.
create function icetak_engineering.immutable_event() returns trigger
language plpgsql set search_path='' as $$
begin raise exception 'engineering history is append-only' using errcode='55000'; end;
$$;
revoke all on function icetak_engineering.immutable_event() from public,anon,authenticated,service_role;
create trigger engineering_event_no_rewrite before update or delete on icetak_engineering.events
for each row execute function icetak_engineering.immutable_event();
create trigger engineering_event_no_truncate before truncate on icetak_engineering.events
for each statement execute function icetak_engineering.immutable_event();

-- Reuse live, database-backed active owner ACL; never trust a client-provided role/agent label.
create function icetak_engineering.require_owner() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
  if u is null or not coalesce(icetak_private.roadmap_owner(),false) then
    raise exception 'engineering owner access required' using errcode='42501';
  end if;
  return u;
end; $$;
revoke all on function icetak_engineering.require_owner() from public,anon,authenticated,service_role;

create function icetak_engineering.validate_payload(p jsonb) returns void
language plpgsql set search_path='' as $$
declare k text; v jsonb; x jsonb;
begin
  if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>24576 then
    raise exception 'invalid or oversized engineering payload' using errcode='22023';
  end if;
  for k,v in select key,value from jsonb_each(p) loop
    if k in ('resources','files','evidence','rule_ids') then
      if jsonb_typeof(v)<>'array' or jsonb_array_length(v)>100 then
        raise exception 'invalid list field: %',k using errcode='22023';
      end if;
      for x in select value from jsonb_array_elements(v) loop
        if jsonb_typeof(x)<>'string' or length(btrim(x#>>'{}')) not between 1 and 1000 then
          raise exception 'invalid list item: %',k using errcode='22023';
        end if;
      end loop;
    elsif k in ('title','objective','agent','module','branch','base_sha','current_base_sha','sop_version','module_version','sop_checked_at','summary','next_action','blocker','pr_url','commit_sha','rollback','release_ref','evidence_level') then
      if jsonb_typeof(v)<>'string' or length(btrim(v#>>'{}')) not between 1 and 2000 then
        raise exception 'invalid text field: %',k using errcode='22023';
      end if;
    else raise exception 'unknown engineering payload field: %',k using errcode='22023';
    end if;
  end loop;
  if p ? 'agent' and length(p->>'agent')>120 then raise exception 'agent too long' using errcode='22023'; end if;
  if (p ? 'base_sha' and (p->>'base_sha') !~ '^[0-9a-f]{40}$') or
     (p ? 'current_base_sha' and (p->>'current_base_sha') !~ '^[0-9a-f]{40}$') or
     (p ? 'commit_sha' and (p->>'commit_sha') !~ '^[0-9a-f]{40}$') then
    raise exception 'full commit SHA required' using errcode='22023';
  end if;
  if p ? 'branch' and (p->>'branch' in ('main','production') or (p->>'branch') !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$') then
    raise exception 'isolated branch required' using errcode='22023';
  end if;
  if p ? 'sop_checked_at' then
    if (p->>'sop_checked_at') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
      or (p->>'sop_checked_at')::timestamptz > clock_timestamp()+interval '5 minutes' then
      raise exception 'invalid SOP read timestamp' using errcode='22023';
    end if;
  end if;
  if p ? 'evidence_level' and p->>'evidence_level' not in ('attempted','verified','production') then
    raise exception 'invalid evidence level' using errcode='22023';
  end if;
end; $$;
revoke all on function icetak_engineering.validate_payload(jsonb) from public,anon,authenticated,service_role;

create function icetak_engineering.mutate(p_action text,p_task_id uuid,p_request_id uuid,p_session_id uuid,p_expected_version bigint,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid:=icetak_engineering.require_owner();
  t icetak_engineering.tasks%rowtype;
  e icetak_engineering.events%rowtype;
  req jsonb; snap jsonb; new_status text; level text;
begin
  if p_task_id is null or p_request_id is null or p_session_id is null or p_expected_version is null
     or p_expected_version<0 or p_action is null or p_action not in ('start','checkpoint','heartbeat','block','interrupt','resume','testing','ready_for_review','releasing','finish') then
    raise exception 'invalid engineering request' using errcode='22023';
  end if;
  perform icetak_engineering.validate_payload(p_payload);
  req:=jsonb_build_object('expected_version',p_expected_version,'payload',p_payload);
  -- Per-task transaction lock covers concurrent creation and retry; not a cross-resource lease.
  perform pg_advisory_xact_lock(hashtextextended(p_task_id::text,0));
  select * into e from icetak_engineering.events where task_id=p_task_id and request_id=p_request_id;
  if found then
    if e.actor_uid<>u or e.session_id<>p_session_id or e.action<>p_action or e.request<>req then
      raise exception 'idempotency key reused with different request' using errcode='22023';
    end if;
    return e.snapshot;
  end if;
  select * into t from icetak_engineering.tasks where id=p_task_id for update;
  if p_action='start' then
    if found or p_expected_version<>0 then raise exception 'task already exists or invalid start version' using errcode='40001'; end if;
    if not (p_payload ?& array['title','objective','agent','module','branch','base_sha','resources','sop_version','module_version','rule_ids','sop_checked_at','next_action'])
       or jsonb_array_length(p_payload->'resources')=0 or not (p_payload->'rule_ids' ? 'KB-ENG-001')
       or not (p_payload->'rule_ids' ? 'KB-GOV-001') or p_payload ? 'blocker'
       or coalesce(p_payload->>'evidence_level','attempted')<>'attempted' then
       raise exception 'complete SOP, scope and baseline receipt required' using errcode='22023';
    end if;
    insert into icetak_engineering.tasks(id,owner_uid,session_id,agent,status,detail)
      values(p_task_id,u,p_session_id,p_payload->>'agent','working',p_payload-'agent'-'evidence_level')
      returning * into t;
  else
    if not found then raise exception 'task not found' using errcode='P0002'; end if;
    if t.version<>p_expected_version then raise exception 'stale task version; reread checkpoint' using errcode='40001'; end if;
    if t.status='finished' then raise exception 'finished task is immutable' using errcode='55000'; end if;
    if p_payload ?| array['title','objective','base_sha'] then raise exception 'original task baseline is immutable' using errcode='22023'; end if;
    if p_action='resume' then
      if t.status not in ('blocked','interrupted') or p_session_id=t.session_id or not (p_payload ?& array['agent','current_base_sha','sop_version','module_version','sop_checked_at','rule_ids','next_action'])
        or not (p_payload->'rule_ids' ? 'KB-ENG-001') or not (p_payload->'rule_ids' ? 'KB-GOV-001') then
        raise exception 'resume requires stopped task, new session and fresh preflight' using errcode='55000';
      end if;
      new_status:='working';
    else
      if p_session_id<>t.session_id then raise exception 'stale task session' using errcode='42501'; end if;
      if t.status in ('blocked','interrupted') then raise exception 'resume required' using errcode='55000'; end if;
      if p_payload ? 'agent' then raise exception 'agent can change only on resume' using errcode='22023'; end if;
      new_status:=case p_action when 'block' then 'blocked' when 'interrupt' then 'interrupted' when 'finish' then 'finished'
       when 'testing' then 'testing' when 'ready_for_review' then 'ready_for_review' when 'releasing' then 'releasing' else t.status end;
      if (p_action='testing' and t.status not in ('working','testing')) or
         (p_action='ready_for_review' and t.status<>'testing') or
         (p_action='releasing' and t.status<>'ready_for_review') or
         (p_action='finish' and t.status not in ('testing','ready_for_review','releasing')) then
        raise exception 'invalid workflow transition' using errcode='55000';
      end if;
    end if;
    if p_action='heartbeat' and p_payload<>'{}'::jsonb then raise exception 'heartbeat payload must be empty' using errcode='22023'; end if;
    if p_action in ('checkpoint','block','interrupt','testing','ready_for_review','releasing','finish') and not (p_payload ?& array['summary','next_action']) then
      raise exception 'summary and next action required' using errcode='22023';
    end if;
    if (p_action='block') <> (p_payload ? 'blocker') then raise exception 'blocker required only for block' using errcode='22023'; end if;
    level:=coalesce(p_payload->>'evidence_level',t.evidence_level);
    if p_action in ('resume','block','interrupt') then level:='attempted'; end if;
    if p_payload ? 'evidence_level' and p_payload->>'evidence_level' in ('verified','production') and
       (not (p_payload ? 'evidence') or jsonb_array_length(p_payload->'evidence')=0) then
      raise exception 'reported verification needs evidence' using errcode='22023';
    end if;
    if p_action='finish' and (not (p_payload ?& array['evidence_level','evidence']) or level='attempted' or jsonb_array_length(p_payload->'evidence')=0) then
      raise exception 'finish requires explicit reported verification evidence' using errcode='22023';
    end if;
    update icetak_engineering.tasks set
      session_id=p_session_id, agent=coalesce(p_payload->>'agent',t.agent), status=new_status, version=t.version+1,
      evidence_level=level, detail=t.detail||(p_payload-'agent'-'blocker'-'evidence_level'),
      blocker=case when p_action='block' then p_payload->>'blocker' else null end,
      updated_at=clock_timestamp(),last_heartbeat_at=clock_timestamp(),
      finished_at=case when p_action='finish' then clock_timestamp() else null end
    where id=p_task_id returning * into t;
  end if;
  snap:=to_jsonb(t);
  insert into icetak_engineering.events(task_id,version,request_id,actor_uid,session_id,action,request,snapshot)
    values(t.id,t.version,p_request_id,u,p_session_id,p_action,req,snap);
  return snap;
end; $$;
revoke all on function icetak_engineering.mutate(text,uuid,uuid,uuid,bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.mutate(text,uuid,uuid,uuid,bigint,jsonb) to authenticated;

create function icetak_engineering.read_registry(p_task_id uuid,p_status text,p_after_version bigint,p_limit integer,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); result jsonb; item jsonb;
begin
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 10000
     or p_after_version is null or p_after_version<0 or
     (p_status is not null and p_status not in ('working','testing','ready_for_review','releasing','blocked','interrupted','finished')) then
    raise exception 'invalid pagination or status' using errcode='22023';
  end if;
  if p_task_id is null then
    select coalesce(jsonb_agg(to_jsonb(s) order by s.updated_at desc,s.id),'[]'::jsonb) into result
    from (select * from icetak_engineering.tasks where p_status is null or status=p_status
          order by updated_at desc,id limit p_limit offset p_offset) s;
    return jsonb_build_object('tasks',result,'limit',p_limit,'offset',p_offset);
  end if;
  select to_jsonb(t) into item from icetak_engineering.tasks t where id=p_task_id;
  if item is null then raise exception 'task not found' using errcode='P0002'; end if;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.version),'[]'::jsonb) into result
  from (select * from icetak_engineering.events where task_id=p_task_id and version>p_after_version
        order by version limit p_limit) s;
  return jsonb_build_object('task',item,'events',result,'limit',p_limit);
end; $$;
revoke all on function icetak_engineering.read_registry(uuid,text,bigint,integer,integer) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.read_registry(uuid,text,bigint,integer,integer) to authenticated;

-- Public invoker wrappers expose only bounded operations, never arbitrary SQL.
create function public.icetak_engineering_mutate(p_action text,p_task_id uuid,p_request_id uuid,p_session_id uuid,p_expected_version bigint,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
select icetak_engineering.mutate(p_action,p_task_id,p_request_id,p_session_id,p_expected_version,p_payload);
$$;
create function public.icetak_engineering_read(p_task_id uuid default null,p_status text default null,p_after_version bigint default 0,p_limit integer default 50,p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
select icetak_engineering.read_registry(p_task_id,p_status,p_after_version,p_limit,p_offset);
$$;
revoke all on function public.icetak_engineering_mutate(text,uuid,uuid,uuid,bigint,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.icetak_engineering_read(uuid,text,bigint,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_mutate(text,uuid,uuid,uuid,bigint,jsonb) to authenticated;
grant execute on function public.icetak_engineering_read(uuid,text,bigint,integer,integer) to authenticated;
commit;
