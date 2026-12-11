alter table public.customer_design_review_jobs
  add column product_label text,
  add column review_cutoff_at timestamptz,
  add column response_cursor timestamptz,
  add column response_evidence text[],
  add column resolved_at timestamptz;

alter table public.customer_design_review_jobs
  drop constraint customer_design_review_jobs_state_check,
  add constraint customer_design_review_jobs_state_check
    check (state in ('queued','dispatching','delivery','waiting','approved','revision','attention','no_response'));

create index customer_design_review_conversation on public.customer_design_review_jobs
  (channel,conversation_id,sent_at desc) where conversation_id is not null;

create or replace function public.capture_customer_design_review()
returns trigger language plpgsql security invoker set search_path='' as $$
declare cfg jsonb; event jsonb; history_at timestamptz; enabled_at timestamptz;
begin
  select setting_value::jsonb into cfg from public.private_runtime_settings where setting_key='customer_design_review_pilot';
  if cfg->>'enabled' is distinct from 'true'
     or not coalesce(cfg->'webhook_ids' ? new.webhook_id,false) or nullif(new.history_id,'') is null then
    return new;
  end if;
  if not coalesce(cfg->'task_ids' ? new.task_id,false) and (
    cfg->>'all_eligible' is distinct from 'true'
    or not exists (select 1 from public.clickup_order_brief_jobs j
      where j.task_id=new.task_id and j.comment_id is not null and j.brief->'review_requested'='true'::jsonb
        and j.brief#>>'{review_route,synced}'='true'
        and j.brief#>>'{review_route,channel}' in ('shopee','whatsapp'))
  ) then return new; end if;
  if lower(btrim(coalesce(new.before_value->>'status',new.before_value->>'name',new.before_value#>>'{}',''))) in ('','review')
     or lower(btrim(coalesce(new.after_value->>'status',new.after_value->>'name',new.after_value#>>'{}',''))) <> 'review' then
    return new;
  end if;
  select h into event from jsonb_array_elements(
    case when jsonb_typeof(new.raw_payload->'history_items')='array' then new.raw_payload->'history_items' else '[]'::jsonb end
  ) h where h->>'id'=new.history_id and h->>'field'='status' limit 1;
  if coalesce(event->>'date','') !~ '^[0-9]{13}$' then return new; end if;
  history_at:=to_timestamp((event->>'date')::double precision/1000);
  enabled_at:=(cfg->>'enabled_at')::timestamptz;
  if enabled_at is null or history_at<enabled_at or history_at<now()-interval '10 minutes'
     or history_at>now()+interval '1 minute' then return new; end if;
  insert into public.customer_design_review_jobs(event_key,task_id,actor_id)
    values (new.webhook_id||':'||new.history_id||':'||new.task_id,new.task_id,
      coalesce(nullif(event#>>'{user,id}',''),'unknown'))
    on conflict (event_key) do nothing;
  return new;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  return new;
end $$;

select cron.schedule('icetak-customer-design-review','15 seconds','select public.dispatch_customer_design_review()');
