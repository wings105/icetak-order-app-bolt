-- Add-on operations are reachable only via permission-checked Edge Functions.
-- Original orders and legacy groups are not backfilled.
create table public.icetak_addon_booking_claims (
 order_id uuid primary key references public.orders(id),
 request_id text not null,
 claimed_at timestamptz not null default now()
);
alter table public.icetak_addon_booking_claims enable row level security;
revoke all on table public.icetak_addon_booking_claims from public,anon,authenticated;
grant select,insert,delete on table public.icetak_addon_booking_claims to service_role;

create function public.icetak_addon_phone(v text) returns text
language sql immutable set search_path to 'pg_catalog' as $$
 select case when x ~ '^01[0-9]{8,9}$' then '6'||x when x ~ '^601[0-9]{8,9}$' then x else null end
 from (select regexp_replace(coalesce(v,''),'[^0-9]','','g') x) q;
$$;

create function public.icetak_addon_delivery(v text) returns text
language sql immutable set search_path to 'pg_catalog' as $$
 select case lower(btrim(coalesce(v,'')))
   when 'pickup' then 'pickup' when 'spx' then 'spx' when 'jnt' then 'jnt'
   when 'j&t' then 'jnt' when 'ninja' then 'ninja' when 'ninjavan' then 'ninja'
 end
$$;

create function public.icetak_admin_addon_parent(p_order_no text) returns jsonb
language sql stable set search_path to 'public','pg_temp' as $$
 select jsonb_build_object(
  'id',o.id,'order_no',o.order_no,'date_need',o.date_need,'delivery',d.code,
  'customer',jsonb_build_object('name',o.delivery_name,'phone',public.icetak_addon_phone(o.delivery_phone),
    'address_line1',coalesce(o.delivery_address,''),'postcode',coalesce(o.delivery_postcode,''),'city',coalesce(o.delivery_city,''),'state',coalesce(o.delivery_state,'')),
  'can_combine',coalesce(
     lower(coalesce(o.payment_status,''))='paid'
     and o.pickup_collected_at is null and o.delivered_at is null
     and nullif(btrim(o.tracking),'') is null and nullif(btrim(o.connote_url),'') is null
     and lower(concat_ws(' ',o.status,o.admin_status,o.shipment_status_group,o.fulfillment_stage))!~ '(shipped|booking|booked|transit|deliver|collected|complet|cancel|archive|return|refun|handover|picked.?up|ready.?for.?pickup)'
     and not exists(select 1 from public.fulfillment_group_orders a where a.order_id=o.id and a.role='addon')
     and not exists(select 1 from public.icetak_addon_booking_claims k where k.order_id=o.id)
     and not exists(select 1 from public.shipments s where s.order_id=o.id and s.archived_at is null and s.cancelled_at is null)
     and (d.code='pickup' or (length(btrim(o.delivery_address))>=3 and o.delivery_postcode~'^[0-9]{5}$' and length(btrim(o.delivery_city))>=2 and length(btrim(o.delivery_state))>=2)),false))
 from public.orders o
 join public.customers cm on cm.id=o.customer_id and public.icetak_addon_phone(cm.phone)=public.icetak_addon_phone(o.delivery_phone)
 cross join lateral (select public.icetak_addon_delivery(coalesce(nullif(o.delivery_method,''),o.delivery)) code) d
 where o.order_no=p_order_no and o.order_no ~ '^IC[0-9]{6}-[0-9]+$' and d.code is not null
 and o.customer_id is not null and nullif(btrim(o.delivery_name),'') is not null
 and public.icetak_addon_phone(o.delivery_phone) is not null
 and coalesce(o.source,'') !~* 'shopee|tiktok|lazada'
 and (select count(*) from public.orders z where z.order_no=o.order_no)=1;
$$;

