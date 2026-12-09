create table public.acrylic_customer_review_sends(
 id uuid primary key default gen_random_uuid(),
 task_id text not null,
 artwork_key text not null,
 channel text not null check(channel in ('shopee','whatsapp')),
 actor text not null,
 state text not null default 'sending' check(state in ('sending','sent','synced','failed','unknown')),
 provider_message_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.acrylic_customer_review_sends enable row level security;
revoke all on public.acrylic_customer_review_sends from public,anon,authenticated;
grant select,insert,update on public.acrylic_customer_review_sends to service_role;
create unique index acrylic_review_send_once on public.acrylic_customer_review_sends(task_id,artwork_key,channel) where state<>'failed';
create index acrylic_review_send_task on public.acrylic_customer_review_sends(task_id,created_at desc);

create function public.icetak_acrylic_review_cards()
returns jsonb language sql stable set search_path='' as $$
select coalesce(jsonb_object_agg(r->>'task_id',jsonb_build_object('stage',r->>'status',
 'production_stage',opt.label,
 'approved',coalesce(lower(opt.label)='approved',false),
 'review_required',coalesce(lower(opt.label) in ('hantar review','review by customer') or lower(opt.label) in ('⚡urgent & review','📅review (pre-order)'),false)
  or coalesce(r#>>'{autobrief,review_requested}'='true',false)
  or exists(select 1 from jsonb_array_elements(raw.fields) f where f->>'id'='1c84a9f1-64fd-4d6d-b2fb-b4677c151015' and f->>'value' in ('true','1')),
 'sent',last_send.state in ('sent','synced'),'pending_sync',last_send.state='sent')),'{}'::jsonb)
from jsonb_array_elements(public.icetak_acrylic_production_snapshot()->'rows') r
left join lateral (
 select coalesce(e.raw_payload#>'{task,custom_fields}',e.raw_payload#>'{data,task,custom_fields}',e.raw_payload#>'{current_task,custom_fields}') fields
 from public.clickup_webhook_events e where e.task_id=r->>'task_id' and
 jsonb_typeof(coalesce(e.raw_payload#>'{task,custom_fields}',e.raw_payload#>'{data,task,custom_fields}',e.raw_payload#>'{current_task,custom_fields}'))='array'
 order by e.task_updated_at desc nulls last,e.received_at desc limit 1
) raw on true
left join lateral (
 select coalesce(o->>'name',o->>'label') label
 from jsonb_array_elements(raw.fields) f cross join lateral jsonb_array_elements(f#>'{type_config,options}') o
 where f->>'id'='01cec4ef-a30b-443d-a43a-9ab09835b78c' and coalesce(f#>>'{value,id}',f->>'value') in (o->>'id',o->>'orderindex')
 limit 1
) opt on true
left join lateral (
 select s.state from public.acrylic_customer_review_sends s
 where s.task_id=r->>'task_id' and s.state in ('sent','synced')
 order by s.created_at desc limit 1
) last_send on true;
$$;
revoke all on function public.icetak_acrylic_review_cards() from public,anon,authenticated;
grant execute on function public.icetak_acrylic_review_cards() to service_role;
