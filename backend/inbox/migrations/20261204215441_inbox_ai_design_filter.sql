-- Classify from the synced ClickUp task evidence, including existing v1 summaries.
create or replace function public.icetak_inbox_order_design_stage(p jsonb)
returns text language sql immutable parallel safe security invoker set search_path='' as $$
 select case
  when p#>>'{metadata,design_work,version}' is distinct from '1' then 'unknown'
  when p#>>'{metadata,design_work,stage}'='needs_design' then coalesce((
    select case
     when count(*) filter(where task_stage='needs_design' and not ai_design)>0 then 'needs_design'
     when count(*) filter(where ai_design)=0 then 'needs_design'
     when count(*) filter(where task_stage='unknown')>0 then 'unknown'
     when count(*) filter(where task_stage='review')>0 then 'review'
     else 'ai_design' end
    from (
     select t->>'stage' task_stage,
      coalesce(t->>'stage'='needs_design' and t->>'review_status'='Ai designed gpt',false) ai_design
     from jsonb_array_elements(case when jsonb_typeof(p#>'{metadata,design_work,tasks}')='array' then p#>'{metadata,design_work,tasks}' else '[]'::jsonb end) t
    ) tasks
   ),'needs_design')
  when p#>>'{metadata,design_work,stage}' in ('ai_design','done','review','unknown') then p#>>'{metadata,design_work,stage}'
  else 'unknown' end
$$;

