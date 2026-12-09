create or replace function public.icetak_acrylic_review_cards()
returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_object_agg(r->>'task_id',jsonb_build_object('stage',r->>'status',
 'production_stage',opt.label,
 'approved',coalesce(lower(opt.label)='approved',false) or (
  lower(r->>'status')='cake topper - printing'
  and exists(select 1 from acrylic_auto.design_reviews d
   where d.task_id=r->>'task_id' and d.operation='approve' and d.state='succeeded'
   and d.receipt->>'attachment_id' = coalesce(
    (select c->>'id' from jsonb_array_elements(r->'comment_images') c
     where exists(select 1 from jsonb_array_elements(r->'attachments') a where a->>'id'=c->>'id' and a->>'deleted' is distinct from 'true') limit 1),
    (select a->>'id' from jsonb_array_elements(r->'attachments') a
     where a->>'deleted' is distinct from 'true' and (a->>'url')~* '\.(png|jpe?g|webp)(\?|$)'
     order by case when a->>'date'~'^[0-9]+$' then (a->>'date')::numeric else 0 end desc limit 1)
   ))),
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
