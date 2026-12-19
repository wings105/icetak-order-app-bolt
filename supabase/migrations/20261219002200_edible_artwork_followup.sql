create table public.icetak_edible_fu (
 task_id text primary key, order_no text not null, sent_at timestamptz, receipt text,
 checked_at timestamptz not null default now(), result jsonb not null, recheck jsonb,
 constraint edible_fu_receipt check ((sent_at is null)=(receipt is null))
);
alter table public.icetak_edible_fu enable row level security;
revoke all on public.icetak_edible_fu from anon,authenticated,public;
grant select,insert,update on public.icetak_edible_fu to service_role;
create function public.icetak_edible_fu_record(p_task text,p_order text,p_recheck boolean,p_result jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_recheck then
  update public.icetak_edible_fu set recheck=p_result,checked_at=now()
   where task_id=p_task and order_no=p_order and recheck is null and sent_at<=now()-interval '1 hour';
 else
  insert into public.icetak_edible_fu as f(task_id,order_no,sent_at,receipt,result)
   values(p_task,p_order,(p_result->>'sent_at')::timestamptz,p_result->>'provider_message_id',p_result)
  on conflict(task_id) do update set result=excluded.result,checked_at=now(),sent_at=excluded.sent_at,receipt=excluded.receipt
   where f.order_no=excluded.order_no and f.sent_at is null;
 end if;
end $$;
revoke all on function public.icetak_edible_fu_record(text,text,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_edible_fu_record(text,text,boolean,jsonb) to service_role;
create function public.icetak_run_edible_fu() returns void language plpgsql security invoker set search_path='' as $$
declare t text; candidate record;
begin
 if not exists(select 1 from public.clickup_order_brief_settings where singleton and enabled and print_brief_rollout_after is not null) then return;end if;
 select setting_value into t from public.private_runtime_settings where setting_key='order_brief_worker_token';
 if coalesce(t,'')='' then return;end if;
 for candidate in
  select j.task_id,f.sent_at is not null as recheck
  from public.clickup_order_brief_jobs j join public.ai_clickup_work_snapshots s using(task_id)
  join public.marketplace_orders m on m.id=s.marketplace_order_id
  left join public.icetak_edible_fu f on f.task_id=j.task_id
  where s.list_id='18375902' and lower(trim(s.clickup_status))='design edible image'
   and m.placed_at>=timestamptz '2026-12-19 00:20:00+00' and m.placed_at between now()-interval '24 hours' and now()-interval '15 minutes'
   and m.provider='shopee' and m.current_status='READY_TO_SHIP' and j.state in ('review','pending','completed')
   and j.brief->>'status' in ('MISSING_DETAILS','SOURCE_UNAVAILABLE') and j.brief->'missing' ? 'Artwork atau gambar rujukan yang dipadankan'
   and (f.task_id is null or (f.sent_at is null and f.checked_at<now()-interval '10 minutes' and f.result->>'reason' not in ('staff','no_receipt'))
    or (f.sent_at<=now()-interval '1 hour' and f.recheck is null))
  order by f.sent_at nulls last,f.checked_at nulls first,m.placed_at limit 4
 loop
  perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/edible-artwork-followup',
   headers:=jsonb_build_object('Content-Type','application/json','x-order-brief-token',t),
   body:=jsonb_build_object('task_id',candidate.task_id,'recheck',candidate.recheck),timeout_milliseconds:=105000);
 end loop;
end $$;
revoke all on function public.icetak_run_edible_fu() from public,anon,authenticated;
select cron.schedule('icetak-edible-artwork-followup','* * * * *','select public.icetak_run_edible_fu()');