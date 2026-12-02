create table public.awb_office_print_log (
 batch_id uuid not null,
 order_reference text not null,
 task_ids text[] not null,
 page_count integer not null check(page_count between 1 and 200),
 printed_at timestamptz not null default now(),
 primary key(batch_id,order_reference)
);
alter table public.awb_office_print_log enable row level security;
revoke all on public.awb_office_print_log from public,anon,authenticated;
grant select,insert on public.awb_office_print_log to service_role;
create index awb_office_print_log_date_idx on public.awb_office_print_log(printed_at desc,batch_id,order_reference);

create function public.awb_office_record_print(p_key text,p_batch_id uuid,p_orders jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q jsonb; item jsonb; active jsonb; ids text[]; stamp timestamptz:=clock_timestamp(); pages integer;
begin
 q:=public.awb_office_queue(p_key);
 if p_batch_id is null or jsonb_typeof(p_orders) is distinct from 'array' or jsonb_array_length(p_orders) not between 1 and 500 then
  raise exception 'Batch print tidak sah.' using errcode='22023';
 end if;
 if (select count(distinct e->>'order_reference') from jsonb_array_elements(p_orders) e) <> jsonb_array_length(p_orders) then
  raise exception 'Order berulang dalam batch.' using errcode='22023';
 end if;
 for item in select value from jsonb_array_elements(p_orders) loop
  select value into active from jsonb_array_elements(q) where value->>'order_reference'=item->>'order_reference';
  if active is null or (active->>'ready_count')::integer is distinct from (active->>'total_count')::integer
   or jsonb_typeof(item->'task_ids') is distinct from 'array' then
   raise exception 'Order belum lengkap. Muat semula.' using errcode='22023';
  end if;
  select array_agg(v order by v) into ids from jsonb_array_elements_text(item->'task_ids') v;
  if ids is null or ids is distinct from (select array_agg(v order by v) from jsonb_array_elements_text(active->'task_ids') v) then
   raise exception 'Task order berubah. Muat semula.' using errcode='22023';
  end if;
  pages:=(item->>'page_count')::integer;
  if pages is null or pages not between 1 and least(200,cardinality(ids)) then raise exception 'Jumlah muka tidak sah.' using errcode='22023'; end if;
  insert into public.awb_office_print_log(batch_id,order_reference,task_ids,page_count,printed_at)
   values(p_batch_id,item->>'order_reference',ids,pages,stamp);
 end loop;
 return jsonb_build_object('ok',true,'printed_at',stamp);
end $$;

create function public.awb_office_print_history(p_key text,p_date date,p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare start_at timestamptz; end_at timestamptz;
begin
 if length(p_key) is distinct from 64 or not exists (
  select 1 from public.awb_office_devices where enabled and token_hash=encode(sha256(convert_to(p_key,'UTF8')),'hex')
 ) then raise exception 'Pautan PC pejabat tidak sah' using errcode='42501'; end if;
 if p_date is null or p_offset is null or p_offset<0 then raise exception 'Tarikh atau halaman tidak sah.' using errcode='22023'; end if;
 start_at:=p_date::timestamp at time zone 'Asia/Kuala_Lumpur';
 end_at:=(p_date+1)::timestamp at time zone 'Asia/Kuala_Lumpur';
 return jsonb_build_object(
  'total',(select count(*) from public.awb_office_print_log where printed_at>=start_at and printed_at<end_at),
  'pages',(select coalesce(sum(page_count),0) from public.awb_office_print_log where printed_at>=start_at and printed_at<end_at),
  'rows',(select coalesce(jsonb_agg(to_jsonb(r) order by printed_at desc,batch_id,order_reference),'[]'::jsonb) from (
   select batch_id,order_reference,task_ids,page_count,printed_at from public.awb_office_print_log
   where printed_at>=start_at and printed_at<end_at order by printed_at desc,batch_id,order_reference limit 100 offset p_offset
  ) r)
 );
end $$;
revoke all on function public.awb_office_record_print(text,uuid,jsonb),public.awb_office_print_history(text,date,integer) from public,anon,authenticated;
grant execute on function public.awb_office_record_print(text,uuid,jsonb),public.awb_office_print_history(text,date,integer) to anon,authenticated,service_role;
