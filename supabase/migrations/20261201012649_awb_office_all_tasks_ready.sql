create or replace function public.awb_office_queue(p_key text) returns jsonb
language plpgsql security definer set search_path = pg_catalog,public as $$
begin
 if length(p_key) is distinct from 64 or not exists (
  select 1 from public.awb_office_devices where enabled and token_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex')
 ) then raise exception 'Pautan PC pejabat tidak sah' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(q) order by oldest,order_reference),'[]') from (
  select order_reference,
   case when bool_and(is_ready) then array_agg(task_id order by task_id) else array[]::text[] end as task_ids,
   count(*) filter(where is_ready) as ready_count,
   count(*) as total_count,
   jsonb_agg(jsonb_build_object('task_id',task_id,'status',clickup_status) order by task_id) as tasks,
   min(source_updated_at) filter(where is_ready) as oldest
  from (
   select order_reference,task_id,clickup_status,source_updated_at,
    lower(trim(coalesce(clickup_status,''))) in ('print alamat','print awb') as is_ready
   from public.ai_clickup_work_snapshots
   where list_id='18375902' and lower(trim(coalesce(clickup_status,''))) <> 'complete'
    and nullif(trim(order_reference),'') is not null
  ) active
  group by order_reference having bool_or(is_ready)
 ) q);
end $$;
revoke all on function public.awb_office_queue(text) from public;
grant execute on function public.awb_office_queue(text) to anon,authenticated,service_role;