create function public.icetak_admin_addon_bank(p_transaction_id text) returns jsonb
language sql stable set search_path to 'public','pg_temp' as $$
 select jsonb_build_object('transaction_id',u.transaction_id,'amount',u.amount,'paid_at',coalesce(u.paid_at,u.created_at),'sender_name',u.sender_name)
 from public.unmatched_payment_transactions u
 where u.transaction_id=p_transaction_id and u.amount>0
   and (select count(*) from public.unmatched_payment_transactions x where x.transaction_id=p_transaction_id)=1
   and not exists(select 1 from public.payment_transactions p where p.transaction_id=p_transaction_id)
   and not exists(select 1 from public.payment_sessions s where s.transaction_id=p_transaction_id)
   and not exists(select 1 from public.qrpay_order_drafts d where d.transaction_id=p_transaction_id and d.status<>'rejected');
$$;

create function public.icetak_check_addon_draft() returns trigger
language plpgsql set search_path to 'public','pg_temp' as $$
declare a jsonb; p jsonb; c jsonb; k text;
begin
 a:=new.working_draft->'icetak_addon';
 if tg_op='UPDATE' then
   if old.working_draft->'icetak_addon' is not null and old.working_draft->'icetak_addon' is distinct from a then
     raise exception 'addon_original_locked';
   end if;
   if old.order_id is not null then return new; end if;
 end if;
 if a is null then return new; end if;
 perform 1 from public.orders where id=(a->>'parent_id')::uuid for update;
 p:=public.icetak_admin_addon_parent(a->>'parent_no');
 if p is null or p->>'id' is distinct from a->>'parent_id' then raise exception 'addon_original_unavailable'; end if;
 c:=new.working_draft->'customer';
 if public.icetak_addon_phone(c->>'phone') is distinct from p#>>'{customer,phone}' then raise exception 'addon_customer_mismatch'; end if;
 if a->>'combine'='true' then
   if p->>'can_combine' is distinct from 'true' then raise exception 'addon_parcel_locked'; end if;
   if new.working_draft->>'combine_with_order_id' is distinct from p->>'id'
      or new.working_draft->>'delivery' is distinct from p->>'delivery'
      or coalesce((new.working_draft->>'delivery_fee')::numeric,0)<>0
      or coalesce(new.shipping_fee,0)<>0 then raise exception 'addon_delivery_mismatch'; end if;
   foreach k in array array['address_line1','postcode','city','state','name'] loop
     if btrim(coalesce(c->>k,'')) is distinct from btrim(coalesce(p->'customer'->>k,'')) then raise exception 'addon_recipient_changed'; end if;
   end loop;
   if nullif(btrim(coalesce(c->>'address_line2','')),'') is not null then raise exception 'addon_recipient_changed'; end if;
 elsif new.combine_with_order_id is not null then
   raise exception 'addon_delivery_mismatch';
 end if;
 return new;
end
$$;
create trigger icetak_admin_addon_guard before insert or update of working_draft, order_id, combine_with_order_id,shipping_fee on public.qrpay_order_drafts
 for each row execute function public.icetak_check_addon_draft();

create function public.icetak_admin_confirm_addon_payment(p_transaction_id text,p_draft_id uuid,p_actor text)
returns jsonb language plpgsql set search_path to 'public','pg_temp' as $$
declare d public.qrpay_order_drafts%rowtype; b jsonb; r jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('admin-payment-link:'||p_transaction_id,0));
 select * into d from public.qrpay_order_drafts where id=p_draft_id for update;
 if not found or d.working_draft->'icetak_addon' is null then raise exception 'addon_draft_not_found'; end if;
 if d.order_id is not null and d.transaction_id=p_transaction_id then
  return jsonb_build_object('success',true,'duplicate',true,'order_db_id',d.order_id,'order_no',d.order_no);
 end if;
 b:=public.icetak_admin_addon_bank(p_transaction_id);
 if b is null or d.draft_total is null or (b->>'amount')::numeric<>d.draft_total then raise exception 'addon_payment_not_exact_or_unavailable'; end if;
 r:=public.icetak_admin_link_payment_to_draft_and_finalize(p_transaction_id,p_draft_id,p_actor,false);
 if coalesce(r->>'success','false')<>'true' then raise exception 'addon_payment_not_confirmed'; end if;
 return r;
