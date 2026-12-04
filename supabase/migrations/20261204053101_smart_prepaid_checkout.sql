
-- Service-only quote application. Customer never supplies item prices.
create or replace function public.icetak_smart_priced_work(p_work jsonb,p_schedule jsonb)
returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare i jsonb; items jsonb:='[]'; price numeric; proc text; sched jsonb; custom jsonb; need text;
begin
 if p_work->>'smart_scheduling_mode' is distinct from 'auto' then raise exception 'smart_not_enabled'; end if;
 if jsonb_typeof(p_work->'items') is distinct from 'array' or jsonb_array_length(p_work->'items')=0 then raise exception 'smart_invalid_items'; end if;
 if p_schedule->>'delivery' not in ('spx','jnt','ninja') or p_schedule->>'delivery' is null then raise exception 'smart_invalid_delivery'; end if;
 sched:=p_schedule->'selected';
 proc:=case sched->>'service' when 'standard' then 'Pre-order' when 'express' then 'Urgent' end;
 if proc is null or nullif(sched->>'dispatchStart','') is null then raise exception 'smart_invalid_schedule'; end if;
 if p_work->>'combine_with_order_id' is not null and p_work->>'combine_with_order_id'<>'' then raise exception 'smart_combined_order'; end if;
 for i in select value from jsonb_array_elements(p_work->'items') loop
   if coalesce(i->>'k',i->>'product_type','')<>'acrylic' or coalesce(i->>'is_custom_item','false')='true' or coalesce(i->>'seller_deal_price','')<>'' or coalesce(i#>>'{customization,manual_custom_item}','false')='true' or coalesce(i->>'product_id','')<>'' or coalesce(i->>'product_variant_id','')<>'' then raise exception 'smart_ineligible_item'; end if;
   price:=case i->>'size' when 'A7 Mini' then case when proc='Urgent' then 15 else 12 end when 'A6 Standard' then case when proc='Urgent' then 25 else 20 end when 'A5 Large' then case when proc='Urgent' then 40 else 35 end end;
   if price is null or coalesce(i->>'qty','') !~ '^[1-9][0-9]*$' then raise exception 'smart_invalid_item'; end if;
   custom:=coalesce(i->'customization','{}')||jsonb_build_object('admin_process',proc,'smart_schedule',p_schedule,'pricing',coalesce(i#>'{customization,pricing}','{}')||jsonb_build_object('catalog_price',price,'seller_deal_price',null,'price_source','catalog'));
   items:=items||jsonb_build_array(i||jsonb_build_object('process',proc,'price',price,'catalog_price',price,'seller_deal_price',null,'customization',custom));
 end loop;
 need:=coalesce(p_schedule->>'requiredDate',sched->>'dispatchStart');
 return p_work||jsonb_build_object('items',items,'date_need',need,'smart_schedule',p_schedule);
end $$;
revoke all on function public.icetak_smart_priced_work(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_smart_priced_work(jsonb,jsonb) to service_role;

create or replace function public.icetak_customer_confirm_smart_checkout(p_customer_token text,p_customer jsonb,p_delivery text,p_expected_version integer,p_schedule jsonb)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare d public.qrpay_order_drafts%rowtype; work jsonb; result jsonb;
begin
 select * into d from public.qrpay_order_drafts where customer_review_token=p_customer_token for update;
 if not found then raise exception 'draft_not_found'; end if;
 if d.order_id is not null or (d.payment_required and d.customer_status in ('confirmed','awaiting_payment')) then
   return public.icetak_customer_confirm_checkout(p_customer_token,p_customer,p_delivery,p_expected_version,'customer-link');
 end if;
 if p_expected_version is null or d.version<>p_expected_version then raise exception 'quote_changed'; end if;
 if d.admin_approved_at is null or d.status<>'ready_customer' or d.customer_status not in ('ready','not_sent') or d.payment_mode<>'prepaid' or not d.payment_required or d.payment_status<>'unpaid' or d.source_type='qrpay_payment' or d.combine_with_order_id is not null then raise exception 'smart_ineligible_draft'; end if;
 if p_delivery not in ('spx','jnt','ninja') or p_schedule->>'delivery' is distinct from p_delivery or p_schedule->>'canConfirm' is distinct from 'true' then raise exception 'smart_schedule_unavailable'; end if;
 work:=public.icetak_smart_priced_work(d.working_draft,p_schedule);
 update public.qrpay_order_drafts set working_draft=work where id=d.id;
 result:=public.icetak_customer_confirm_checkout(p_customer_token,p_customer,p_delivery,p_expected_version,'customer-link');
 insert into public.qrpay_order_draft_events(draft_id,event_type,actor,before_data,after_data,metadata) values(d.id,'smart_schedule_locked','customer-link',d.working_draft,work,jsonb_build_object('schedule',p_schedule));
 return result;
end $$;
revoke all on function public.icetak_customer_confirm_smart_checkout(text,jsonb,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_customer_confirm_smart_checkout(text,jsonb,text,integer,jsonb) to service_role;
