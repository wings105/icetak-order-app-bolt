-- Keep the exact ClickUp AI review flag separate from normalized customer review.
alter table public.ai_clickup_work_snapshots add column ai_design_ready boolean not null default false;

create function public.icetak_clickup_ai_design_ready(p_label text)
returns boolean language sql immutable parallel safe set search_path='' as $$
 select regexp_replace(regexp_replace(lower(coalesce(p_label,'')), '^[^a-z0-9]+|[^a-z0-9]+$', '', 'g'), '[[:space:]]+', ' ', 'g') = 'ai designed gpt'
$$;
revoke all on function public.icetak_clickup_ai_design_ready(text) from public, anon, authenticated;
grant execute on function public.icetak_clickup_ai_design_ready(text) to service_role;

CREATE OR REPLACE FUNCTION public.icetak_project_clickup_work(p_task jsonb, p_observed_at timestamp with time zone DEFAULT now())
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_id text:=nullif(p_task->>'id',''); v_field jsonb; v_opt jsonb; v_value text;
 v_ref text; v_order uuid; v_market uuid; v_component uuid; v_explicit text;
 v_map text:='unlinked'; v_status text; v_review text; v_scope text:='print';
 v_labels jsonb:='[]'; v_updated timestamptz; v_resolution record; v_count int;
