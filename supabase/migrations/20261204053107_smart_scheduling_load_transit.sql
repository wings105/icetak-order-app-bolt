
-- Cached load and transit statistics; no ClickUp API call in customer checkout.
create or replace function public.icetak_smart_load_status()
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare cfg jsonb; snap jsonb; cap int; chosen text; stale boolean;
begin
 select setting_value::jsonb into cfg from private_runtime_settings where setting_key='acrylic_scheduling_config';
 select setting_value::jsonb into snap from private_runtime_settings where setting_key='acrylic_scheduling_snapshot';
 cfg:=coalesce(cfg,'{"mode":"auto","capacity":30,"manual_load":"normal"}');
 cap:=greatest(1,coalesce((cfg->>'capacity')::int,30));
 stale:=coalesce((snap->>'source_latest_at')::timestamptz, '-infinity')<now()-interval '90 minutes' or coalesce((snap->>'refreshed_at')::timestamptz,'-infinity')<now()-interval '35 minutes' or coalesce((snap->>'complete')::boolean,false)=false;
 chosen:=case when cfg->>'mode'='manual' then cfg->>'manual_load' when stale then 'busy' when coalesce((snap->>'workload')::int,0)::numeric/cap<=0.7 then 'normal' when coalesce((snap->>'workload')::int,0)<=cap then 'busy' else 'peak' end;
 return jsonb_build_object('config',cfg,'snapshot',snap,'load',chosen,'stale',stale);
end $$;
revoke all on function public.icetak_smart_load_status() from public,anon,authenticated;
grant execute on function public.icetak_smart_load_status() to service_role;

