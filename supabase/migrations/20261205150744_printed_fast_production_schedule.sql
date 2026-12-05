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
 if p_date is not null and (n#>>'{selected,arrivalEnd}')::date>p_date then
 u:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Urgent')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Urgent'),'qty',qty,'catalogFixed',false);
 if (u#>>'{selected,arrivalEnd}')::date>=(n#>>'{selected,arrivalEnd}')::date and (u#>>'{selected,arrivalStart}')::date>=(n#>>'{selected,arrivalStart}')::date then u:=n;end if;
 end if;
 end if;
 v:=n;
 if coalesce(n->>'catalogFixed','false')='false' and n->>'process'='Pre-order' then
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
 if p_date is not null and (n#>>'{selected,arrivalEnd}')::date>p_date then
   u:=public.icetak_smart_product_plan(it,context,p_date,at_time,'Urgent')||jsonb_build_object('unitPrice',public.icetak_smart_product_unit_price(it,'Urgent'),'qty',(it->>'qty')::int);
   if (u#>>'{selected,arrivalEnd}')::date >= (n#>>'{selected,arrivalEnd}')::date and (u#>>'{selected,arrivalStart}')::date >= (n#>>'{selected,arrivalStart}')::date then u:=n;end if;
 end if;
 v:=n;
 if n->>'process'='Pre-order' then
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

CREATE OR REPLACE FUNCTION public.icetak_smart_product_plan(p_item jsonb, p_context jsonb, p_date date, p_at timestamp with time zone, p_process text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k text:=public.icetak_smart_kind(coalesce(p_item->>'k',p_item->>'product_type'));review boolean;urgent boolean;offsets jsonb;locked jsonb;proc text;
begin
 if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') or p_context is null then return null;end if;
 review:=coalesce(p_item->>'review','')='Need Review' or coalesce(p_item->>'review_required','')='true' or (k='printed' and coalesce(p_item->>'review','')='' and p_item->>'review_required' is null);
 urgent:=lower(coalesce(p_process,''))='urgent';
 proc:=case when urgent then 'Urgent' else 'Pre-order' end;
 offsets:=case when urgent then '[0,1]'::jsonb when k in ('acrylic','mirror') then '[2,3]'::jsonb when k='printed' and review then '[1,1]'::jsonb when k='printed' then '[0,1]'::jsonb when review then '[1,2]'::jsonb else '[0,1]'::jsonb end;
 locked:=(p_context-'acrylicLoad')||jsonb_build_object('kind',k,'requiredDate',p_date,'load',coalesce(p_context->>'acrylicLoad','busy'),'productionOffsets',offsets,'printedFastPolicy',k='printed','reviewRequired',review,'process',proc,'selected',jsonb_build_object('service',case when urgent then 'express' else 'standard' end));
 return public.icetak_smart_retime_schedule(locked,p_at,review,null)-'actualPaymentAt';
end $function$;

CREATE OR REPLACE FUNCTION public.icetak_smart_product_unit_price(p_item jsonb, p_process text)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k text:=public.icetak_smart_kind(coalesce(p_item->>'k',p_item->>'product_type'));sz text:=coalesce(p_item->>'size','');sty text:=coalesce(p_item->>'style','');rev text:=case when p_item->>'review'='Need Review' or p_item->>'review_required'='true' then 'Need Review' else 'No Review' end;
 es text;ws text;shape text;qty text:=p_item->>'qty';v numeric;
begin
 if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') or coalesce(p_item->>'is_custom_item','false')='true' or coalesce(p_item#>>'{customization,manual_custom_item}','false')='true' or coalesce(p_item->>'seller_deal_price','')<>'' or coalesce(p_item->>'product_id','')<>'' or coalesce(p_item->>'product_variant_id','')<>'' or coalesce(p_item->>'catalog_slug',p_item->>'catalogSlug','')<>'' or coalesce(qty,'') !~ '^[1-9][0-9]{0,3}$' then raise exception 'smart_ineligible_item';end if;
 if p_process not in ('Pre-order','Urgent') then raise exception 'smart_invalid_process';end if;
 if k in ('acrylic','mirror') and sz not in ('A7 Mini','A6 Standard','A5 Large') then raise exception 'smart_invalid_size';end if;
 if k='printed' and sz<>'1 pc' then raise exception 'smart_invalid_size';end if;
 if k='edible' and sz not in ('3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch','A6','A5','A4','Cupcake') then raise exception 'smart_invalid_size';end if;
 if k='wafer' and sz not in ('3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch','8 inch','A6','A5','A4') then raise exception 'smart_invalid_size';end if;
 if k='burnaway' then
 es:=p_item#>>'{customization,layers,edible,size}';ws:=p_item#>>'{customization,layers,wafer,size}';shape:=coalesce(p_item#>>'{customization,shape}',sty);
 if es is null or ws is null or es not in ('3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch') or ws not in ('3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch','8 inch') or shape not in ('Round / Bulat','Square / Petak','Love Shape / Hati') then raise exception 'smart_invalid_burnaway_layers';end if;
 return public.icetak_quick_order_price('edible','Pre-order',es,shape,'No Review')+public.icetak_quick_order_price('wafer','Pre-order',ws,shape,'No Review');
 end if;
 v:=public.icetak_quick_order_price(k,p_process,sz,sty,rev);
 if v is null or v<=0 then raise exception 'smart_invalid_price';end if;
 return v;
end $function$;

CREATE OR REPLACE FUNCTION public.icetak_smart_retime_schedule(p_locked jsonb, p_paid timestamp with time zone, p_review boolean, p_approved timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s jsonb:=p_locked->'selected'; v_local_time timestamp; day0 date; base date; a date; b date; e date; l date; need date; h jsonb; extra int; start_extra int; lo int; hi int; urgent boolean; waiting boolean; risk text;
begin
 if p_paid is null or s->>'service' not in ('standard','express') or s->>'service' is null or p_locked->>'delivery' not in ('spx','jnt','ninja') or p_locked->>'region' not in ('west','east') then raise exception 'smart_invalid_locked_schedule';end if;
 if p_approved is not null and (not p_review or p_approved<p_paid) then raise exception 'smart_invalid_approval';end if;
 h:=coalesce(p_locked->'holidays','[]');
 lo:=(p_locked#>>'{transitDays,0}')::int;hi:=(p_locked#>>'{transitDays,1}')::int;
 if lo is null or hi is null or lo<1 or hi<lo or hi>60 then raise exception 'smart_invalid_transit';end if;
 v_local_time:=coalesce(p_approved,p_paid) at time zone 'Asia/Kuala_Lumpur';
 day0:=v_local_time::date; if v_local_time::time>=time '12:00' then day0:=day0+1;end if;
 base:=public.icetak_smart_workday(day0,h,0);
 extra:=case p_locked->>'load' when 'normal' then 0 when 'peak' then 2 else 1 end;
 urgent:=s->>'service'='express';waiting:=p_review and p_approved is null;
 -- Busy extends the upper estimate, not the earliest urgent target. Peak and waiting review retain their buffer.
 start_extra:=case when urgent and not waiting and p_locked->>'load'='busy' then 0 else extra end;
 if p_locked->>'schemaVersion'='2' and p_locked->>'printedFastPolicy'='true' and p_locked->>'kind'='printed' then
   a:=public.icetak_smart_workday(base,h,case when p_locked->>'load'='peak' then 2 else 0 end+case when waiting and not urgent then 1 else 0 end);
   b:=public.icetak_smart_workday(base,h,1+case when p_locked->>'load'='peak' then 2 when p_locked->>'load'='busy' and not urgent then 1 else 0 end+case when waiting then 1 else 0 end);
 elsif p_locked->>'schemaVersion'='2' then
   if jsonb_typeof(p_locked->'productionOffsets') is distinct from 'array' or jsonb_array_length(p_locked->'productionOffsets')<>2 then raise exception 'smart_invalid_offsets';end if;
   a:=public.icetak_smart_workday(base,h,start_extra+(p_locked#>>'{productionOffsets,0}')::int);
   b:=public.icetak_smart_workday(base,h,extra+(p_locked#>>'{productionOffsets,1}')::int+case when waiting then 1 else 0 end);
 else
   a:=public.icetak_smart_workday(base,h,start_extra+case when urgent then 0 else 2 end);
   b:=public.icetak_smart_workday(base,h,extra+case when urgent then 1 else 3 end+case when waiting then 1 else 0 end);
 end if;
 e:=a+lo;l:=b+hi;need:=nullif(p_locked->>'requiredDate','')::date;
 risk:=case when need is null then 'no_deadline' when l<=need then 'safe' when e<=need then 'risk' else 'late' end;
 return p_locked||jsonb_build_object('actualPaymentAt',p_paid,'approvedAt',p_approved,'waitingReview',waiting,'selected',s||jsonb_build_object('dispatchStart',a,'dispatchEnd',b,'arrivalStart',e,'arrivalEnd',l,'productionDueDate',a,'risk',risk));
end $function$;
