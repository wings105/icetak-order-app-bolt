create table public.autobrief_wa_link_receipts(
 task_id text primary key, revision text not null, state text not null, attempts int not null, checked_at timestamptz not null
);
alter table public.autobrief_wa_link_receipts enable row level security;
revoke all on public.autobrief_wa_link_receipts from public,anon,authenticated;
grant select,insert,update on public.autobrief_wa_link_receipts to service_role;
create view public.autobrief_wa_link_due with (security_invoker=true) as
select j.task_id,j.order_reference,j.comment_id,r.profile,
 j.comment_id::text||':'||coalesce(j.brief->>'comment_hash',j.brief->>'text_hash','') as revision
from public.clickup_order_brief_jobs j join public.clickup_autobrief_routes r using(task_id)
left join public.autobrief_wa_link_receipts w using(task_id)
where r.profile in ('glossy','acrylic','edible','wafer')
 and (j.created_at>=timestamptz '2026-12-19 00:30:00+00' or j.task_id='14zbjdpx609')
 and j.comment_id is not null and j.brief->'chat_status' is not null
 and coalesce(j.brief->'chat_status'->>'whatsapp_url','')=''
 and j.state<>'processing' and (j.lease_until is null or j.lease_until<now())
 and (w.revision is distinct from (j.comment_id::text||':'||coalesce(j.brief->>'comment_hash',j.brief->>'text_hash',''))
 or (w.state in ('running','click_429','click_500','click_503','unconfirmed','missing_comment') and w.attempts<3 and w.checked_at<now()-interval '3 minutes'));
revoke all on public.autobrief_wa_link_due from public,anon,authenticated;
grant select on public.autobrief_wa_link_due to service_role;
create function public.icetak_wa_link_claim() returns setof public.autobrief_wa_link_due language sql security invoker set search_path='' as $$
 with candidates as materialized(select * from public.autobrief_wa_link_due order by task_id limit 2),
 claimed as (insert into public.autobrief_wa_link_receipts as w
 select task_id,revision,'running',1,now() from candidates
 on conflict(task_id) do update set revision=excluded.revision,checked_at=now(),state='running',
 attempts=case when w.revision=excluded.revision then w.attempts+1 else 1 end
 where w.revision<>excluded.revision or (w.state in ('running','click_429','click_500','click_503','unconfirmed','missing_comment') and w.checked_at<now()-interval '3 minutes')
 returning task_id)
 select c.* from candidates c join claimed using(task_id)
$$;
create function public.icetak_wa_link_finish(p_task text,p_revision text,p_state text) returns void language sql security invoker set search_path='' as $$
 update public.autobrief_wa_link_receipts set checked_at=now(),state=p_state where task_id=p_task and revision=p_revision and state='running'
$$;
revoke all on function public.icetak_wa_link_claim(),public.icetak_wa_link_finish(text,text,text) from public,anon,authenticated;
grant execute on function public.icetak_wa_link_claim(),public.icetak_wa_link_finish(text,text,text) to service_role;
create function public.icetak_wa_link_tick() returns void language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.autobrief_wa_link_due) then
 perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/autobrief-wa-link',
 headers:=jsonb_build_object('Content-Type','application/json','x-order-brief-token',setting_value),
 body:='{}'::jsonb,timeout_milliseconds:=95000)
 from public.private_runtime_settings where setting_key='order_brief_worker_token';
 end if;
end $$;
revoke all on function public.icetak_wa_link_tick() from public,anon,authenticated;
select cron.schedule('icetak-autobrief-wa-link','* * * * *','select public.icetak_wa_link_tick()');