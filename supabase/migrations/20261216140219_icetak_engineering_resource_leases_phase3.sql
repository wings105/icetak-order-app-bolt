-- Phase 3 candidate: additive private coordination; not yet a deployment gate.
begin;
create sequence icetak_engineering.fence_seq as bigint;
create table icetak_engineering.resource_leases (
 resource_key text primary key,
 task_id uuid not null references icetak_engineering.tasks(id) on delete restrict,
 session_id uuid not null,
 fence bigint not null unique check(fence>0),
 expires_at timestamptz not null,
 updated_at timestamptz not null default clock_timestamp()
);
create index engineering_lease_task on icetak_engineering.resource_leases(task_id);
create table icetak_engineering.lease_events (
 task_id uuid not null references icetak_engineering.tasks(id) on delete restrict,
 request_id uuid not null,
 actor_uid uuid not null,
 session_id uuid not null,
 action text not null check(action in ('claim','renew','release')),
 request jsonb not null,
 result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(task_id,request_id)
);
alter table icetak_engineering.resource_leases enable row level security;
alter table icetak_engineering.lease_events enable row level security;
revoke all on icetak_engineering.resource_leases,icetak_engineering.lease_events from public,anon,authenticated,service_role;
revoke all on sequence icetak_engineering.fence_seq from public,anon,authenticated,service_role;
create trigger engineering_lease_history_immutable before update or delete on icetak_engineering.lease_events for each row execute function icetak_engineering.immutable_event();
create trigger engineering_lease_history_no_truncate before truncate on icetak_engineering.lease_events for each statement execute function icetak_engineering.immutable_event();

create function icetak_engineering.resource_key(p_key text) returns text
language plpgsql immutable set search_path='' as $$
declare k text:=lower(btrim(p_key));
begin
 if k is null or length(k)>240 or k !~ '^(module|file|api|db|edge|worker|job|release):[a-z0-9][a-z0-9._/:-]*$'
 or k ~ '(^|/)\.\.?(/|$)' or k ~ '//' then raise exception 'invalid resource key' using errcode='22023'; end if;
 return k;
end $$;
revoke all on function icetak_engineering.resource_key(text) from public,anon,authenticated,service_role;

