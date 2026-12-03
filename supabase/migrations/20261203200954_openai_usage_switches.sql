-- One master guard; existing native acrylic setting remains authoritative for its module.
alter table openai_control.modules add column enabled boolean not null default true;
alter table openai_control.modules add column control_version integer not null default 0;
create table openai_control.settings(singleton boolean primary key default true check(singleton),enabled boolean not null default true,version integer not null default 0,updated_at timestamptz not null default now(),updated_by text not null default 'system:initial');
insert into openai_control.settings(singleton) values(true);
create table openai_control.control_events(id uuid primary key,target text not null,enabled boolean not null,previous_enabled boolean not null,actor text not null,request jsonb not null,result jsonb not null,created_at timestamptz not null default now());
alter table openai_control.settings enable row level security;
alter table openai_control.control_events enable row level security;
grant all on openai_control.settings,openai_control.control_events to service_role;
grant select on openai_control.settings,openai_control.control_events to authenticated;
create policy admin_read on openai_control.settings for select to authenticated using((select openai_control.can_manage()));
create policy admin_read on openai_control.control_events for select to authenticated using((select openai_control.can_manage()));

create function openai_control.module_state(p_id text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('enabled',v.enabled,'control_version',m.control_version,'ready',v.ready,'effective_enabled',s.enabled and v.enabled and v.ready)
 from openai_control.modules m cross join openai_control.settings s
 cross join lateral(select case when m.id='acrylic-auto-image' then coalesce((select enabled from acrylic_auto.settings where singleton),false) else m.enabled end enabled,case when m.id='acrylic-auto-image' then coalesce((select ready from acrylic_auto.settings where singleton),false) else true end ready)v
 where m.id=p_id and s.singleton;
$$;
revoke all on function openai_control.module_state(text) from public,anon,authenticated;
grant execute on function openai_control.module_state(text) to service_role;

create function public.icetak_openai_access(p_module_id text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('allowed',coalesce((v.state->>'effective_enabled')::boolean,false),'reason',case when v.state is null then 'OPENAI_MODULE_UNKNOWN' when not s.enabled then 'OPENAI_MASTER_OFF' when v.state->>'enabled'='false' then 'OPENAI_MODULE_OFF' when v.state->>'ready'='false' then 'OPENAI_NOT_READY' else 'ALLOWED' end)
 from openai_control.settings s cross join lateral(select openai_control.module_state(p_module_id) state)v where s.singleton;
$$;
revoke all on function public.icetak_openai_access(text) from public,anon,authenticated;
grant execute on function public.icetak_openai_access(text) to service_role;

create function openai_control.toggle(p_actor text,p_data jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid:=(p_data->>'request_id')::uuid; v_target text:=p_data->>'module_id'; v_enabled boolean; v_current boolean; v_version integer; v_expected integer; v_previous openai_control.control_events; v_result jsonb; v_ready boolean;
begin
 if v_id is null or v_target is null or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or jsonb_typeof(p_data->'expected_enabled') is distinct from 'boolean' or jsonb_typeof(p_data->'expected_version') is distinct from 'number' then raise exception 'INVALID_CONTROL';end if;
 v_enabled:=(p_data->>'enabled')::boolean;v_expected:=(p_data->>'expected_version')::integer;
 if v_expected<0 then raise exception 'INVALID_CONTROL_VERSION';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_id::text,0));
 select * into v_previous from openai_control.control_events where id=v_id;
 if found then
  if v_previous.actor<>p_actor or v_previous.request<>p_data then raise exception 'REQUEST_CONFLICT';end if;
  return v_previous.result||'{"duplicate":true}'::jsonb;
 end if;
 if v_target='__global__' then
  select enabled,version into strict v_current,v_version from openai_control.settings where singleton for update;
 else
  select enabled,control_version into v_current,v_version from openai_control.modules where id=v_target for update;
  if not found then raise exception 'UNKNOWN_MODULE';end if;
  if v_target='acrylic-auto-image' then
   select enabled,ready into strict v_current,v_ready from acrylic_auto.settings where singleton for update;
   if v_enabled and not v_ready then raise exception 'INSTALLATION_NOT_READY';end if;
  end if;
 end if;
 if v_version<>v_expected or v_current is distinct from (p_data->>'expected_enabled')::boolean then raise exception 'CONTROL_CHANGED: Muat semula status dahulu' using errcode='40001';end if;
 if v_current is distinct from v_enabled then
  if v_target='__global__' then
   update openai_control.settings set enabled=v_enabled,version=version+1,updated_at=now(),updated_by=p_actor where singleton;
  else
   update openai_control.modules set enabled=v_enabled,control_version=control_version+1,updated_at=now() where id=v_target;
   if v_target='acrylic-auto-image' then update acrylic_auto.settings set enabled=v_enabled,updated_at=now(),updated_by=auth.uid() where singleton;end if;
  end if;
 end if;
 v_result:=jsonb_build_object('ok',true,'changed',v_current is distinct from v_enabled,'controls',(select to_jsonb(s)-'singleton' from openai_control.settings s where singleton),'module',case when v_target='__global__' then null else openai_control.module_state(v_target) end);
 insert into openai_control.control_events(id,target,enabled,previous_enabled,actor,request,result) values(v_id,v_target,v_enabled,v_current,p_actor,p_data,v_result);
 return v_result;
end $$;
revoke all on function openai_control.toggle(text,jsonb) from public,anon,authenticated;
grant execute on function openai_control.toggle(text,jsonb) to service_role;

-- Keep the existing admin authorization, credit, prompt and paging contracts intact.
do $patch$
declare d text;
begin
 d:=pg_get_functiondef('public.icetak_openai_admin(text,jsonb)'::regprocedure);
 if position('if p_action in (''credit'',''note'',''rate'')' in d)=0 or position('to_jsonb(m)||jsonb_build_object' in d)=0 then raise exception 'ADMIN_BASELINE_CHANGED';end if;
 d:=replace(d,'if p_action in (''credit'',''note'',''rate'')','if p_action=''toggle'' then return openai_control.toggle(v_actor,p_data);end if; if p_action in (''credit'',''note'',''rate'')');
 d:=replace(d,'''server_time'',now(),''from'',v_from,''can_manage'',true,','''server_time'',now(),''from'',v_from,''can_manage'',true,''controls'',(select to_jsonb(s)-''singleton'' from openai_control.settings s where singleton),''control_events'',coalesce((select jsonb_agg(to_jsonb(x)-''request''-''result'') from(select * from openai_control.control_events order by created_at desc limit 30)x),''[]''::jsonb),');
 d:=replace(d,'to_jsonb(m)||jsonb_build_object','to_jsonb(m)||openai_control.module_state(m.id)||jsonb_build_object');
 execute d;
 d:=pg_get_functiondef('public.icetak_acrylic_auto_settings(boolean)'::regprocedure);
 if position('''enabled'',s.enabled' in d)=0 then raise exception 'ACRYLIC_BASELINE_CHANGED';end if;
 d:=replace(d,'''enabled'',s.enabled','''enabled'',s.enabled,''openai_allowed'',(public.icetak_openai_access(''acrylic-auto-image'')->>''allowed'')::boolean,''openai_master_enabled'',(select enabled from openai_control.settings where singleton)');
 execute d;
end $patch$;
