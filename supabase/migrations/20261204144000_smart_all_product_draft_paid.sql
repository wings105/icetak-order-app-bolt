create or replace function public.icetak_smart_retime_schedule(p_locked jsonb,p_paid timestamptz,p_review boolean,p_approved timestamptz default null)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare s jsonb:=p_locked->'selected'; v_local_time timestamp; day0 date; base date; a date; b date; e date; l date; need date; h jsonb; extra int; lo int; hi int; urgent boolean; waiting boolean; risk text;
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
 if p_locked->>'schemaVersion'='2' then
   if jsonb_typeof(p_locked->'productionOffsets') is distinct from 'array' or jsonb_array_length(p_locked->'productionOffsets')<>2 then raise exception 'smart_invalid_offsets';end if;
   a:=public.icetak_smart_workday(base,h,extra+(p_locked#>>'{productionOffsets,0}')::int);
   b:=public.icetak_smart_workday(base,h,extra+(p_locked#>>'{productionOffsets,1}')::int+case when waiting then 1 else 0 end);
 else
   a:=public.icetak_smart_workday(base,h,extra+case when urgent then 0 else 2 end);
   b:=public.icetak_smart_workday(base,h,extra+case when urgent then 1 else 3 end+case when waiting then 1 else 0 end);
 end if;
 e:=a+lo;l:=b+hi;need:=nullif(p_locked->>'requiredDate','')::date;
 risk:=case when need is null then 'no_deadline' when l<=need then 'safe' when e<=need then 'risk' else 'late' end;
 return p_locked||jsonb_build_object('actualPaymentAt',p_paid,'approvedAt',p_approved,'waitingReview',waiting,'selected',s||jsonb_build_object('dispatchStart',a,'dispatchEnd',b,'arrivalStart',e,'arrivalEnd',l,'productionDueDate',a,'risk',risk));
end $$;
revoke all on function public.icetak_smart_retime_schedule(jsonb,timestamptz,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.icetak_smart_retime_schedule(jsonb,timestamptz,boolean,timestamptz) to service_role;



-- Product-specific schedules and pricing. Preserve previous acrylic schema and manual quotations.
create or replace function public.icetak_smart_kind(p_kind text) returns text
language sql immutable set search_path=public,pg_temp as $$
select case when lower(coalesce(p_kind,'')) in ('topper','cake_topper') then 'printed' else lower(coalesce(p_kind,'')) end;
$$;
revoke all on function public.icetak_smart_kind(text) from public,anon,authenticated;
grant execute on function public.icetak_smart_kind(text) to service_role;

create or replace function public.icetak_smart_product_context(p_delivery text,p_state text,p_postcode text,p_at timestamptz)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare st text;region text;h jsonb;eta jsonb;today date:=(p_at at time zone 'Asia/Kuala_Lumpur')::date;
begin
 if p_delivery is null or p_delivery not in ('spx','jnt','ninja') or p_at is null then return null;end if;
 if coalesce(p_postcode,'') !~ '^[0-9]{5}$' then return null;end if;
 st:=regexp_replace(lower(left(coalesce(p_state,''),100)),'[^a-z]','','g');
 region:=case when st in ('sabah','sarawak','labuan','wplabuan','wilayahpersekutuanlabuan') and p_postcode::int>=87000 then 'east'
 when st in ('kelantan','terengganu','pahang','johor','kedah','perlis','perak','selangor','melaka','malacca','negerisembilan','pulaupinang','penang','kualalumpur','wpkualalumpur','wilayahpersekutuankualalumpur','putrajaya','wpputrajaya','wilayahpersekutuanputrajaya') and p_postcode::int<87000 then 'west' end;
 if region is null then return null;end if;
 select coalesce(jsonb_agg(work_date::text order by work_date),'[]'::jsonb) into h from public.print_desk_holidays where work_date>=today and work_date<=today+400;
 eta:=public.icetak_smart_transit_range(p_delivery,st,region);
 return jsonb_build_object('schemaVersion',2,'delivery',p_delivery,'region',region,'holidays',h,'transitDays',coalesce(eta->'days',case when region='east' then '[5,10]'::jsonb when p_delivery='jnt' then '[1,2]'::jsonb else '[1,3]'::jsonb end),'etaSource',coalesce(eta->>'source','fallback'),'acrylicLoad',coalesce(public.icetak_smart_load_status()->>'load','busy'));
end $$;
revoke all on function public.icetak_smart_product_context(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.icetak_smart_product_context(text,text,text,timestamptz) to service_role;

create or replace function public.icetak_smart_product_plan(p_item jsonb,p_context jsonb,p_date date,p_at timestamptz,p_process text)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare k text:=public.icetak_smart_kind(coalesce(p_item->>'k',p_item->>'product_type'));review boolean;urgent boolean;offsets jsonb;locked jsonb;proc text;
begin
 if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') or p_context is null then return null;end if;
 review:=coalesce(p_item->>'review','')='Need Review' or coalesce(p_item->>'review_required','')='true' or (k='printed' and coalesce(p_item->>'review','')='' and p_item->>'review_required' is null);
 urgent:=lower(coalesce(p_process,''))='urgent' and k<>'printed';
 proc:=case when urgent then 'Urgent' else 'Pre-order' end;
 offsets:=case when urgent then '[0,1]'::jsonb when k in ('acrylic','mirror','printed') then '[2,3]'::jsonb when review then '[1,2]'::jsonb else '[0,1]'::jsonb end;
 locked:=(p_context-'acrylicLoad')||jsonb_build_object('kind',k,'requiredDate',p_date,'load',case when k='acrylic' then p_context->>'acrylicLoad' else 'busy' end,'productionOffsets',offsets,'reviewRequired',review,'process',proc,'selected',jsonb_build_object('service',case when urgent then 'express' else 'standard' end));
 return public.icetak_smart_retime_schedule(locked,p_at,review,null)-'actualPaymentAt';
end $$;
revoke all on function public.icetak_smart_product_plan(jsonb,jsonb,date,timestamptz,text) from public,anon,authenticated;
grant execute on function public.icetak_smart_product_plan(jsonb,jsonb,date,timestamptz,text) to service_role;

-- All eligible legacy Quick Order items have an existing server-side price matrix.
-- Catalog SKU items and seller deal prices are intentionally not repriced.
create or replace function public.icetak_smart_product_unit_price(p_item jsonb,p_process text)
returns numeric language plpgsql immutable set search_path=public,pg_temp as $$
declare k text:=public.icetak_smart_kind(coalesce(p_item->>'k',p_item->>'product_type'));sz text:=coalesce(p_item->>'size','');sty text:=coalesce(p_item->>'style','');rev text:=case when p_item->>'review'='Need Review' or p_item->>'review_required'='true' then 'Need Review' else 'No Review' end;
 es text;ws text;shape text;qty text:=p_item->>'qty';v numeric;
begin
 if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') or coalesce(p_item->>'is_custom_item','false')='true' or coalesce(p_item#>>'{customization,manual_custom_item}','false')='true' or coalesce(p_item->>'seller_deal_price','')<>'' or coalesce(p_item->>'product_id','')<>'' or coalesce(p_item->>'product_variant_id','')<>'' or coalesce(p_item->>'catalog_slug',p_item->>'catalogSlug','')<>'' or coalesce(qty,'') !~ '^[1-9][0-9]{0,3}$' then raise exception 'smart_ineligible_item';end if;
 if p_process not in ('Pre-order','Urgent') or (k='printed' and p_process<>'Pre-order') then raise exception 'smart_invalid_process';end if;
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
end $$;
revoke all on function public.icetak_smart_product_unit_price(jsonb,text) from public,anon,authenticated;
grant execute on function public.icetak_smart_product_unit_price(jsonb,text) to service_role;

create or replace function public.icetak_smart_combine_plans(p_plans jsonb,p_date date,p_fee numeric)
returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare a date;b date;e date;l date;price numeric;urgent boolean;waiting boolean;risk text;
begin
 select max((v#>>'{selected,dispatchStart}')::date),max((v#>>'{selected,dispatchEnd}')::date),max((v#>>'{selected,arrivalStart}')::date),max((v#>>'{selected,arrivalEnd}')::date),sum(coalesce((v->>'unitPrice')::numeric,0)*coalesce((v->>'qty')::int,1)),bool_or(v->>'process'='Urgent'),bool_or(v->>'waitingReview'='true') into a,b,e,l,price,urgent,waiting from jsonb_array_elements(p_plans) v;
 risk:=case when p_date is null then 'no_deadline' when l<=p_date then 'safe' when e<=p_date then 'risk' else 'late' end;
 return jsonb_build_object('service',case when urgent then 'express' else 'standard' end,'dispatchStart',a,'dispatchEnd',b,'arrivalStart',e,'arrivalEnd',l,'productionDueDate',a,'risk',risk,'subtotalSen',round(coalesce(price,0)*100),'totalSen',round((coalesce(price,0)+p_fee)*100),'waitingReview',coalesce(waiting,false));
end $$;
revoke all on function public.icetak_smart_combine_plans(jsonb,date,numeric) from public,anon,authenticated;
grant execute on function public.icetak_smart_combine_plans(jsonb,date,numeric) to service_role;

create or replace function public.icetak_smart_all_draft_plan(p_work jsonb,p_delivery text,p_state text,p_postcode text,p_date date)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare context jsonb;it jsonb;n jsonb;u jsonb;normal jsonb:='[]';faster jsonb:='[]';chosen jsonb;ns jsonb;fs jsonb;sel jsonb;at_time timestamptz:=now();today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;fee numeric;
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
 normal:=normal||jsonb_build_array(n);faster:=faster||jsonb_build_array(u);
 end loop;
 ns:=public.icetak_smart_combine_plans(normal,p_date,fee);fs:=public.icetak_smart_combine_plans(faster,p_date,fee);
 if p_date is null or ns->>'risk'='safe' or ((fs->>'arrivalEnd')::date >= (ns->>'arrivalEnd')::date and (fs->>'arrivalStart')::date >= (ns->>'arrivalStart')::date) then chosen:=normal;sel:=ns;else chosen:=faster;sel:=fs;end if;
 return (context-'acrylicLoad')||jsonb_build_object('asOf',at_time,'requiredDate',p_date,'load',context->>'acrylicLoad','standard',ns,'express',fs,'selected',sel,'itemPlans',chosen,'waitingReview',sel->'waitingReview','canConfirm',sel->>'risk'<>'late','requiresRiskAcknowledgement',sel->>'risk'='risk','sameDayTarget',sel->>'service'='express' and (sel->>'dispatchStart')::date=today and sel->>'waitingReview'='false');
end $$;
revoke all on function public.icetak_smart_all_draft_plan(jsonb,text,text,text,date) from public,anon,authenticated;
grant execute on function public.icetak_smart_all_draft_plan(jsonb,text,text,text,date) to service_role;

create or replace function public.icetak_smart_all_priced_work(p_work jsonb,p_schedule jsonb)
returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare i jsonb;plan jsonb;items jsonb:='[]';price numeric;proc text;custom jsonb;n int:=0;need text;
begin
 if p_work->>'smart_scheduling_mode' is distinct from 'auto' or coalesce(p_work->>'combine_with_order_id','')<>'' or jsonb_typeof(p_work->'items') is distinct from 'array' or jsonb_typeof(p_schedule->'itemPlans') is distinct from 'array' or jsonb_array_length(p_work->'items')<>jsonb_array_length(p_schedule->'itemPlans') then raise exception 'smart_ineligible_draft';end if;
 for i in select value from jsonb_array_elements(p_work->'items') loop
 plan:=p_schedule->'itemPlans'->n;n:=n+1;proc:=plan->>'process';
 price:=public.icetak_smart_product_unit_price(i,proc);
 if plan->>'schemaVersion'<>'2' or plan->>'kind' is distinct from public.icetak_smart_kind(coalesce(i->>'k',i->>'product_type')) or plan->>'delivery' is distinct from p_schedule->>'delivery' or (plan->>'unitPrice')::numeric is distinct from price or (plan->>'qty')::int is distinct from (i->>'qty')::int then raise exception 'smart_plan_mismatch';end if;
 custom:=coalesce(i->'customization','{}')||jsonb_build_object('admin_process',proc,'smart_schedule',plan,'pricing',coalesce(i#>'{customization,pricing}','{}')||jsonb_build_object('catalog_price',price,'seller_deal_price',null,'price_source','catalog'));
 items:=items||jsonb_build_array(i||jsonb_build_object('process',proc,'price',price,'catalog_price',price,'seller_deal_price',null,'customization',custom));
 end loop;
 need:=coalesce(p_schedule->>'requiredDate',p_schedule#>>'{selected,dispatchStart}');
 return p_work||jsonb_build_object('items',items,'date_need',need,'smart_schedule',p_schedule);
end $$;
revoke all on function public.icetak_smart_all_priced_work(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_smart_all_priced_work(jsonb,jsonb) to service_role;

create or replace function public.icetak_smart_priced_work(p_work jsonb,p_schedule jsonb)
returns jsonb language plpgsql immutable set search_path=public,pg_temp as $$
declare i jsonb; items jsonb:='[]'; price numeric; proc text; sched jsonb; custom jsonb; need text;
begin
 if p_schedule->>'schemaVersion'='2' then return public.icetak_smart_all_priced_work(p_work,p_schedule);end if;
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


create or replace function public.icetak_smart_schedule_on_item()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare o public.orders%rowtype;d public.qrpay_order_drafts%rowtype; locked jsonb; v_current jsonb; paid timestamptz;
begin
 locked:=new.customization->'smart_schedule';
 if locked is null or coalesce(new.k,new.product_type,'') not in ('acrylic','mirror','edible','wafer','burnaway','printed') then return new;end if;
 select * into o from public.orders where id=new.order_id;
 if o.source is distinct from 'draft_engine' or coalesce(o.external_order_id,'') !~ '^draft:[0-9a-f-]{36}$' or lower(coalesce(o.delivery_method,'')) not in ('spx','jnt','ninja') then return new;end if;
 select * into d from public.qrpay_order_drafts where id=substring(o.external_order_id from 7)::uuid;
 if not found or d.payment_mode<>'prepaid' or d.payment_status<>'paid' or d.working_draft->>'smart_scheduling_mode' is distinct from 'auto' then return new;end if;
 if locked->>'schemaVersion'='2' then
   if not exists(select 1 from jsonb_array_elements(d.working_draft->'items') i where i#>'{customization,smart_schedule}'=locked) then return new;end if;
 elsif coalesce(new.k,new.product_type,'')<>'acrylic' or d.working_draft->'smart_schedule' is distinct from locked then return new;end if;
 select t.paid_at into paid from public.payment_transactions t where (d.transaction_id is not null and t.transaction_id=d.transaction_id) or (d.payment_session_id is not null and t.payment_session_id=d.payment_session_id) order by t.paid_at desc nulls last limit 1;
 if paid is null then select matched_at into paid from public.payment_sessions where id=d.payment_session_id;end if;
 paid:=coalesce(paid,now());
 v_current:=public.icetak_smart_retime_schedule(locked,paid,new.review_required,null);
 insert into public.smart_acrylic_order_schedules(item_id,order_id,locked_schedule,current_schedule,payment_at,initial_due_date) values(new.id,new.order_id,locked,v_current,paid,(v_current#>>'{selected,productionDueDate}')::date) on conflict(item_id) do nothing;
 return new;
end $$;
revoke all on function public.icetak_smart_schedule_on_item() from public,anon,authenticated;
grant execute on function public.icetak_smart_schedule_on_item() to service_role;


-- Direct and fixed draft ETA use the identical per-item scheduling policy.
create or replace function public.icetak_checkout_product_eta(p_items jsonb,p_delivery text,p_state text,p_postcode text,p_required_date date default null)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare context jsonb;item jsonb;plan jsonb;plans jsonb:='[]';summary jsonb;t timestamptz:=now();today date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 or octet_length(p_items::text)>20000 then raise exception 'invalid_items';end if;
 if p_delivery is null or p_delivery not in ('spx','jnt','ninja') then raise exception 'invalid_courier';end if;
 if p_required_date is not null and p_required_date>today+365 then raise exception 'invalid_required_date';end if;
 context:=public.icetak_smart_product_context(p_delivery,p_state,p_postcode,t);
 if context is null then return jsonb_build_object('status','unknown_address');end if;
 for item in select value from jsonb_array_elements(p_items) loop
 plan:=public.icetak_smart_product_plan(item,context,p_required_date,t,coalesce(item->>'process','Pre-order'));
 if plan is null then return jsonb_build_object('status','unknown_product');end if;
 plans:=plans||jsonb_build_array(jsonb_build_object('kind',plan->>'kind','process',plan->>'process','dispatchStart',plan#>>'{selected,dispatchStart}','dispatchEnd',plan#>>'{selected,dispatchEnd}','selected',plan->'selected','waitingReview',plan->'waitingReview'));
 end loop;
 summary:=public.icetak_smart_combine_plans(plans,p_required_date,0);
 return (summary-'subtotalSen'-'totalSen'-'productionDueDate'-'service')||jsonb_build_object('status','ok','paymentDate',today,'requiredDate',p_required_date,'transitDays',context->'transitDays','etaSource',context->>'etaSource','items',plans);
end $$;
revoke all on function public.icetak_checkout_product_eta(jsonb,text,text,text,date) from public;
grant execute on function public.icetak_checkout_product_eta(jsonb,text,text,text,date) to anon,authenticated,service_role;

-- Newly created direct prepaid orders only. Existing unpaid orders and pickup are untouched.
insert into public.private_runtime_settings(setting_key,setting_value,updated_at) values('all_product_direct_scheduling_enabled_at',now()::text,now()) on conflict(setting_key) do nothing;
create or replace function public.icetak_smart_direct_paid_schedule()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare enabled_at timestamptz;i public.order_items%rowtype;context jsonb;plan jsonb;paid timestamptz;
begin
 if new.source not in ('customer','customer_portal') or new.payment_status is distinct from 'paid' or old.payment_status='paid' or lower(coalesce(new.delivery_method,'')) not in ('spx','jnt','ninja') then return new;end if;
 select setting_value::timestamptz into enabled_at from public.private_runtime_settings where setting_key='all_product_direct_scheduling_enabled_at';
 if enabled_at is null or new.created_at<enabled_at then return new;end if;
 paid:=coalesce(new.payment_verified_at,now());
 context:=public.icetak_smart_product_context(lower(new.delivery_method),new.delivery_state,new.delivery_postcode,paid);
 if context is null then return new;end if;
 for i in select * from public.order_items where order_id=new.id loop
 plan:=public.icetak_smart_product_plan(jsonb_build_object('k',coalesce(i.k,i.product_type),'review_required',coalesce(i.review_required,false)),context,new.date_need,paid,coalesce(i.customization->>'admin_process','Pre-order'));
 if plan is null then continue;end if;
 insert into public.smart_acrylic_order_schedules(item_id,order_id,locked_schedule,current_schedule,payment_at,initial_due_date)
 values(i.id,new.id,plan,plan||jsonb_build_object('actualPaymentAt',paid),paid,(plan#>>'{selected,productionDueDate}')::date) on conflict(item_id) do nothing;
 end loop;
 return new;
 exception when others then
 -- Never fail a payment because an advisory estimate could not be computed.
 raise warning 'smart_direct_paid_schedule failed for order %: %',new.id,sqlstate;
 return new;
end $$;
revoke all on function public.icetak_smart_direct_paid_schedule() from public,anon,authenticated;
grant execute on function public.icetak_smart_direct_paid_schedule() to service_role;
drop trigger if exists zz_smart_direct_paid_schedule on public.orders;
create trigger zz_smart_direct_paid_schedule after update of payment_status on public.orders for each row execute function public.icetak_smart_direct_paid_schedule();