-- All lease mutations take the same short global lock AFTER the existing task lock.
-- The lock serializes only coordination transactions, not coding/testing work.
create function icetak_engineering.lease_change(p_action text,p_task_id uuid,p_session_id uuid,p_request_id uuid,p_resources jsonb,p_ttl integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=icetak_engineering.require_owner(); t icetak_engineering.tasks%rowtype;
 e icetak_engineering.lease_events%rowtype; keys text[]; k text; x jsonb; token bigint;
 req jsonb; outv jsonb; blockers jsonb:='[]'; leases jsonb:='{}'; nowv timestamptz;
 l icetak_engineering.resource_leases%rowtype;
begin
 if p_action is null or p_action not in ('claim','renew','release') or p_task_id is null or p_session_id is null or p_request_id is null
 or p_resources is null or jsonb_typeof(p_resources)<>'object' or octet_length(p_resources::text)>24000
 or p_ttl is null or p_ttl not between 30 and 900 then raise exception 'invalid lease request' using errcode='22023'; end if;
 select array_agg(icetak_engineering.resource_key(key) order by icetak_engineering.resource_key(key)) into keys from jsonb_object_keys(p_resources) as q(key);
 if coalesce(cardinality(keys),0) not between 1 and 50 or cardinality(keys)<>(select count(distinct z) from unnest(keys) z) then raise exception 'invalid or duplicate resource set' using errcode='22023'; end if;
 for k,x in select key,value from jsonb_each(p_resources) loop
   if k<>icetak_engineering.resource_key(k) then raise exception 'canonical resource keys required' using errcode='22023'; end if;
   if p_action='claim' then
     if x<>'null'::jsonb then raise exception 'claim values must be null' using errcode='22023'; end if;
   else
     if jsonb_typeof(x)<>'string' or x#>>'{}' !~ '^[1-9][0-9]{0,18}$' then raise exception 'fence token must be positive decimal string' using errcode='22023'; end if;
     token:=(x#>>'{}')::bigint;
   end if;
 end loop;
 req:=jsonb_build_object('resources',p_resources,'ttl',p_ttl);
 perform pg_advisory_xact_lock(hashtextextended(p_task_id::text,0));
 select * into t from icetak_engineering.tasks where id=p_task_id;
 if not found then raise exception 'task not found' using errcode='P0002'; end if;
 if t.session_id<>p_session_id or t.status not in ('working','testing','ready_for_review','releasing') then raise exception 'inactive or stale task session' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(1836934951,3);
 select * into e from icetak_engineering.lease_events where task_id=p_task_id and request_id=p_request_id;
 if found then
   if e.actor_uid<>u or e.session_id<>p_session_id or e.action<>p_action or e.request<>req then raise exception 'lease idempotency mismatch' using errcode='22023'; end if;
   return e.result||jsonb_build_object('replayed',true);
 end if;
 nowv:=clock_timestamp();
 foreach k in array keys loop
   if not exists(select 1 from jsonb_array_elements_text(t.detail->'resources') as r(v) where lower(btrim(v))=k) then raise exception 'resource not declared by task: %',k using errcode='22023'; end if;
   select * into l from icetak_engineering.resource_leases where resource_key=k;
   if p_action='claim' then
     if found and l.expires_at>nowv and (l.task_id<>p_task_id or l.session_id<>p_session_id) then
       blockers:=blockers||jsonb_build_array(jsonb_build_object('resource',k,'task_id',l.task_id,'expires_at',l.expires_at,'reason','active_other_lease'));
     end if;
   else
     if not found or l.task_id<>p_task_id or l.session_id<>p_session_id or l.expires_at<=nowv or l.fence<>(p_resources->>k)::bigint then
       blockers:=blockers||jsonb_build_array(jsonb_build_object('resource',k,'reason','missing_expired_or_stale_fence'));
     end if;
   end if;
 end loop;
 if jsonb_array_length(blockers)>0 then
   outv:=jsonb_build_object('ok',false,'conflicts',blockers,'leases','{}'::jsonb,'replayed',false);
 else
   foreach k in array keys loop
     if p_action='claim' then
       select * into l from icetak_engineering.resource_leases where resource_key=k;
       -- Existing active claim by same session retains token; expired/released/taken-over claim gets new token.
       if found and l.expires_at>nowv and l.task_id=p_task_id and l.session_id=p_session_id then
         token:=l.fence;
       else token:=nextval('icetak_engineering.fence_seq'::regclass); end if;
       insert into icetak_engineering.resource_leases(resource_key,task_id,session_id,fence,expires_at,updated_at)
       values(k,p_task_id,p_session_id,token,nowv+make_interval(secs=>p_ttl),nowv)
       on conflict(resource_key) do update set task_id=excluded.task_id,session_id=excluded.session_id,fence=excluded.fence,expires_at=excluded.expires_at,updated_at=excluded.updated_at;
     elsif p_action='renew' then
       token:=(p_resources->>k)::bigint;
       update icetak_engineering.resource_leases set expires_at=nowv+make_interval(secs=>p_ttl),updated_at=nowv where resource_key=k;
     else
       token:=(p_resources->>k)::bigint;
       delete from icetak_engineering.resource_leases where resource_key=k;
     end if;
     if p_action<>'release' then leases:=leases||jsonb_build_object(k,jsonb_build_object('fence',token::text,'expires_at',nowv+make_interval(secs=>p_ttl))); end if;
   end loop;
   outv:=jsonb_build_object('ok',true,'conflicts','[]'::jsonb,'leases',leases,'replayed',false);
 end if;
 insert into icetak_engineering.lease_events(task_id,request_id,actor_uid,session_id,action,request,result) values(p_task_id,p_request_id,u,p_session_id,p_action,req,outv);
 return outv;
end $$;
revoke all on function icetak_engineering.lease_change(text,uuid,uuid,uuid,jsonb,integer) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.lease_change(text,uuid,uuid,uuid,jsonb,integer) to authenticated;

-- Fencing check must be called by the protected consumer in the same transaction as its write.
-- A read/check by itself cannot fence GitHub or external deployments.
create function icetak_engineering.lease_guard(p_task_id uuid,p_session_id uuid,p_tokens jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=icetak_engineering.require_owner(); t icetak_engineering.tasks%rowtype; k text; x jsonb; nowv timestamptz;
begin
 if p_task_id is null or p_session_id is null or p_tokens is null or jsonb_typeof(p_tokens)<>'object' or p_tokens='{}' or octet_length(p_tokens::text)>24000 then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_task_id::text,0));
 select * into t from icetak_engineering.tasks where id=p_task_id;
 if not found or t.session_id<>p_session_id or t.status not in ('working','testing','ready_for_review','releasing') then return false; end if;
 perform pg_advisory_xact_lock(1836934951,3);
 nowv:=clock_timestamp();
 for k,x in select key,value from jsonb_each(p_tokens) loop
   if k<>icetak_engineering.resource_key(k) or jsonb_typeof(x)<>'string' or x#>>'{}' !~ '^[1-9][0-9]{0,18}$' then return false; end if;
   if not exists(select 1 from icetak_engineering.resource_leases l where l.resource_key=k and l.task_id=p_task_id and l.session_id=p_session_id and l.fence::text=x#>>'{}' and l.expires_at>nowv) then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function icetak_engineering.lease_guard(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function icetak_engineering.lease_guard(uuid,uuid,jsonb) to authenticated;

-- Stop, handoff or changed declared resource set invalidates old claims atomically.
create function icetak_engineering.release_on_task_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.session_id<>old.session_id or new.status in ('blocked','interrupted','finished') or new.detail->'resources' is distinct from old.detail->'resources' then
   perform pg_advisory_xact_lock(1836934951,3);
   delete from icetak_engineering.resource_leases where task_id=old.id;
 end if;
 return new;
end $$;
revoke all on function icetak_engineering.release_on_task_change() from public,anon,authenticated,service_role;
create trigger engineering_release_on_task_change after update on icetak_engineering.tasks for each row execute function icetak_engineering.release_on_task_change();

create function public.icetak_engineering_lease(p_action text,p_task_id uuid,p_session_id uuid,p_request_id uuid,p_resources jsonb,p_ttl integer default 300)
returns jsonb language sql security invoker set search_path='' as $$
select icetak_engineering.lease_change(p_action,p_task_id,p_session_id,p_request_id,p_resources,p_ttl);
$$;
create function public.icetak_engineering_lease_guard(p_task_id uuid,p_session_id uuid,p_tokens jsonb)
returns boolean language sql security invoker set search_path='' as $$
select icetak_engineering.lease_guard(p_task_id,p_session_id,p_tokens);
$$;
revoke all on function public.icetak_engineering_lease(text,uuid,uuid,uuid,jsonb,integer) from public,anon,authenticated,service_role;
revoke all on function public.icetak_engineering_lease_guard(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.icetak_engineering_lease(text,uuid,uuid,uuid,jsonb,integer) to authenticated;
grant execute on function public.icetak_engineering_lease_guard(uuid,uuid,jsonb) to authenticated;
commit;