begin
 -- Only full task snapshots from the production lists; minimal webhook patches cannot erase state.
 if v_id is null or jsonb_typeof(p_task->'custom_fields') is distinct from 'array'
    or coalesce(p_task#>>'{list,id}','') not in ('18375902','901612769752') then return false; end if;
 if coalesce(p_task->>'date_updated','') !~ '^\d{10,16}$' then return false; end if;
 if (p_task->>'date_updated')::numeric not between 946684800000 and 4102444800000 then return false; end if;
 v_updated:=to_timestamp((p_task->>'date_updated')::numeric/1000);
 if v_updated > p_observed_at + interval '10 minutes' then return false; end if;
 v_status:=coalesce(p_task#>>'{status,status}',case when jsonb_typeof(p_task->'status')='string' then p_task->>'status' end);
 for v_field in select value from jsonb_array_elements(p_task->'custom_fields') loop
  v_value:=nullif(trim(coalesce(v_field#>>'{value,id}',v_field->>'value')),'');
  case lower(trim(v_field->>'name'))
   when 'order id / customer name' then v_ref:=v_value;
   when 'webapp order id' then v_explicit:=v_value;
   when 'webapp component id' then
    if v_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_component:=v_value::uuid; end if;
   when 'review customer' then
    select coalesce(o->>'name',o->>'label') into v_review
    from jsonb_array_elements(coalesce(v_field#>'{type_config,options}','[]')) o
    where o->>'id'=v_value or o->>'orderindex'=v_value limit 1;
   when 'set' then
    if jsonb_typeof(v_field->'value')='array' then
     select coalesce(jsonb_agg(coalesce(o->>'label',o->>'name')),'[]') into v_labels
     from jsonb_array_elements(coalesce(v_field#>'{type_config,options}','[]')) o
     where (v_field->'value') ? (o->>'id');
    end if;
   when 'job' then
    if jsonb_typeof(v_field->'value')='array' then
     for v_opt in select o from jsonb_array_elements(coalesce(v_field#>'{type_config,options}','[]')) o where (v_field->'value') ? (o->>'id') loop
      v_value:=lower(coalesce(v_opt->>'label',v_opt->>'name',''));
      if v_value like '%acrylic%' then v_scope:='acrylic'; exit;
      elsif v_value like '%edible%' then v_scope:='edible';
      elsif v_value like '%wafer%' then v_scope:='wafer'; end if;
     end loop;
    end if;
   else null;
  end case;
 end loop;
 if v_explicit ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
  select id into v_order from orders where id=v_explicit::uuid;
  if v_order is not null then v_map:='webapp_id'; end if;
 end if;
 if v_order is null then
  select count(distinct order_id) into v_count from (
   select order_id from production_components where clickup_task_id=v_id
   union select order_id from clickup_tasks where clickup_task_id=v_id
   union select id from orders where clickup_order_task_id=v_id
  ) links;
  if v_count=1 then
   select order_id into v_order from (
    select order_id from production_components where clickup_task_id=v_id
    union select order_id from clickup_tasks where clickup_task_id=v_id
    union select id from orders where clickup_order_task_id=v_id
   ) links limit 1;
   v_map:='task_link';
  elsif v_count>1 then v_map:='conflict'; end if;
 end if;
 if v_order is null and v_map<>'conflict' and v_ref is not null then
  select count(*) into v_count from orders where upper(order_no)=upper(v_ref);
  if v_count=1 then select id into v_order from orders where upper(order_no)=upper(v_ref); v_map:='exact_reference';
  elsif v_count>1 then v_map:='conflict'; end if;
 end if;
 if v_ref is not null then
  select count(*) into v_count from marketplace_orders where upper(order_sn)=upper(v_ref);
  if v_count=1 then select id into v_market from marketplace_orders where upper(order_sn)=upper(v_ref);
  elsif v_count>1 then v_map:='conflict'; v_market:=null; end if;
  if v_order is null and v_market is not null and v_map<>'conflict' then v_map:='exact_reference'; end if;
 end if;
 -- Conflicting explicit/reference mapping fails closed. A real marketplace internal link is valid.
 if v_order is not null and v_market is not null and not exists(select 1 from marketplace_orders where id=v_market and internal_order_id=v_order) then
  v_map:='conflict'; v_order:=null; v_market:=null;
 end if;
 if v_order is not null and v_ref is not null and exists(select 1 from orders where upper(order_no)=upper(v_ref) and id<>v_order) then v_map:='conflict'; v_order:=null; v_market:=null; end if;
 if v_map='conflict' then v_order:=null; v_market:=null; end if;
 if v_component is not null and not exists(select 1 from production_components where id=v_component and order_id=v_order) then v_component:=null; end if;
 if v_component is null and v_order is not null then
  select id into v_component from production_components where order_id=v_order and clickup_task_id=v_id limit 1;
 end if;
 -- Literal production status identifies scope even when the legacy job field is absent.
 v_scope:=case lower(trim(v_status)) when 'design edible image' then 'edible' when 'edible image -printing' then 'edible' when 'acrylic' then 'acrylic' when 'wafer paper' then 'wafer' when 'design editing -topper' then 'print' else v_scope end;
 select * into v_resolution from clickup_resolve_progress(v_scope,v_status,v_review,null);
 if not v_resolution.matched and lower(trim(v_status)) in ('edible image -printing','ready stock') then
  v_resolution.matched:=true;
  v_resolution.progress_stage:=case when lower(trim(v_status))='ready stock' then 7 else 5 end;
  v_resolution.progress_percent:=case when lower(trim(v_status))='ready stock' then 100 else 67 end;
  v_resolution.customer_stage:=case when lower(trim(v_status))='ready stock' then 'Ready stock' else 'Production' end;
  v_resolution.review_status:='none';
 end if;
 insert into ai_clickup_work_snapshots(task_id,task_name,list_id,order_reference,order_id,marketplace_order_id,component_id,mapping_status,set_labels,clickup_status,review_status,customer_stage,progress_stage,progress_percent,rule_matched,normalized_review_state,source_updated_at,observed_at,ai_design_ready)
 values(v_id,p_task->>'name',p_task#>>'{list,id}',v_ref,v_order,v_market,v_component,v_map,v_labels,v_status,v_resolution.review_status,v_resolution.customer_stage,v_resolution.progress_stage,v_resolution.progress_percent,v_resolution.matched,v_resolution.normalized_review_state,v_updated,p_observed_at,public.icetak_clickup_ai_design_ready(v_review))
 on conflict(task_id) do update set task_name=excluded.task_name,list_id=excluded.list_id,order_reference=excluded.order_reference,
 order_id=excluded.order_id,marketplace_order_id=excluded.marketplace_order_id,component_id=excluded.component_id,mapping_status=excluded.mapping_status,set_labels=excluded.set_labels,
 clickup_status=excluded.clickup_status,review_status=excluded.review_status,customer_stage=excluded.customer_stage,progress_stage=excluded.progress_stage,progress_percent=excluded.progress_percent,rule_matched=excluded.rule_matched,
 normalized_review_state=excluded.normalized_review_state,ai_design_ready=excluded.ai_design_ready,
 change_requested_at=case
  when excluded.normalized_review_state='edit_requested' and coalesce(ai_clickup_work_snapshots.normalized_review_state,'none')<>'edit_requested'
   and ai_clickup_work_snapshots.progress_stage>=5 and excluded.source_updated_at>ai_clickup_work_snapshots.source_updated_at then excluded.source_updated_at
  when excluded.normalized_review_state='approved' or (excluded.clickup_status is distinct from ai_clickup_work_snapshots.clickup_status and excluded.progress_stage>=5) then null
  else ai_clickup_work_snapshots.change_requested_at end,
 source_updated_at=excluded.source_updated_at,observed_at=excluded.observed_at,projected_at=now()
 where (excluded.source_updated_at,excluded.observed_at)>=(ai_clickup_work_snapshots.source_updated_at,ai_clickup_work_snapshots.observed_at);
 return found;
end $function$;

CREATE OR REPLACE FUNCTION inbox_sync.task_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_old jsonb:='{}'; v_new jsonb:='{}';
begin
 if TG_OP<>'INSERT' then v_old:=to_jsonb(old);end if;
 if TG_OP<>'DELETE' then v_new:=to_jsonb(new);end if;
 if TG_OP='UPDATE' and not exists(
  select 1 from unnest(array['order_id','marketplace_order_id','component_id','status','clickup_status',
   'clickup_list_id','list_id','review_status','normalized_review_state','mapping_status','ai_design_ready']) k
  where v_old->k is distinct from v_new->k
 ) then return new;end if;
 insert into inbox_sync.jobs(source,order_id,requested_at)
 select source,id,clock_timestamp() from (
  select distinct 'direct'::text source,nullif(j->>'order_id','')::uuid id from (values(v_old),(v_new)) x(j)
  union
  select distinct 'marketplace',nullif(j->>'marketplace_order_id','')::uuid from (values(v_old),(v_new)) x(j)
 ) ids where id is not null
 on conflict(source,order_id) do update set requested_at=excluded.requested_at,
 status=case when inbox_sync.jobs.status='in_flight' then 'in_flight' else 'pending' end,
 attempts=case when inbox_sync.jobs.status='in_flight' then inbox_sync.jobs.attempts else 0 end,available_at=now();
 if TG_OP='DELETE' then return old;end if;
 return new;
end $function$;

-- The existing Inbox sync already copies the task's review_status into its cache.
-- Only expose this marker while the task is still in a design production status.
create or replace view public.ai_order_work_source as
 WITH task_rows AS (
         SELECT ai_clickup_work_snapshots.order_id,
            ai_clickup_work_snapshots.marketplace_order_id,
            jsonb_build_object('id', ai_clickup_work_snapshots.task_id, 'title', ai_clickup_work_snapshots.task_name, 'set_labels', ai_clickup_work_snapshots.set_labels, 'url', ('https://app.clickup.com/t/'::text || ai_clickup_work_snapshots.task_id), 'status', ai_clickup_work_snapshots.clickup_status, 'review_status', CASE WHEN ai_clickup_work_snapshots.ai_design_ready AND lower(trim(ai_clickup_work_snapshots.clickup_status)) IN ('new custom','design editing -topper','design edible image','acrylic','wafer paper') THEN 'Ai designed gpt' ELSE ai_clickup_work_snapshots.review_status END, 'stage', ai_clickup_work_snapshots.customer_stage, 'progress_stage', ai_clickup_work_snapshots.progress_stage, 'progress_percent', ai_clickup_work_snapshots.progress_percent, 'rule_matched', ai_clickup_work_snapshots.rule_matched, 'change_requested_at', ai_clickup_work_snapshots.change_requested_at, 'mapping', ai_clickup_work_snapshots.mapping_status, 'source_updated_at', ai_clickup_work_snapshots.source_updated_at, 'observed_at', ai_clickup_work_snapshots.observed_at, 'source', 'ClickUp') AS task
           FROM ai_clickup_work_snapshots
          WHERE (ai_clickup_work_snapshots.mapping_status <> 'conflict'::text)
        UNION ALL
         SELECT p.order_id,
            NULL::uuid AS uuid,
            jsonb_build_object('id', p.id, 'title', p.label, 'set_labels', jsonb_build_array(COALESCE(p.set_label, 'Komponen'::text)), 'url',
                CASE
                    WHEN (p.clickup_task_id IS NOT NULL) THEN ('https://app.clickup.com/t/'::text || p.clickup_task_id)
                    ELSE NULL::text
                END, 'status', p.clickup_status, 'review_status', p.review_status, 'stage', p.customer_stage, 'progress_stage', p.progress_stage, 'progress_percent', p.progress_percent, 'rule_matched', (p.progress_stage IS NOT NULL), 'mapping', 'component', 'source_updated_at', COALESCE(p.last_synced_at, p.updated_at), 'observed_at', p.last_synced_at, 'source', 'Production') AS jsonb_build_object
           FROM production_components p
          WHERE (NOT (EXISTS ( SELECT 1
                   FROM ai_clickup_work_snapshots s
                  WHERE ((s.order_id = p.order_id) AND ((s.component_id = p.id) OR (s.task_id = p.clickup_task_id))))))
        ), orders_source AS (
         SELECT o.id,
            'icetak'::text AS kind,
            o.order_no AS reference,
            o.status,
            o.payment_status,
            o.payment_method,
            (o.date_need)::timestamp with time zone AS deadline,
            o.delivery_method,
            o.tracking,
            o.tracking_link,
            o.courier,
            o.shipment_status,
            o.fulfillment_stage,
            o.updated_at AS source_updated_at,
            COALESCE(cm.admin_name_override, cm.display_name, c.name) AS customer_name,
            cm.id AS master_id,
            cm.primary_phone_normalized AS phone,
            NULL::text AS buyer_user_id,
            COALESCE(cm.primary_phone_normalized, c.name) AS chat_search,
            COALESCE(( SELECT jsonb_agg(t.task) AS jsonb_agg
                   FROM task_rows t
                  WHERE (t.order_id = o.id)), '[]'::jsonb) AS production_tasks,
            COALESCE(( SELECT jsonb_agg(jsonb_build_object('status', s.status, 'status_group', s.status_group, 'normalized_status', s.normalized_status, 'updated_at', s.updated_at, 'shipped_at', s.shipped_at, 'delivered_at', s.delivered_at)) AS jsonb_agg
                   FROM ( SELECT shipments.id,
                            shipments.order_id,
                            shipments.courier,
                            shipments.tracking_no,
                            shipments.tracking_link,
                            shipments.connote_url,
                            shipments.status,
                            shipments.status_group,
                            shipments.shipped_at,
                            shipments.delivered_at,
                            shipments.updated_at,
                            shipments.created_at,
                            shipments.provider,
                            shipments.provider_order_id,
                            shipments.reference,
                            shipments.service_provider,
                            shipments.quoted_amount,
                            shipments.charged_amount,
                            shipments.currency,
                            shipments.parcel_weight_kg,
                            shipments.parcel_length_cm,
                            shipments.parcel_width_cm,
                            shipments.parcel_height_cm,
                            shipments.recipient_snapshot,
                            shipments.sender_snapshot,
                            shipments.thermal_connote_url,
                            shipments.provider_payload,
                            shipments.booked_at,
                            shipments.cancelled_at,
                            shipments.archived_at,
                            shipments.awb_pdf_path,
                            shipments.awb_pdf_url,
                            shipments.awb_pdf_generated_at,
                            shipments.normalized_status,
                            shipments.awb_status,
                            shipments.awb_attempts,
                            shipments.awb_error,
                            shipments.awb_last_attempt_at,
                            shipments.awb_signed_url_expires_at,
                            shipments.public_tracking_token,
                            shipments.pod_status,
                            shipments.pod_count,
                            shipments.pod_archived_at,
                            shipments.pod_error,
                            shipments.recipient_phone,
                            shipments.recipient_name,
                            shipments.recipient_address_text
                           FROM shipments
                          WHERE (shipments.order_id = o.id)
                          ORDER BY shipments.updated_at DESC
                         LIMIT 1) s), '[]'::jsonb) AS logistics
           FROM ((orders o
             LEFT JOIN customers c ON ((c.id = o.customer_id)))
             LEFT JOIN customer_master cm ON ((cm.id = c.customer_master_id)))
        UNION ALL
         SELECT o.id,
            'shopee'::text,
            o.order_sn,
            o.current_status,
            o.payment_status,
            fin.payment_method,
                CASE
                    WHEN (o.ship_by_at > '2020-01-01 00:00:00+00'::timestamp with time zone) THEN o.ship_by_at
                    ELSE NULL::timestamp with time zone
                END AS "case",
            NULL::text,
            o_ship.tracking_number,
            NULL::text,
            o.courier_name,
            o_ship.shipment_status,
            o.fulfillment_status,
            COALESCE(o.latest_provider_update_at, o.updated_at) AS "coalesce",
            COALESCE(cm.admin_name_override, cm.display_name, o.buyer_username) AS "coalesce",
            cm.id,
            cm.primary_phone_normalized,
            o.buyer_user_id,
            o.buyer_username,
            COALESCE(( SELECT jsonb_agg(t.task) AS jsonb_agg
                   FROM task_rows t
                  WHERE (t.marketplace_order_id = o.id)), '[]'::jsonb) AS "coalesce",
            COALESCE(( SELECT jsonb_agg(jsonb_build_object('status', s.shipment_status, 'status_group', s.fulfillment_status, 'updated_at', s.updated_at, 'tracking_number', s.tracking_number)) AS jsonb_agg
                   FROM ( SELECT marketplace_shipments.id,
                            marketplace_shipments.order_id,
                            marketplace_shipments.provider,
                            marketplace_shipments.package_number,
                            marketplace_shipments.provider_forder_id,
                            marketplace_shipments.tracking_number,
                            marketplace_shipments.courier_name,
                            marketplace_shipments.shipment_status,
                            marketplace_shipments.fulfillment_status,
                            marketplace_shipments.logistics_channel_id,
                            marketplace_shipments.ship_by_at,
                            marketplace_shipments.return_code,
                            marketplace_shipments.last_event_at,
                            marketplace_shipments.raw_snapshot,
                            marketplace_shipments.created_at,
                            marketplace_shipments.updated_at
                           FROM marketplace_shipments
                          WHERE (marketplace_shipments.order_id = o.id)
                          ORDER BY COALESCE(marketplace_shipments.last_event_at, marketplace_shipments.updated_at) DESC
                         LIMIT 1) s), '[]'::jsonb) AS "coalesce"
           FROM ((((marketplace_orders o
             LEFT JOIN marketplace_customers mc ON ((mc.id = o.buyer_customer_id)))
             LEFT JOIN customer_master cm ON ((cm.id = mc.customer_master_id)))
             LEFT JOIN LATERAL ( SELECT marketplace_order_financials.payment_method
                   FROM marketplace_order_financials
                  WHERE (marketplace_order_financials.order_id = o.id)
                 LIMIT 1) fin ON (true))
             LEFT JOIN LATERAL ( SELECT marketplace_shipments.tracking_number,
                    marketplace_shipments.shipment_status
                   FROM marketplace_shipments
                  WHERE (marketplace_shipments.order_id = o.id)
                  ORDER BY COALESCE(marketplace_shipments.last_event_at, marketplace_shipments.updated_at) DESC
                 LIMIT 1) o_ship ON (true))
          WHERE (COALESCE((o.metadata ->> 'dashboard_excluded'::text), 'false'::text) <> 'true'::text)
        )
 SELECT id,
    kind,
    reference,
    status,
    payment_status,
    payment_method,
    deadline,
    delivery_method,
    tracking,
    tracking_link,
    courier,
    shipment_status,
    fulfillment_stage,
    source_updated_at,
    customer_name,
    master_id,
    phone,
    buyer_user_id,
    chat_search,
    production_tasks,
    logistics
   FROM orders_source;

-- Refresh recent mapped design tasks from the same task snapshots used by Task Workspace.
-- Updating the projection only enqueues the existing Inbox summary sync.
with candidates as materialized (
 select task_id from public.ai_clickup_work_snapshots
 where source_updated_at >= now() - interval '14 days'
  and mapping_status <> 'conflict' and (order_id is not null or marketplace_order_id is not null)
  and lower(trim(clickup_status)) in ('new custom','design editing -topper','design edible image','acrylic','wafer paper')
), ready as (
 select c.task_id from candidates c
 cross join lateral (
  select coalesce(e.raw_payload->'task',e.raw_payload#>'{data,task}',e.raw_payload->'current_task') as task
  from public.clickup_webhook_events e
  where e.task_id=c.task_id and jsonb_typeof(coalesce(e.raw_payload#>'{task,custom_fields}',e.raw_payload#>'{data,task,custom_fields}',e.raw_payload#>'{current_task,custom_fields}'))='array'
  order by e.task_updated_at desc nulls last,e.received_at desc limit 1
 ) raw
 cross join lateral jsonb_array_elements(raw.task->'custom_fields') cf
 cross join lateral jsonb_array_elements(case when jsonb_typeof(cf#>'{type_config,options}')='array' then cf#>'{type_config,options}' else '[]'::jsonb end) opt
 where cf->>'id'='01cec4ef-a30b-443d-a43a-9ab09835b78c'
  and coalesce(cf#>>'{value,id}',cf->>'value') in (opt->>'id',opt->>'orderindex')
  and public.icetak_clickup_ai_design_ready(coalesce(opt->>'name',opt->>'label'))
)
update public.ai_clickup_work_snapshots s set ai_design_ready=true
from ready where s.task_id=ready.task_id and not s.ai_design_ready;
