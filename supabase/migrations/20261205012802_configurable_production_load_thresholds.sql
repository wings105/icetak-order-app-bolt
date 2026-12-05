
-- Count-based workload thresholds. Preserve the old capacity key for old clients,
-- but it no longer participates in scheduling decisions.
create or replace function public.icetak_smart_load_status()
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare cfg jsonb; snap jsonb; chosen text; stale boolean; n integer; normal_below integer; busy_max integer; reason text;
begin
 select setting_value::jsonb into cfg from private_runtime_settings where setting_key='acrylic_scheduling_config';
 select setting_value::jsonb into snap from private_runtime_settings where setting_key='acrylic_scheduling_snapshot';
 cfg:='{"mode":"auto","capacity":30,"manual_load":"normal","normal_below":40,"busy_max":70,"fallback_load":"busy"}'::jsonb||coalesce(cfg,'{}'::jsonb);
 normal_below:=(cfg->>'normal_below')::integer; busy_max:=(cfg->>'busy_max')::integer;
 n:=nullif(snap->>'workload','')::integer;
 stale:=coalesce((snap->>'source_latest_at')::timestamptz,'-infinity')<now()-interval '90 minutes'
 or coalesce((snap->>'refreshed_at')::timestamptz,'-infinity')<now()-interval '35 minutes'
 or coalesce((snap->>'complete')::boolean,false)=false or n is null or n<0;
 if cfg->>'mode'='manual' then chosen:=cfg->>'manual_load';reason:='manual';
 elsif stale then chosen:=cfg->>'fallback_load';reason:='fallback';
 else chosen:=case when n<normal_below then 'normal' when n<=busy_max then 'busy' else 'peak' end;reason:='threshold';end if;
 return jsonb_build_object('config',cfg,'snapshot',snap,'load',chosen,'stale',stale,'reason',reason);
end $$;
revoke all on function public.icetak_smart_load_status() from public,anon,authenticated;
grant execute on function public.icetak_smart_load_status() to service_role;

create or replace function public.icetak_admin_smart_scheduling(p_config jsonb default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare cfg jsonb; prior jsonb;
begin
 if auth.uid() is null or not coalesce(public.icetak_admin_has_permission('manage_admins'),false) then raise exception 'Forbidden';end if;
 if p_config is not null then
  if jsonb_typeof(p_config)<>'object' then raise exception 'Invalid production settings';end if;
  perform pg_advisory_xact_lock(hashtextextended('icetak-production-load-config',0));
  prior:=public.icetak_smart_load_status()->'config';
  -- Older UI submissions without the new fields must not reset the saved thresholds.
  cfg:=prior||p_config;
  if coalesce(cfg->>'mode','') not in ('auto','manual')
   or coalesce(cfg->>'manual_load','') not in ('normal','busy','peak')
   or coalesce(cfg->>'fallback_load','') not in ('normal','busy','peak')
   or coalesce(cfg->>'normal_below','') !~ '^[0-9]{1,4}$'
   or coalesce(cfg->>'busy_max','') !~ '^[0-9]{1,4}$'
   or coalesce(cfg->>'capacity','') !~ '^[0-9]{1,3}$'
  then raise exception 'Invalid production settings';end if;
  if (cfg->>'normal_below')::int<1 or (cfg->>'busy_max')::int<(cfg->>'normal_below')::int or (cfg->>'busy_max')::int>9999
   or (cfg->>'capacity')::int not between 1 and 200 then raise exception 'Invalid production thresholds';end if;
  cfg:=jsonb_build_object('mode',cfg->>'mode','manual_load',cfg->>'manual_load','fallback_load',cfg->>'fallback_load',
   'normal_below',(cfg->>'normal_below')::int,'busy_max',(cfg->>'busy_max')::int,'capacity',(cfg->>'capacity')::int);
  insert into private_runtime_settings(setting_key,setting_value,updated_at) values('acrylic_scheduling_config',cfg::text,now())
  on conflict(setting_key) do update set setting_value=excluded.setting_value,updated_at=excluded.updated_at;
 end if;
 return public.icetak_smart_load_status();
end $$;
revoke all on function public.icetak_admin_smart_scheduling(jsonb) from public,anon;
grant execute on function public.icetak_admin_smart_scheduling(jsonb) to authenticated;

insert into public.private_runtime_settings(setting_key,setting_value,updated_at)
values('acrylic_scheduling_config','{"mode":"auto","capacity":30,"manual_load":"normal","normal_below":40,"busy_max":70,"fallback_load":"busy"}',now())
on conflict(setting_key) do update set setting_value=(coalesce(private_runtime_settings.setting_value::jsonb,'{}')||'{"mode":"auto","manual_load":"normal","normal_below":40,"busy_max":70,"fallback_load":"busy"}'::jsonb)::text,updated_at=excluded.updated_at;
