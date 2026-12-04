CREATE OR REPLACE FUNCTION public.icetak_smart_product_plan(p_item jsonb, p_context jsonb, p_date date, p_at timestamp with time zone, p_process text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k text:=public.icetak_smart_kind(coalesce(p_item->>'k',p_item->>'product_type'));review boolean;urgent boolean;offsets jsonb;locked jsonb;proc text;
begin
 if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') or p_context is null then return null;end if;
 review:=coalesce(p_item->>'review','')='Need Review' or coalesce(p_item->>'review_required','')='true' or (k='printed' and coalesce(p_item->>'review','')='' and p_item->>'review_required' is null);
 urgent:=lower(coalesce(p_process,''))='urgent' and k<>'printed';
 proc:=case when urgent then 'Urgent' else 'Pre-order' end;
 offsets:=case when urgent then '[0,1]'::jsonb when k in ('acrylic','mirror','printed') then '[2,3]'::jsonb when review then '[1,2]'::jsonb else '[0,1]'::jsonb end;
 locked:=(p_context-'acrylicLoad')||jsonb_build_object('kind',k,'requiredDate',p_date,'load',coalesce(p_context->>'acrylicLoad','busy'),'productionOffsets',offsets,'reviewRequired',review,'process',proc,'selected',jsonb_build_object('service',case when urgent then 'express' else 'standard' end));
 return public.icetak_smart_retime_schedule(locked,p_at,review,null)-'actualPaymentAt';
end $function$;

CREATE OR REPLACE FUNCTION public.icetak_smart_refresh_load()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare snap jsonb; today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
 with active as materialized (
 select s.task_id,s.clickup_status,s.observed_at from public.ai_clickup_work_snapshots s
 where s.list_id='18375902' and lower(trim(s.clickup_status)) in ('acrylic','review','cake topper - printing','design editing -topper','design edible image','edible image -printing','wafer paper','wafer - printing','new custom','edible print ready stock','ready stock','lain2')
 ), raw as materialized (
 select a.*,q.task,q.received_at from active a left join lateral (
 select coalesce(e.raw_payload->'task',e.raw_payload->'data'->'task',e.raw_payload->'current_task') task,e.received_at
 from public.clickup_webhook_events e where e.task_id=a.task_id and jsonb_typeof(coalesce(e.raw_payload#>'{task,custom_fields}',e.raw_payload#>'{data,task,custom_fields}',e.raw_payload#>'{current_task,custom_fields}'))='array'
 order by e.task_updated_at desc nulls last,e.received_at desc limit 1
 ) q on true
 ), projected as (
 select r.*,
 case when (r.task->>'due_date')~'^[0-9]{10,13}$' then (to_timestamp((r.task->>'due_date')::numeric/1000) at time zone 'Asia/Kuala_Lumpur')::date end due_day,
 case when jobs ? '9d2fd770-0bbe-4bcf-82bf-dff004ebde4f' then 'acrylic'
 when jobs ? '7ce9cddf-c929-44fd-95a2-9769f1ed7ea3' then 'edible'
 when jobs ? 'fd7d7117-aadb-49fe-ad83-5ca7b205a022' then 'wafer'
 when jobs ? 'f5dc9027-9871-475d-ae8a-d86649e8fc8c' then 'mirror'
 when jobs ? '9cb59719-685e-48c4-b204-c08950298360' then 'printed'
 when lower(trim(clickup_status))='acrylic' then 'acrylic'
 when lower(trim(clickup_status)) in ('design edible image','edible image -printing','edible print ready stock') and not (jobs ? 'fcd6eb8b-c15a-402b-8002-710e8d96a80d') then 'edible'
 when lower(trim(clickup_status)) in ('wafer paper','wafer - printing') and not (jobs ? 'ababb2e4-235b-416a-b49e-91d524bbffc5') then 'wafer'
 when lower(trim(clickup_status)) in ('cake topper - printing','design editing -topper') then 'printed' end kind,
 coalesce(notices ? '5dbdaf3f-c1f8-4ab2-b582-4f603ed00e98',false) urgent,
 coalesce(notices ? '27fb32e0-8713-4931-b13f-787edd5222f3',false) unpaid
 from raw r
 left join lateral (select coalesce(f->'value','[]') jobs from jsonb_array_elements(coalesce(r.task->'custom_fields','[]')) f where f->>'id'='83c94d47-6886-4c89-a55f-301f958b9879' limit 1) j on true
 left join lateral (select coalesce(f->'value','[]') notices from jsonb_array_elements(coalesce(r.task->'custom_fields','[]')) f where f->>'id'='a8d00473-0010-4310-a0f0-aea2cf1a2f67' limit 1) n on true
 where not exists(select 1 from public.clickup_webhook_events e where e.task_id=r.task_id and lower(e.event_type) in ('taskdeleted','task_deleted') and e.received_at>=r.received_at)
 ), counted as (select * from projected where kind is not null and not unpaid),
 breakdown as (select kind,count(distinct task_id) filter(where urgent or due_day<=today) workload from counted group by kind)
 select jsonb_build_object('scope','all_products','refreshed_at',now(),'source_latest_at',(select max(observed_at) from public.ai_clickup_work_snapshots where list_id='18375902'),
 'complete',not exists(select 1 from raw where task is null),
 'due_today',count(distinct task_id) filter(where due_day=today),'overdue',count(distinct task_id) filter(where due_day<today),
 'urgent',count(distinct task_id) filter(where urgent),'urgent_additional',count(distinct task_id) filter(where urgent and (due_day is null or due_day>today)),
 'waiting_review',count(distinct task_id) filter(where lower(trim(clickup_status))='review'),
 'workload',count(distinct task_id) filter(where urgent or due_day<=today),'active_acrylic',count(distinct task_id) filter(where kind='acrylic'),
 'active_products',count(distinct task_id),'by_kind',coalesce((select jsonb_object_agg(kind,workload) from breakdown),'{}'))
 into snap from counted;
 insert into private_runtime_settings(setting_key,setting_value,updated_at) values('acrylic_scheduling_snapshot',snap::text,now()) on conflict(setting_key) do update set setting_value=excluded.setting_value,updated_at=excluded.updated_at;
 return snap;
end $function$;
revoke all on function public.icetak_smart_refresh_load() from public,anon,authenticated;
grant execute on function public.icetak_smart_refresh_load() to service_role;
revoke all on function public.icetak_smart_product_plan(jsonb,jsonb,date,timestamptz,text) from public,anon,authenticated;
grant execute on function public.icetak_smart_product_plan(jsonb,jsonb,date,timestamptz,text) to service_role;
select public.icetak_smart_refresh_load();