create or replace function public.icetak_smart_refresh_load()
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare snap jsonb; today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
 with active as materialized (
 select s.task_id,s.clickup_status,s.observed_at from public.ai_clickup_work_snapshots s
 where s.list_id='18375902' and lower(trim(s.clickup_status)) in ('acrylic','review','cake topper - printing')
 ), raw as materialized (
 select a.*,q.task,q.received_at from active a left join lateral (
 select coalesce(e.raw_payload->'task',e.raw_payload->'data'->'task',e.raw_payload->'current_task') task,e.received_at
 from public.clickup_webhook_events e where e.task_id=a.task_id
 and jsonb_typeof(coalesce(e.raw_payload#>'{task,custom_fields}',e.raw_payload#>'{data,task,custom_fields}',e.raw_payload#>'{current_task,custom_fields}'))='array'
 order by e.task_updated_at desc nulls last,e.received_at desc limit 1
 ) q on true
 ), projected as (
 select r.*,
 case when (r.task->>'due_date')~'^[0-9]{10,13}$' then (to_timestamp((r.task->>'due_date')::numeric/1000) at time zone 'Asia/Kuala_Lumpur')::date end due_day,
 exists(select 1 from jsonb_array_elements(coalesce(r.task->'custom_fields','[]')) f where f->>'id'='83c94d47-6886-4c89-a55f-301f958b9879' and ((f->'value')?'9d2fd770-0bbe-4bcf-82bf-dff004ebde4f' or f->>'value'='9d2fd770-0bbe-4bcf-82bf-dff004ebde4f')) acrylic,
 exists(select 1 from jsonb_array_elements(coalesce(r.task->'custom_fields','[]')) f where f->>'id'='a8d00473-0010-4310-a0f0-aea2cf1a2f67' and ((f->'value')?'5dbdaf3f-c1f8-4ab2-b582-4f603ed00e98' or f->>'value'='5dbdaf3f-c1f8-4ab2-b582-4f603ed00e98')) urgent
 from raw r where not exists(select 1 from public.clickup_webhook_events e where e.task_id=r.task_id and lower(e.event_type) in ('taskdeleted','task_deleted') and e.received_at>=r.received_at)
 )
 select jsonb_build_object('refreshed_at',now(),'source_latest_at',(select max(observed_at) from public.ai_clickup_work_snapshots where list_id='18375902'),
 'complete',not exists(select 1 from raw where task is null),
 'due_today',count(*) filter(where acrylic and due_day=today),'overdue',count(*) filter(where acrylic and due_day<today),'urgent',count(*) filter(where acrylic and urgent),
 'urgent_additional',count(*) filter(where acrylic and urgent and (due_day is null or due_day>today)),
 'waiting_review',count(*) filter(where acrylic and lower(trim(clickup_status))='review'),
 'workload',count(*) filter(where acrylic and (urgent or due_day<=today)),'active_acrylic',count(*) filter(where acrylic))
 into snap from projected;
 insert into private_runtime_settings(setting_key,setting_value,updated_at) values('acrylic_scheduling_snapshot',snap::text,now())
 on conflict(setting_key) do update set setting_value=excluded.setting_value,updated_at=excluded.updated_at;
 return snap;
end $$;
revoke all on function public.icetak_smart_refresh_load() from public,anon,authenticated;
grant execute on function public.icetak_smart_refresh_load() to service_role;

-- Existing authenticated admin permission pattern; only non-secret scheduling configuration is exposed.
create or replace function public.icetak_admin_smart_scheduling(p_config jsonb default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or not coalesce(public.icetak_admin_has_permission('manage_admins'),false) then raise exception 'Forbidden'; end if;
 if p_config is not null then
 if p_config->>'mode' is null or p_config->>'mode' not in ('auto','manual') or p_config->>'manual_load' is null or p_config->>'manual_load' not in ('normal','busy','peak') or coalesce(p_config->>'capacity','') !~ '^[0-9]{1,3}$' or (p_config->>'capacity')::int not between 1 and 200 then raise exception 'Invalid production settings'; end if;
 insert into private_runtime_settings(setting_key,setting_value,updated_at) values('acrylic_scheduling_config',jsonb_build_object('mode',p_config->>'mode','manual_load',p_config->>'manual_load','capacity',(p_config->>'capacity')::int)::text,now())
 on conflict(setting_key) do update set setting_value=excluded.setting_value,updated_at=excluded.updated_at;
 end if;
 return public.icetak_smart_load_status();
end $$;
revoke all on function public.icetak_admin_smart_scheduling(jsonb) from public,anon;
grant execute on function public.icetak_admin_smart_scheduling(jsonb) to authenticated;

create or replace function public.icetak_smart_refresh_transit()
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare result jsonb;
begin
 with d as (
 select case when lower(trim(s.courier)) in ('spx','spx express','shopee express') then 'spx' when lower(trim(s.courier)) in ('jnt','j&t','j&t express') then 'jnt' when lower(trim(s.courier)) in ('ninja','ninjavan','ninja van') then 'ninja' end courier,
 regexp_replace(lower(coalesce(o.delivery_state,'')),'[^a-z]','','g') state,
 greatest(1,(s.delivered_at at time zone 'Asia/Kuala_Lumpur')::date-(t.first_scan_at at time zone 'Asia/Kuala_Lumpur')::date) days
 from shipments s join shipment_tracking_state t on t.shipment_id=s.id join orders o on o.id=s.order_id
 where s.delivered_at>=now()-interval '90 days' and t.first_scan_at is not null and s.delivered_at>t.first_scan_at and s.cancelled_at is null
 ), regions as (
 select *,case when state~'sabah|sarawak|labuan' then 'east' when state in ('kelantan','terengganu','pahang','johor','kedah','perlis','perak','selangor','melaka','malacca','negerisembilan','pulaupinang','penang','kualalumpur','wpkualalumpur','wilayahpersekutuankualalumpur','putrajaya','wpputrajaya','wilayahpersekutuanputrajaya') then 'west' end region from d where courier is not null
 ), stats as (
 select courier,region,coalesce(state,'*') state,count(*) n,greatest(1,floor(percentile_cont(.1) within group(order by days))) lo,greatest(1,ceil(percentile_cont(.9) within group(order by days))) hi
 from regions where region is not null group by grouping sets ((courier,region,state),(courier,region)) having count(*)>=20
 )
 select jsonb_build_object('refreshed_at',now(),'rows',coalesce(jsonb_agg(to_jsonb(stats)),'[]')) into result from stats;
 insert into private_runtime_settings(setting_key,setting_value,updated_at) values('acrylic_transit_snapshot',result::text,now())
 on conflict(setting_key) do update set setting_value=excluded.setting_value,updated_at=excluded.updated_at;
 return result;
end $$;
revoke all on function public.icetak_smart_refresh_transit() from public,anon,authenticated;
grant execute on function public.icetak_smart_refresh_transit() to service_role;

create or replace function public.icetak_smart_transit_range(p_courier text,p_state text,p_region text)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare snap jsonb; found_row jsonb;
begin
 select setting_value::jsonb into snap from private_runtime_settings where setting_key='acrylic_transit_snapshot';
 if coalesce((snap->>'refreshed_at')::timestamptz,'-infinity')<now()-interval '48 hours' then return null; end if;
 select r into found_row from jsonb_array_elements(coalesce(snap->'rows','[]')) r where r->>'courier'=p_courier and r->>'region'=p_region and r->>'state' in ('*',regexp_replace(lower(coalesce(p_state,'')),'[^a-z]','','g')) order by (r->>'state'<>'*') desc limit 1;
 if found_row is null then return null; end if;
 return jsonb_build_object('days',jsonb_build_array((found_row->>'lo')::int,(found_row->>'hi')::int),'n',(found_row->>'n')::int,'source',case when found_row->>'state'='*' then 'region' else 'state' end);
end $$;
revoke all on function public.icetak_smart_transit_range(text,text,text) from public,anon,authenticated;
grant execute on function public.icetak_smart_transit_range(text,text,text) to service_role;

select public.icetak_smart_refresh_load();
select public.icetak_smart_refresh_transit();
select cron.schedule('icetak-acrylic-smart-load','*/15 * * * *','select public.icetak_smart_refresh_load();');
select cron.schedule('icetak-acrylic-smart-transit','15 19 * * *','select public.icetak_smart_refresh_transit();');
