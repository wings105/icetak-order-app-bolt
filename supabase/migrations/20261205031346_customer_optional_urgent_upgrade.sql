CREATE OR REPLACE FUNCTION public.icetak_smart_all_draft_plan(p_work jsonb, p_delivery text, p_state text, p_postcode text, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare context jsonb;it jsonb;n jsonb;u jsonb;normal jsonb:='[]';faster jsonb:='[]';chosen jsonb;ns jsonb;fs jsonb;sel jsonb;upgrade_plans jsonb:='[]';upgrade_sel jsonb;v jsonb;can_upgrade boolean;applied boolean;force_urgent boolean:=coalesce(p_work->>'customer_force_urgent','false')='true';at_time timestamptz:=now();today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;fee numeric;
begin
 if p_work->>'smart_scheduling_mode' is distinct from 'auto' or coalesce(p_work->>'combine_with_order_id','')<>'' or jsonb_typeof(p_work->'items') is distinct from 'array' or jsonb_array_length(p_work->'items') not between 1 and 50 then raise exception 'smart_ineligible_draft';end if;
 if p_date is not null and (p_date<today or p_date>today+365) then raise exception 'required_date_out_of_range';end if;
 context:=public.icetak_smart_product_context(p_delivery,p_state,p_postcode,at_time);
 if context is null then raise exception 'smart_unknown_address';end if;
 fee:=case when p_work->>'free_shipping'='true' then 0 when p_delivery='spx' then 4.50 when p_delivery='jnt' then 5.90 else 6.90 end;
 for it in select value from jsonb_array_elements(p_work->'items') loop
 n:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Pre-order')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Pre-order'),'qty',(it->>'qty')::int);
 u:=n;
 if p_date is not null and (n#>>'{selected,arrivalEnd}')::date>p_date and n->>'kind'<>'printed' then
   u:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Urgent')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Urgent'),'qty',(it->>'qty')::int);
   if (u#>>'{selected,arrivalEnd}')::date >= (n#>>'{selected,arrivalEnd}')::date and (u#>>'{selected,arrivalStart}')::date >= (n#>>'{selected,arrivalStart}')::date then u:=n;end if;
 end if;
 v:=n;
 if n->>'kind'<>'printed'  and n->>'process'='Pre-order' then
 v:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Urgent')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Urgent'),'qty',(it->>'qty')::int);
 if (v#>>'{selected,arrivalEnd}')::date >= (n#>>'{selected,arrivalEnd}')::date and (v#>>'{selected,arrivalStart}')::date >= (n#>>'{selected,arrivalStart}')::date then v:=n;end if;
 end if;
 upgrade_plans:=upgrade_plans||jsonb_build_array(v);
 normal:=normal||jsonb_build_array(n);faster:=faster||jsonb_build_array(u);
 end loop;
 ns:=public.icetak_smart_combine_plans(normal,p_date,fee);fs:=public.icetak_smart_combine_plans(faster,p_date,fee);
 if p_date is null or ns->>'risk'='safe' or ((fs->>'arrivalEnd')::date >= (ns->>'arrivalEnd')::date and (fs->>'arrivalStart')::date >= (ns->>'arrivalStart')::date) then chosen:=normal;sel:=ns;else chosen:=faster;sel:=fs;end if;
 upgrade_sel:=public.icetak_smart_combine_plans(upgrade_plans,p_date,fee);
 can_upgrade:=sel->>'service'='standard' and upgrade_sel->>'service'='express' and ((upgrade_sel->>'arrivalStart')::date<(sel->>'arrivalStart')::date or (upgrade_sel->>'arrivalEnd')::date<(sel->>'arrivalEnd')::date);
 applied:=can_upgrade and force_urgent;
 if applied then chosen:=upgrade_plans;sel:=upgrade_sel;end if;
 return (context-'acrylicLoad')||jsonb_build_object('asOf',at_time,'requiredDate',p_date,'load',context->>'acrylicLoad','standard',ns,'express',fs,'selected',sel,'itemPlans',chosen,'waitingReview',sel->'waitingReview','canConfirm',true,'urgentUpgradeAvailable',can_upgrade,'urgentUpgradeApplied',applied,'urgentUpgradeAdditionalSen',case when can_upgrade then (upgrade_sel->>'totalSen')::numeric-(ns->>'totalSen')::numeric else 0 end,'requiresRiskAcknowledgement',sel->>'risk' in ('risk','late'),'sameDayTarget',sel->>'service'='express' and (sel->>'dispatchStart')::date=today and sel->>'waitingReview'='false');
end $function$;
CREATE OR REPLACE FUNCTION public.icetak_direct_product_quote_internal(p_items jsonb, p_delivery text, p_state text, p_postcode text, p_date date, p_force_urgent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare context jsonb;it jsonb;cat jsonb;canonical jsonb;slug text;n jsonb;u jsonb;normal jsonb:='[]';faster jsonb:='[]';chosen jsonb;ns jsonb;fs jsonb;sel jsonb;upgrade_plans jsonb:='[]';upgrade_sel jsonb;v jsonb;can_upgrade boolean;applied boolean;force_urgent boolean:=p_force_urgent is true;at_time timestamptz:=now();today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;fee numeric;qty int;price numeric;fp text;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 or octet_length(p_items::text)>300000 then raise exception 'smart_invalid_items';end if;
 if p_date is not null and (p_date<today or p_date>today+365) then raise exception 'required_date_out_of_range';end if;
 context:=public.icetak_smart_product_context(p_delivery,p_state,p_postcode,at_time);
 if context is null then return jsonb_build_object('status','unknown_address');end if;
 fee:=case p_delivery when 'spx' then 4.50 when 'jnt' then 5.90 when 'ninja' then 6.90 end;
 for it in select value from jsonb_array_elements(p_items) loop
 if coalesce(it->>'qty','') !~ '^[1-9][0-9]{0,3}$' then raise exception 'smart_invalid_qty';end if;qty:=(it->>'qty')::int;
 slug:=nullif(trim(coalesce(it->>'catalogSlug',it->>'catalog_slug','')),'');
 if slug is not null then
 cat:=public.icetak_validate_catalog_selection(slug,coalesce(it->>'wordingMode',it->>'wording_mode',''),coalesce(it->>'customText',it->>'custom_text',it->>'wording',''),coalesce(it->>'sizeCode',it->>'size_code',it->>'size',''));
 cat:=public.icetak_catalog_item_details(cat,it);
 canonical:=jsonb_build_object('k',cat->>'product_type','review_required',coalesce((cat->>'review_required')::boolean,false));
 price:=(cat->>'price')::numeric;
 if price is null or price<=0 then raise exception 'smart_invalid_catalog_price';end if;
 n:=public.icetak_smart_product_plan(canonical,context,p_date,at_time,coalesce(cat#>>'{customization,admin_process}','Pre-order'))||jsonb_build_object('unitPrice',price,'qty',qty,'catalogFixed',true);
 if n is null then raise exception 'smart_unknown_product';end if;u:=n;
 else
 n:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Pre-order')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Pre-order'),'qty',qty,'catalogFixed',false);u:=n;
 if p_date is not null and (n#>>'{selected,arrivalEnd}')::date>p_date and n->>'kind'<>'printed' then
 u:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Urgent')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Urgent'),'qty',qty,'catalogFixed',false);
 if (u#>>'{selected,arrivalEnd}')::date>=(n#>>'{selected,arrivalEnd}')::date and (u#>>'{selected,arrivalStart}')::date>=(n#>>'{selected,arrivalStart}')::date then u:=n;end if;
 end if;
 end if;
 v:=n;
 if n->>'kind'<>'printed' and coalesce(n->>'catalogFixed','false')='false' and n->>'process'='Pre-order' then
 v:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Urgent')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Urgent'),'qty',(it->>'qty')::int,'catalogFixed',false);
 if (v#>>'{selected,arrivalEnd}')::date >= (n#>>'{selected,arrivalEnd}')::date and (v#>>'{selected,arrivalStart}')::date >= (n#>>'{selected,arrivalStart}')::date then v:=n;end if;
 end if;
 upgrade_plans:=upgrade_plans||jsonb_build_array(v);
 normal:=normal||jsonb_build_array(n);faster:=faster||jsonb_build_array(u);
 end loop;
 ns:=public.icetak_smart_combine_plans(normal,p_date,fee);fs:=public.icetak_smart_combine_plans(faster,p_date,fee);
 if p_date is null or ns->>'risk'='safe' or ((fs->>'arrivalEnd')::date>=(ns->>'arrivalEnd')::date and (fs->>'arrivalStart')::date>=(ns->>'arrivalStart')::date) then chosen:=normal;sel:=ns;else chosen:=faster;sel:=fs;end if;
 upgrade_sel:=public.icetak_smart_combine_plans(upgrade_plans,p_date,fee);
 can_upgrade:=sel->>'service'='standard' and upgrade_sel->>'service'='express' and ((upgrade_sel->>'arrivalStart')::date<(sel->>'arrivalStart')::date or (upgrade_sel->>'arrivalEnd')::date<(sel->>'arrivalEnd')::date);
 applied:=can_upgrade and force_urgent;
 if applied then chosen:=upgrade_plans;sel:=upgrade_sel;end if;
 fp:=md5(jsonb_build_object('items',p_items,'delivery',p_delivery,'state',p_state,'postcode',p_postcode,'requiredDate',p_date,'plans',chosen,'total',sel->'totalSen')::text);
 return (sel-'productionDueDate')||jsonb_build_object('status','ok','paymentDate',today,'requiredDate',p_date,'transitDays',context->'transitDays','etaSource',context->>'etaSource','items',chosen,'fingerprint',fp,'canConfirm',true,'urgentUpgradeAvailable',can_upgrade,'urgentUpgradeApplied',applied,'urgentUpgradeAdditionalSen',case when can_upgrade then (upgrade_sel->>'totalSen')::numeric-(ns->>'totalSen')::numeric else 0 end,'requiresRiskAcknowledgement',sel->>'risk' in ('risk','late'));
end $function$;

revoke all on function public.icetak_direct_product_quote_internal(jsonb,text,text,text,date,boolean) from public,anon,authenticated;
grant execute on function public.icetak_direct_product_quote_internal(jsonb,text,text,text,date,boolean) to service_role;
create or replace function public.icetak_direct_product_quote_internal(p_items jsonb,p_delivery text,p_state text,p_postcode text,p_date date)
returns jsonb language sql stable set search_path=public,pg_temp as $$ select public.icetak_direct_product_quote_internal(p_items,p_delivery,p_state,p_postcode,p_date,false); $$;
create or replace function public.icetak_direct_checkout_quote_v2(p_items jsonb,p_delivery text,p_state text,p_postcode text,p_date date,p_force_urgent boolean)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$ select public.icetak_direct_product_quote_internal(p_items,p_delivery,p_state,p_postcode,p_date,p_force_urgent); $$;
revoke all on function public.icetak_direct_checkout_quote_v2(jsonb,text,text,text,date,boolean) from public;
grant execute on function public.icetak_direct_checkout_quote_v2(jsonb,text,text,text,date,boolean) to anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.icetak_direct_checkout_commit_internal(p_payload jsonb, p_fingerprint text, p_risk_ack boolean, p_session text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare receipt public.smart_direct_checkout_receipts%rowtype;req uuid;h text;customer jsonb;ctx record;address public.customer_addresses%rowtype;address_id uuid;delivery text;d date;quote jsonb;it jsonb;plan jsonb;n int:=0;items jsonb:='[]';prepared jsonb;r jsonb;oid uuid;owner_key text:='guest';
begin
 req:=nullif(p_payload->>'checkout_request_id','')::uuid;
 if req is null or p_fingerprint is null or p_fingerprint!~'^[a-f0-9]{32}$' or coalesce(p_payload->>'consent','false')<>'true' then raise exception 'smart_invalid_checkout';end if;
 delivery:=lower(coalesce(p_payload->>'delivery',''));if delivery not in ('spx','jnt','ninja') then raise exception 'smart_invalid_courier';end if;
 d:=nullif(p_payload->>'date_need','')::date;
 if p_session is not null then
 select * into ctx from public.icetak_customer_session_context(p_session);if ctx.session_id is null then raise exception 'Customer session expired';end if;
 address_id:=nullif(p_payload->>'address_id','')::uuid;
 select * into address from public.customer_addresses where id=address_id and customer_master_id=ctx.customer_master_id and archived_at is null and customer_confirmed_at is not null;
 if not found then raise exception 'Sila semak dan sahkan address sebelum checkout';end if;
 customer:=jsonb_build_object('name',address.recipient_name,'phone',address.phone,'address_line1',address.address_line1,'address_line2',address.address_line2,'city',address.city,'postcode',address.postcode,'state',address.state);owner_key:=ctx.customer_id::text;
 else customer:=coalesce(p_payload->'customer','{}');end if;
 h:=md5(jsonb_build_object('owner',owner_key,'items',p_payload->'items','customer',customer,'address_id',address_id,'delivery',delivery,'requiredDate',d,'notify',coalesce((p_payload->>'notify_whatsapp')::boolean,true))::text);
 if p_payload->>'force_urgent'='true' then h:=md5(h||':force_urgent');end if;
 perform pg_advisory_xact_lock(hashtextextended('smart-direct:'||req::text,0));
 select * into receipt from public.smart_direct_checkout_receipts where request_id=req;
 if found then if receipt.payload_hash<>h then raise exception 'CHECKOUT_REQUEST_REUSED';end if;return receipt.result||jsonb_build_object('duplicate',true);end if;
 quote:=public.icetak_direct_product_quote_internal(p_payload->'items',delivery,customer->>'state',customer->>'postcode',d,coalesce(p_payload->>'force_urgent','false')='true');
 if quote->>'status'<>'ok' or quote->>'canConfirm'<>'true' or (quote->>'requiresRiskAcknowledgement'='true' and p_risk_ack is distinct from true) then raise exception 'smart_schedule_unavailable';end if;
 if quote->>'fingerprint' is distinct from p_fingerprint then raise exception 'quote_changed';end if;
 for it in select value from jsonb_array_elements(p_payload->'items') loop
 plan:=quote->'items'->n;n:=n+1;
 it:=(it-'smart_schedule')||jsonb_build_object('price',(plan->>'unitPrice')::numeric,'process',plan->>'process','customization',(coalesce(it->'customization','{}')-'smart_schedule')||jsonb_build_object('admin_process',plan->>'process'));
 items:=items||jsonb_build_array(it);
 end loop;
 prepared:=jsonb_build_object('customer_token',p_payload->>'customer_token','customer',customer,'items',items,'date_need',coalesce(d,(quote->>'dispatchStart')::date),'delivery',delivery,'payment','QR Pay','total',(quote->>'totalSen')::numeric/100,'consent',true,'notify_whatsapp',coalesce((p_payload->>'notify_whatsapp')::boolean,true),'checkout_request_id',req);
 if p_session is null then r:=public.icetak_create_order(prepared);else r:=public.icetak_customer_checkout(p_session,prepared||jsonb_build_object('address_id',address_id));end if;
 oid:=nullif(r->>'order_db_id','')::uuid;
 if oid is null or (r->>'total')::numeric is distinct from (quote->>'totalSen')::numeric/100 then raise exception 'smart_checkout_total_mismatch';end if;
 insert into public.smart_direct_checkout_receipts(request_id,payload_hash,order_id,result,quote) values(req,h,oid,r,quote||jsonb_build_object('riskAcknowledged',p_risk_ack is true));
 return r;
end $function$;
