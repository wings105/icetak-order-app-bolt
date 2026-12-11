create table public.customer_design_review_jobs (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  task_id text not null,
  actor_id text not null,
  state text not null default 'queued'
    check (state in ('queued','dispatching','delivery','waiting','approved','revision','attention')),
  order_reference text,
  attachment_id text,
  channel text check (channel in ('whatsapp','shopee')),
  conversation_id uuid,
  text_request_id uuid not null default gen_random_uuid(),
  provider_ids text[],
  reply_id text,
  reason text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  poll_at timestamptz not null default now(),
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);
create unique index customer_design_review_once_per_artwork
  on public.customer_design_review_jobs(task_id,attachment_id) where attachment_id is not null;
create index customer_design_review_due
  on public.customer_design_review_jobs(poll_at) where state in ('queued','delivery','waiting');
alter table public.customer_design_review_jobs enable row level security;
revoke all on public.customer_design_review_jobs from public,anon,authenticated;
grant select,insert,update on public.customer_design_review_jobs to service_role;

create function public.capture_customer_design_review()
returns trigger language plpgsql security invoker set search_path='' as $$
declare cfg jsonb; event jsonb; actor text; history_at timestamptz; enabled_at timestamptz;
begin
  select setting_value::jsonb into cfg from public.private_runtime_settings where setting_key='customer_design_review_pilot';
  if cfg->>'enabled' is distinct from 'true' or not coalesce(cfg->'task_ids' ? new.task_id,false)
     or not coalesce(cfg->'webhook_ids' ? new.webhook_id,false) or nullif(new.history_id,'') is null then
    return new;
  end if;
  if lower(btrim(coalesce(new.before_value->>'status',new.before_value->>'name',new.before_value#>>'{}',''))) in ('','review')
     or lower(btrim(coalesce(new.after_value->>'status',new.after_value->>'name',new.after_value#>>'{}',''))) <> 'review' then
    return new;
  end if;
  select h into event from jsonb_array_elements(
    case when jsonb_typeof(new.raw_payload->'history_items')='array' then new.raw_payload->'history_items' else '[]'::jsonb end
  ) h where h->>'id'=new.history_id and h->>'field'='status' limit 1;
  actor:=event#>>'{user,id}';
  if not coalesce(cfg->'staff_ids' ? actor,false) or coalesce(event->>'date','') !~ '^[0-9]{13}$' then return new; end if;
  history_at:=to_timestamp((event->>'date')::double precision/1000);
  enabled_at:=(cfg->>'enabled_at')::timestamptz;
  if enabled_at is null or history_at<enabled_at or history_at<now()-interval '10 minutes'
     or history_at>now()+interval '1 minute' then return new; end if;
  insert into public.customer_design_review_jobs(event_key,task_id,actor_id)
    values (new.webhook_id||':'||new.history_id||':'||new.task_id,new.task_id,actor)
    on conflict (event_key) do nothing;
  return new;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  -- A malformed optional pilot setting must not interrupt ClickUp event ingestion.
  return new;
end $$;
revoke all on function public.capture_customer_design_review() from public,anon,authenticated;
grant execute on function public.capture_customer_design_review() to service_role;

create trigger customer_design_review_on_status
after insert on public.clickup_webhook_events for each row
when (new.list_id='18375902' and lower(new.changed_field)='status' and lower(new.current_status)='review')
execute function public.capture_customer_design_review();

create function public.claim_customer_design_review()
returns setof public.customer_design_review_jobs language sql security invoker set search_path='' as $$
  with candidate as (
    select id from public.customer_design_review_jobs
    where state in ('queued','delivery','waiting') and poll_at<=now()
      and (lease_until is null or lease_until<=now())
    order by poll_at,created_at limit 1 for update skip locked
  )
  update public.customer_design_review_jobs j set
    state=case when j.state='queued' then 'dispatching' else j.state end,
    lease_until=now()+interval '5 minutes',updated_at=now()
  from candidate where j.id=candidate.id returning j.*;
$$;
revoke all on function public.claim_customer_design_review() from public,anon,authenticated;
grant execute on function public.claim_customer_design_review() to service_role;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('customer-review-media','customer-review-media',false,5000000,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function public.dispatch_customer_design_review()
returns void language plpgsql security invoker set search_path='' as $$
declare token text;
begin
  update public.customer_design_review_jobs set state='attention',reason='dispatch_outcome_unknown',lease_until=null,updated_at=now()
    where state='dispatching' and lease_until<=now();
  if not exists (select 1 from public.private_runtime_settings where setting_key='customer_design_review_pilot'
      and setting_value::jsonb->>'enabled'='true')
    or not exists (select 1 from public.customer_design_review_jobs where state in ('queued','delivery','waiting')
      and poll_at<=now() and (lease_until is null or lease_until<=now())) then return; end if;
  select setting_value into token from public.private_runtime_settings where setting_key='order_brief_worker_token';
  if nullif(token,'') is null then return; end if;
  perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/customer-design-review',
    headers:=jsonb_build_object('Content-Type','application/json','x-order-brief-token',token),
    body:='{"action":"run"}',timeout_milliseconds:=120000);
end $$;
revoke all on function public.dispatch_customer_design_review() from public,anon,authenticated;
select cron.schedule('icetak-customer-design-review','* * * * *','select public.dispatch_customer_design_review()');