end
$$;

create function public.icetak_customer_addon_summary(p_order_token text) returns jsonb
language sql stable set search_path to 'public','pg_temp' as $$
 with source as (select id,customer_id from public.orders where public_token=p_order_token and customer_id is not null),
 linked as (
   select d.order_id child,(d.working_draft#>>'{icetak_addon,parent_id}') parent,d.working_draft#>>'{icetak_addon,combine}'='true' shared
   from source s join public.qrpay_order_drafts d on d.order_id=s.id or d.working_draft#>>'{icetak_addon,parent_id}'=s.id::text
   where d.order_id is not null and d.working_draft ? 'icetak_addon'
 )
 select coalesce(jsonb_agg(jsonb_build_object('order_no',l.order_no,'status',l.status,'shared_delivery',q.shared,
   'items',coalesce((select jsonb_agg(jsonb_build_object('title',i.title,'qty',i.qty,'size',i.size) order by i.id)
                    from public.order_items i where i.order_id=l.id),'[]'::jsonb)) order by l.created_at,l.id),'[]'::jsonb)
 from source s join linked q on true
 join public.orders l on l.id<>s.id and l.customer_id=s.customer_id
  and (l.id::text=q.parent or l.id=q.child);
$$;

create function public.icetak_addon_shipping_context(p_order_id uuid) returns jsonb
language sql stable set search_path to 'public','pg_temp' as $$
 with root as (
  select coalesce((select g.master_order_id from public.fulfillment_group_orders go join public.fulfillment_groups g on g.id=go.fulfillment_group_id
    where go.order_id=p_order_id and exists(select 1 from public.qrpay_order_drafts d where d.order_id=p_order_id and d.working_draft#>>'{icetak_addon,combine}'='true')
    order by g.created_at desc limit 1),p_order_id) as id
 ), related as (
  select d.id,d.status,d.order_id,q.order_no,q.production_completed_at, q.fulfillment_stage, public.icetak_order_component_readiness(q.id) readiness
  from root r join public.qrpay_order_drafts d on d.working_draft#>>'{icetak_addon,parent_id}'=r.id::text
  left join public.orders q on q.id=d.order_id
  where d.working_draft#>>'{icetak_addon,combine}'='true' and d.status not in ('rejected','cancelled','expired')
    and (q.id is null or lower(coalesce(q.status,'')) not in ('cancelled','canceled'))
    -- Unpublished local drafts do not hold packing.
    and (d.order_id is not null or d.admin_approved_at is not null or d.payment_status in ('pending','paid','pending_review'))
 )
 select jsonb_build_object('master_id',r.id,'is_addon',r.id<>p_order_id,
  'master_no',(select order_no from public.orders where id=r.id),
  'master_ready',(select case when coalesce((state->>'total_components')::int,0)>0
       then coalesce(state->>'all_components_ready'='true',false)
       else o.production_completed_at is not null or lower(coalesce(o.fulfillment_stage,'')) in ('ready_to_ship','packed','ready_for_pickup') end
       from public.orders o cross join lateral (select public.icetak_order_component_readiness(o.id) state) x where o.id=r.id),
  'customer_master_shipping',r.id<>p_order_id and exists(
    select 1 from public.orders o join public.orders m on m.id=r.id and m.customer_id=o.customer_id where o.id=p_order_id),
  'pending',exists(select 1 from related where order_id is null),
  'has_addons',exists(select 1 from related),
  'ready',not exists(select 1 from related where order_id is null or
      (case when coalesce((readiness->>'total_components')::int,0)>0
       then (readiness->>'all_components_ready') is distinct from 'true'
       else production_completed_at is null and lower(coalesce(fulfillment_stage,'')) not in ('ready_to_ship','packed','ready_for_pickup') end)),
  'order_nos',coalesce((select jsonb_agg(order_no order by order_no) from related where order_id is not null),'[]'::jsonb))
 from root r;
$$;

-- Defense in depth for an alternate shipment writer; the shipping agent also
-- checks before contacting the courier, where a database rollback is not enough.
create function public.icetak_guard_addon_shipment() returns trigger
language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare c jsonb;
begin
 if new.order_id is null then return new; end if;
 if tg_op='UPDATE' then if new.order_id is not distinct from old.order_id then return new; end if; end if;
 perform 1 from public.orders where id=new.order_id for update;
 c:=public.icetak_addon_shipping_context(new.order_id);
 if c->>'is_addon'='true' then raise exception 'addon_book_master_only'; end if;
 if c->>'has_addons'='true' then
  if c->>'ready'<>'true' or c->>'master_ready'<>'true' then raise exception 'addon_packing_not_ready'; end if;
  if exists(select 1 from public.shipments s where s.order_id=new.order_id and s.archived_at is null and s.cancelled_at is null and s.id<>new.id) then
   raise exception 'addon_awb_already_exists';
  end if;
 end if;
 delete from public.icetak_addon_booking_claims where order_id=new.order_id;
 return new;
end
$$;
create trigger icetak_addon_ship_guard before insert or update of order_id on public.shipments
 for each row execute function public.icetak_guard_addon_shipment();

create function public.icetak_addon_claim_booking(p_order_id uuid,p_request_id text) returns jsonb
language plpgsql set search_path to 'public','pg_temp' as $$
declare o public.orders%rowtype; c jsonb; previous text;
begin
 select * into o from public.orders where id=p_order_id for update;
 if not found then return jsonb_build_object('allowed',false,'reason','ORDER_NOT_FOUND'); end if;
 c:=public.icetak_addon_shipping_context(p_order_id);
 if c->>'is_addon'='true' then return jsonb_build_object('allowed',false,'reason','ADDON_BOOK_MASTER_ONLY'); end if;
 if c->>'has_addons'='true' and (c->>'ready'<>'true' or
  c->>'master_ready'<>'true') then
   return jsonb_build_object('allowed',false,'reason','ADDON_PACKING_NOT_READY');
 end if;
 -- No behavior change for non-iCetak, unrelated courier traffic.
 if o.order_no !~ '^IC[0-9]{6}-[0-9]+$' or coalesce(o.source,'') ~* 'shopee|tiktok|lazada' then
   return jsonb_build_object('allowed',true);
 end if;
 if exists(select 1 from public.shipments where order_id=o.id and archived_at is null and cancelled_at is null) then
  return jsonb_build_object('allowed',false,'reason','AWB_ALREADY_EXISTS');
 end if;
 insert into public.icetak_addon_booking_claims(order_id,request_id) values(o.id,p_request_id)
 on conflict(order_id) do nothing returning request_id into previous;
 if previous is null then return jsonb_build_object('allowed',false,'reason','AWB_BOOKING_IN_PROGRESS_OR_RECONCILE'); end if;
 return jsonb_build_object('allowed',true);
end
$$;

revoke all on function public.icetak_addon_phone(text),public.icetak_addon_delivery(text),
 public.icetak_admin_addon_parent(text),public.icetak_admin_addon_bank(text),
 public.icetak_check_addon_draft(),public.icetak_admin_confirm_addon_payment(text,uuid,text),
 public.icetak_customer_addon_summary(text),public.icetak_addon_shipping_context(uuid),public.icetak_guard_addon_shipment(),public.icetak_addon_claim_booking(uuid,text)
 from public,anon,authenticated;
grant execute on function public.icetak_addon_phone(text),public.icetak_addon_delivery(text),public.icetak_admin_addon_parent(text),
 public.icetak_admin_addon_bank(text),public.icetak_admin_confirm_addon_payment(text,uuid,text),
 public.icetak_customer_addon_summary(text),public.icetak_addon_shipping_context(uuid),public.icetak_addon_claim_booking(uuid,text) to service_role;