CREATE OR REPLACE FUNCTION public.icetak_inbox_order_page(p_due text, p_design text, p_category text, p_mode text DEFAULT 'active'::text, p_channel text DEFAULT 'all'::text, p_bucket text DEFAULT 'all'::text, p_query text DEFAULT ''::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_result jsonb; v_limit int:=greatest(1,least(coalesce(p_limit,100),100)); v_offset int:=greatest(0,coalesce(p_offset,0));
begin
 if p_due is null or p_due not in ('all','urgent','overdue','today','tomorrow','upcoming','undated') or p_design is null or p_design not in ('all','needs_design','ai_design','done','review','unknown') or p_category is null or p_category not in ('all','edible','topper','acrylic','wafer','artpaper_gold') or p_mode not in ('active','urgent','all','no_phone') or p_channel not in ('all','shopee','whatsapp')
   or p_bucket not in ('all','to_ship','unpaid','shipping','completed','cancelled','return','other') then
  raise exception 'Invalid order filter' using errcode='22023';end if;
 with source as materialized (
  select e.id,e.ship_by_at,e.order_no,e.last_synced_at,e.customer_phone_normalized,public.icetak_inbox_order_categories(e.items) as categories,
   jsonb_build_object('source_project',e.source_project,'source_channel',e.source_channel,'order_status',e.order_status,
    'payment_status',e.payment_status,'shipped_at',e.shipped_at,'shipment_status',e.shipment_status,
    'fulfillment_status',e.fulfillment_status,'ship_by_at',e.ship_by_at,'date_need',e.date_need,'metadata',e.metadata) as policy
  from public.external_order_summaries e
  where e.source_project='icetak-order-system' and e.source_channel in ('shopee','whatsapp')
   and lower(coalesce(e.metadata->>'dashboard_excluded','false')) not in ('true','1')
   and (p_channel='all' or e.source_channel=p_channel)
   and (nullif(btrim(p_query),'') is null or position(lower(btrim(p_query)) in lower(concat_ws(' ',e.order_no,e.customer_name,e.customer_phone,e.customer_phone_normalized,e.shopee_username,e.buyer_message,e.items::text)))>0)
 ), work as materialized (
  select s.*,public.icetak_inbox_order_design_stage(policy) as design_stage,public.icetak_inbox_order_active(policy) as active,
   public.icetak_inbox_order_bucket(policy) as bucket,public.icetak_inbox_order_priority(policy) as priority,public.icetak_inbox_order_deadline(policy) as deadline from source s
 ), design_scope as materialized (
  select * from work where (p_mode='all' or active)
   and (p_mode<>'urgent' or deadline->>'bucket' in ('overdue','today','tomorrow'))
   and (p_mode<>'no_phone' or nullif(customer_phone_normalized,'') is null)
   and (p_bucket='all' or bucket=p_bucket)
 ), due_scope as materialized (
  select * from design_scope where p_due='all' or deadline->>'bucket'=p_due
   or (p_due='urgent' and deadline->>'bucket' in ('overdue','today','tomorrow'))
 ), eligible_unfiltered as materialized (
  select * from due_scope where p_design='all' or design_stage=p_design
 ), category_work as materialized (
  select * from work where (p_category='all' or p_category=any(categories)) and (p_design='all' or design_stage=p_design)
   and (p_due='all' or deadline->>'bucket'=p_due or (p_due='urgent' and deadline->>'bucket' in ('overdue','today','tomorrow')))
 ), eligible as materialized (
  select * from eligible_unfiltered where p_category='all' or p_category=any(categories)
 ), page as (
  select * from eligible order by case deadline->>'bucket' when 'overdue' then 0 when 'today' then 1 when 'tomorrow' then 2 when 'upcoming' then 3 else 4 end,(deadline->>'sort_at')::timestamptz asc nulls last,order_no,id limit v_limit offset v_offset
 )
 select jsonb_build_object(
  'orders',coalesce((select jsonb_agg(to_jsonb(e)||p.priority||jsonb_build_object('active_order',p.active,'work_bucket',p.bucket,'design_stage',p.design_stage,'work_deadline',p.deadline,'product_categories',to_jsonb(p.categories))
    order by case p.deadline->>'bucket' when 'overdue' then 0 when 'today' then 1 when 'tomorrow' then 2 when 'upcoming' then 3 else 4 end,(p.deadline->>'sort_at')::timestamptz asc nulls last,p.order_no,p.id)
    from page p join public.external_order_summaries e on e.id=p.id),'[]'::jsonb),
  'total',(select count(*) from eligible),'offset',v_offset,
  'has_more',(select count(*) from eligible)>v_offset+v_limit,
  'active_count',(select count(*) from category_work where active),
  'urgent_count',(select count(*) from category_work where active and deadline->>'bucket' in ('overdue','today','tomorrow')),
  'counts',(select jsonb_build_object('all',count(*) filter(where active),'to_ship',count(*) filter(where bucket='to_ship'),
    'unpaid',count(*) filter(where bucket='unpaid'),'shipping',count(*) filter(where bucket='shipping'),
    'completed',count(*) filter(where bucket='completed'),'cancelled',count(*) filter(where bucket='cancelled'),'return',count(*) filter(where bucket='return')) from category_work),
  'design_counts',(select jsonb_build_object('all',count(*),'needs_design',count(*) filter(where design_stage='needs_design'),'ai_design',count(*) filter(where design_stage='ai_design'),
   'done',count(*) filter(where design_stage='done'),'review',count(*) filter(where design_stage='review'),'unknown',count(*) filter(where design_stage='unknown'))
   from due_scope where p_category='all' or p_category=any(categories)),
  'due_counts',(select jsonb_build_object('all',count(*),'urgent',count(*) filter(where deadline->>'bucket' in ('overdue','today','tomorrow')),
   'overdue',count(*) filter(where deadline->>'bucket'='overdue'),'today',count(*) filter(where deadline->>'bucket'='today'),
   'tomorrow',count(*) filter(where deadline->>'bucket'='tomorrow'),'upcoming',count(*) filter(where deadline->>'bucket'='upcoming'),
   'undated',count(*) filter(where deadline->>'bucket'='undated')) from design_scope
   where (p_category='all' or p_category=any(categories)) and (p_design='all' or design_stage=p_design)),
  'category_counts',(select jsonb_object_agg(key,n) from (
   select 'all' as key,count(*) as n from eligible_unfiltered
   union all select c,count(w.id) from unnest(array['edible','topper','acrylic','wafer','artpaper_gold']) c
    left join eligible_unfiltered w on c=any(w.categories) group by c
  ) category_counts)
 ) into v_result;
 return v_result;
end $function$;

notify pgrst, 'reload schema';
