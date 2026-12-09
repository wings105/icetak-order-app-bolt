-- Only standard Quick Order material pairs; physical ledger, not Shopee sale slots.
create or replace function public.icetak_acrylic_customer_pair_available(
  p_size text,p_colour text,p_quantity integer,p_lock boolean
) returns boolean language plpgsql
set search_path=public,pg_temp as $$
declare
  need numeric; free numeric; v_size_key text; colour_key text;
begin
  v_size_key:=case p_size when 'A7 Mini' then 'A7' when 'A6 Standard' then 'A6' when 'A5 Large' then 'A5' else null end;
  colour_key:=case p_colour when 'Lilac / Light Purple' then 'Lilac' else p_colour end;
  if v_size_key is null or p_quantity is null or p_quantity not between 1 and 9999 or p_colour is null
     or p_colour not in ('Gold','Silver','Black','Rose Gold','Clear / Transparent','Dark Blue','Light Blue','Red','Yellow','Pink','Gold Glitter','Silver Glitter','Lilac / Light Purple','Mirror Blue','Bronze','Green','Orange','White') then
    return false;
  end if;
  select r.rate*p_quantity into need from stock.size_rules r
    where r.category='acrylic' and r.size_key=v_size_key and r.shape_key='*' and r.approved;
  if need is null or need<=0 then return false; end if;
  if p_lock then
    select m.on_hand-m.reserved into strict free from stock.materials m
      where m.category='acrylic' and m.colour=colour_key and m.auto_eligible and m.auto_enabled
      for share;
  else
    select m.on_hand-m.reserved into strict free from stock.materials m
      where m.category='acrylic' and m.colour=colour_key and m.auto_eligible and m.auto_enabled;
  end if;
  return coalesce(free>=need,false);
exception when no_data_found or too_many_rows then return false;
end
$$;
revoke all on function public.icetak_acrylic_customer_pair_available(text,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.icetak_acrylic_customer_pair_available(text,text,integer,boolean) to service_role;

-- Recover a published unpaid quote through a typed customer edit, never a stale payment.
create or replace function public.icetak_customer_edit_acrylic_variant(
  p_customer_token text, p_expected_version integer, p_size text, p_colour text
) returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  d public.qrpay_order_drafts%rowtype;
  work jsonb; item jsonb; totals jsonb; unit_price numeric; legacy boolean;
  sizes text[] := array['A7 Mini','A6 Standard','A5 Large'];
  colours text[] := array['Gold','Silver','Black','Rose Gold','Clear / Transparent','Dark Blue','Light Blue','Red','Yellow','Pink','Gold Glitter','Silver Glitter','Lilac / Light Purple','Mirror Blue','Bronze','Green','Orange','White'];
  choices jsonb;

begin
  select * into d from public.qrpay_order_drafts where customer_review_token=p_customer_token for update;
  if not found then raise exception 'draft_not_found'; end if;
  if p_expected_version is null or d.version is distinct from p_expected_version then raise exception 'quote_changed'; end if;
  legacy := d.status='change_requested' and d.customer_status='change_requested';
  if not coalesce(
    d.admin_approved_at is not null and d.customer_link_sent_at is not null
    and d.payment_mode='prepaid' and d.payment_required and d.payment_status='unpaid'
    and d.source_type in ('chat_trigger','manual')
    and d.order_id is null and d.customer_confirmed_at is null and d.payment_session_id is null
    and d.payment_received_at is null and coalesce(d.payment_amount,0)=0
    and d.unmatched_payment_id is null and d.cancel_reason_code is null and d.combine_with_order_id is null
    and ((d.status in ('ready_customer','pending_admin') and d.customer_status='ready') or legacy),false
  ) then raise exception 'acrylic_variant_edit_unavailable'; end if;
  if exists (select 1 from public.payment_sessions where draft_id=d.id)
     or coalesce(d.working_draft->>'combine_with_order_id','')<>'' then
    raise exception 'acrylic_variant_edit_unavailable';
  end if;
  -- For older links, only a pending Size / Variation correction may be resolved
  -- here. Never interpret historical free text as a product selection.
  if legacy and (
    not exists (select 1 from public.qrpay_order_draft_events e where e.draft_id=d.id
      and e.event_type='customer_change_requested' and e.created_at>=d.admin_approved_at)
    or exists (select 1 from public.qrpay_order_draft_events e where e.draft_id=d.id
      and e.event_type='customer_change_requested' and e.created_at>=d.admin_approved_at
      and coalesce(e.metadata->>'note','') !~* '^Size / Variation:')
  ) then raise exception 'acrylic_variant_edit_unavailable'; end if;
  work := d.working_draft;
  if jsonb_typeof(work->'items') is distinct from 'array' then raise exception 'acrylic_variant_edit_unavailable'; end if;
  if jsonb_array_length(work->'items')<>1 then raise exception 'acrylic_variant_edit_unavailable'; end if;
  item := work->'items'->0;
  if not coalesce(
    coalesce(item->>'k',item->>'product_type')='acrylic'
    and item->>'size'=any(sizes)
    and item->>'style'=any(colours)
    and item->>'process' in ('Pre-order','Urgent')
    and item->>'review' in ('No Review','Need Review')
    and work->>'delivery' in ('spx','jnt','ninja')
    and coalesce(item->>'seller_deal_price','')=''
    and coalesce(item->>'product_id','')='' and coalesce(item->>'product_variant_id','')=''
    and coalesce(item->>'catalog_slug',item->>'catalogSlug','')=''
    and coalesce(item->>'is_custom_item','false')='false'
    and coalesce(item#>>'{customization,manual_custom_item}','false')='false'
    and (coalesce(item->'customization','{}'::jsonb) ?| array[
      'layers','dimensions','requested_diameter','requested_dimension','base_color','logo_colors','manual_custom_item'
    ]) is false
    and coalesce(item->>'qty','') ~ '^[1-9][0-9]{0,3}$',false
  ) then raise exception 'acrylic_variant_edit_unavailable'; end if;
  if p_size is null and p_colour is null then
    select coalesce(jsonb_agg(jsonb_build_object('size',s.value,'colour',c.value) order by s.ordinality,c.ordinality),'[]'::jsonb)
      into choices
      from unnest(sizes) with ordinality s(value,ordinality)
      cross join unnest(colours) with ordinality c(value,ordinality)
      where public.icetak_acrylic_customer_pair_available(s.value,c.value,(item->>'qty')::integer,false);
    return jsonb_build_object('choices',choices,'current_size',item->>'size',
      'current_colour',item->>'style','pending_correction',legacy,'version',d.version);
  end if;
  if p_size is null or p_colour is null or not p_size=any(sizes) or not p_colour=any(colours)
     or (p_size=item->>'size' and p_colour=item->>'style') then raise exception 'acrylic_variant_edit_invalid'; end if;
  if not public.icetak_acrylic_customer_pair_available(p_size,p_colour,(item->>'qty')::integer,true) then raise exception 'acrylic_variant_stock_unavailable'; end if;
  item := item||jsonb_build_object('size',p_size,'style',p_colour);
  if jsonb_typeof(item->'customization')='object' and item->'customization' ? 'colour' then
    item:=jsonb_set(item,'{customization,colour}',to_jsonb(p_colour),false);
  end if;
  unit_price := public.icetak_smart_product_unit_price(item,item->>'process');
  item := item||jsonb_build_object('price',unit_price,'catalog_price',unit_price);
  work := jsonb_set(work,'{items,0}',item,false);
  work := public.icetak_apply_draft_price_overrides_v15(work);
  totals := public.icetak_qrpay_draft_totals(work);
  work := work||jsonb_build_object('total',(totals->>'draft_total')::numeric,
    'draft_total',(totals->>'draft_total')::numeric,'pricing_totals',totals,'customer_edited_acrylic_variant',true);
  update public.qrpay_order_drafts set working_draft=work,
    status='ready_customer',customer_status='ready',customer_change_requested_at=null,
    version=d.version+1,item_subtotal=(totals->>'item_subtotal')::numeric,
    shipping_fee=(totals->>'shipping_fee')::numeric,draft_total=(totals->>'draft_total')::numeric,
    updated_at=now() where id=d.id;
  insert into public.qrpay_order_draft_events(draft_id,event_type,actor,metadata)
    values(d.id,'customer_edited_acrylic_variant','customer-link',jsonb_build_object(
      'previous_size',d.working_draft->'items'->0->>'size','new_size',p_size,
      'previous_colour',d.working_draft->'items'->0->>'style','new_colour',p_colour,'resolved_legacy_request',legacy,'previous_version',d.version,'version',d.version+1));
  return jsonb_build_object('success',true,'version',d.version+1,'size',p_size,'colour',p_colour,
    'draft_total',(totals->>'draft_total')::numeric);
end
$$;
revoke all on function public.icetak_customer_edit_acrylic_variant(text,integer,text,text) from public,anon,authenticated;
grant execute on function public.icetak_customer_edit_acrylic_variant(text,integer,text,text) to service_role;


CREATE OR REPLACE FUNCTION public.icetak_customer_confirm_checkout(p_customer_token text, p_customer jsonb DEFAULT '{}'::jsonb, p_delivery text DEFAULT NULL::text, p_expected_version integer DEFAULT NULL::integer, p_actor text DEFAULT 'customer-link'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  d public.qrpay_order_drafts%rowtype;
  work jsonb;
  totals jsonb;
  result jsonb;
  payment_result jsonb;
  v_delivery_code text;
  v_delivery_fee numeric;
  v_free_shipping boolean;
  next_version integer;
begin
  select * into d
  from public.qrpay_order_drafts
  where customer_review_token=p_customer_token
  for update;

  if not found then raise exception 'draft_not_found'; end if;
  if d.admin_approved_at is null then raise exception 'draft_not_ready'; end if;
  if d.order_id is not null or d.status='confirmed' then
    return jsonb_build_object('success',true,'already_confirmed',true,'order_id',d.order_no);
  end if;
  if d.payment_status='paid' then raise exception 'payment_already_received'; end if;
  if d.customer_status='change_requested' then raise exception 'seller_review_required'; end if;

  if d.payment_required and d.customer_status in ('confirmed','awaiting_payment') then
    payment_result:=public.icetak_prepare_draft_payment(p_customer_token,false);
    return jsonb_build_object(
      'success',true,
      'already_confirmed',true,
      'payment_required',true,
      'draft_id',d.id,
      'payment',payment_result
    );
  end if;

  if p_expected_version is not null and d.version<>p_expected_version then
    raise exception 'quote_changed';
  end if;

  work:=coalesce(d.working_draft,'{}'::jsonb);
  -- Recheck only a self-service acrylic amendment, not other existing checkout.
  if work->>'customer_edited_acrylic_variant'='true' and not
     public.icetak_acrylic_customer_pair_available(
       work->'items'->0->>'size',work->'items'->0->>'style',
       case when work->'items'->0->>'qty' ~ '^[1-9][0-9]{0,3}$' then (work->'items'->0->>'qty')::integer else null end,
       true
     ) then raise exception 'acrylic_variant_stock_unavailable'; end if;
  v_delivery_code:=lower(btrim(coalesce(p_delivery,work->>'delivery','')));
  v_free_shipping:=lower(coalesce(work->>'free_shipping','false')) in ('true','1','yes','on')
    and v_delivery_code<>'pickup';
  v_delivery_fee:=case
    when v_free_shipping then 0
    when v_delivery_code='pickup' then 0
    when v_delivery_code='spx' then 4.50
    when v_delivery_code='jnt' then 5.90
    when v_delivery_code='ninja' then 6.90
    else null
  end;
  if v_delivery_fee is null then raise exception 'invalid_delivery_option'; end if;

  work:=jsonb_set(work,'{delivery}',to_jsonb(v_delivery_code),true);
  work:=jsonb_set(work,'{free_shipping}',to_jsonb(v_free_shipping),true);
  work:=jsonb_set(work,'{delivery_fee}',to_jsonb(v_delivery_fee),true);
  work:=jsonb_set(work,'{customer}',coalesce(work->'customer','{}'::jsonb)||coalesce(p_customer,'{}'::jsonb),true);
  totals:=public.icetak_qrpay_draft_totals(work);
  next_version:=d.version+1;

  work:=work||jsonb_build_object(
    'total',(totals->>'draft_total')::numeric,
    'draft_total',(totals->>'draft_total')::numeric,
    'delivery_fee',(totals->>'shipping_fee')::numeric,
    'pricing_totals',totals
  );
  work:=jsonb_set(
    work,
    '{customer_checkout}',
    jsonb_build_object(
      'delivery',v_delivery_code,
      'delivery_fee',(totals->>'shipping_fee')::numeric,
      'free_shipping',v_free_shipping,
      'source','customer_shop_checkout_v2',
      'draft_version',next_version,
      'confirmed_at',now()
    ),
    true
  );

  update public.payment_sessions ps
  set status='superseded'
  where ps.draft_id=d.id
    and ps.status in ('pending','submitted','receipt_submitted','pending_review')
    and (
      ps.base_amount is distinct from (totals->>'draft_total')::numeric
      or ps.draft_version is distinct from next_version
      or coalesce(ps.delivery_code,'') is distinct from v_delivery_code
      or ps.shipping_fee_snapshot is distinct from (totals->>'shipping_fee')::numeric
    );

  update public.qrpay_order_drafts
  set working_draft=work,
      item_subtotal=(totals->>'item_subtotal')::numeric,
      shipping_fee=(totals->>'shipping_fee')::numeric,
      draft_total=(totals->>'draft_total')::numeric,
      payment_difference=case
        when payment_amount is null then 0
        else round((totals->>'draft_total')::numeric-payment_amount,2)
      end,
      payment_session_id=null,
      version=next_version,
      updated_at=now()
  where id=d.id;

  insert into public.qrpay_order_draft_events(
    draft_id,event_type,actor,before_data,after_data,metadata
  ) values(
    d.id,'customer_checkout_confirmed',p_actor,d.working_draft,work,
    jsonb_build_object(
      'delivery',v_delivery_code,
      'shipping_fee',(totals->>'shipping_fee')::numeric,
      'free_shipping',v_free_shipping,
      'previous_version',d.version,
      'draft_version',next_version,
      'draft_total',(totals->>'draft_total')::numeric,
      'payment_session_refreshed',true
    )
  );

  result:=public.icetak_customer_confirm_draft(p_customer_token,p_customer,p_actor);
  if coalesce((result->>'payment_required')::boolean,false) then
    payment_result:=public.icetak_prepare_draft_payment(p_customer_token,false);
    result:=result||jsonb_build_object('payment',payment_result);
  end if;

  return result||jsonb_build_object(
    'delivery',v_delivery_code,
    'shipping_fee',(totals->>'shipping_fee')::numeric,
    'free_shipping',v_free_shipping,
    'item_subtotal',(totals->>'item_subtotal')::numeric,
    'draft_total',(totals->>'draft_total')::numeric,
    'payment_session_refresh_required',true
  );
end
$function$;

-- Recover a published unpaid quote through a typed customer edit, never a stale payment.
create or replace function public.icetak_customer_edit_edible_variant(
  p_customer_token text, p_expected_version integer, p_size text, p_shape text
) returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  d public.qrpay_order_drafts%rowtype;
  work jsonb; item jsonb; totals jsonb; unit_price numeric; legacy boolean;
  sizes text[] := array['3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch','A6','A5','A4'];
  regular_shapes text[] := array['Round / Bulat','Square / Petak','Love Shape / Hati'];
  full_shapes text[] := array['Full Portrait','Full Landscape'];
  shape_changed boolean; choices jsonb;
begin
  select * into d from public.qrpay_order_drafts where customer_review_token=p_customer_token for update;
  if not found then raise exception 'draft_not_found'; end if;
  if p_expected_version is null or d.version is distinct from p_expected_version then raise exception 'quote_changed'; end if;
  legacy := d.status='change_requested' and d.customer_status='change_requested';
  if not coalesce(
    d.admin_approved_at is not null and d.customer_link_sent_at is not null
    and d.payment_mode='prepaid' and d.payment_required and d.payment_status='unpaid'
    and d.source_type in ('chat_trigger','manual')
    and d.order_id is null and d.customer_confirmed_at is null and d.payment_session_id is null
    and d.payment_received_at is null and coalesce(d.payment_amount,0)=0
    and d.unmatched_payment_id is null and d.cancel_reason_code is null and d.combine_with_order_id is null
    and ((d.status in ('ready_customer','pending_admin') and d.customer_status='ready') or legacy),false
  ) then raise exception 'edible_variant_edit_unavailable'; end if;
  if exists (select 1 from public.payment_sessions where draft_id=d.id)
     or coalesce(d.working_draft->>'combine_with_order_id','')<>'' then
    raise exception 'edible_variant_edit_unavailable';
  end if;
  -- For older links, only a pending Size / Variation correction may be resolved
  -- here. Never interpret historical free text as a product selection.
  if legacy and (
    not exists (select 1 from public.qrpay_order_draft_events e where e.draft_id=d.id
      and e.event_type='customer_change_requested' and e.created_at>=d.admin_approved_at)
    or exists (select 1 from public.qrpay_order_draft_events e where e.draft_id=d.id
      and e.event_type='customer_change_requested' and e.created_at>=d.admin_approved_at
      and coalesce(e.metadata->>'note','') !~* '^Size / Variation:')
  ) then raise exception 'edible_variant_edit_unavailable'; end if;
  work := d.working_draft;
  if jsonb_typeof(work->'items') is distinct from 'array' then raise exception 'edible_variant_edit_unavailable'; end if;
  if jsonb_array_length(work->'items')<>1 then raise exception 'edible_variant_edit_unavailable'; end if;
  item := work->'items'->0;
  if not coalesce(
    coalesce(item->>'k',item->>'product_type')='edible'
    and item->>'size'=any(sizes)
    and item->>'style'=any(regular_shapes||full_shapes)
    and item->>'process' in ('Pre-order','Urgent')
    and item->>'review' in ('No Review','Need Review')
    and work->>'delivery' in ('spx','jnt','ninja')
    and coalesce(item->>'seller_deal_price','')=''
    and coalesce(item->>'product_id','')='' and coalesce(item->>'product_variant_id','')=''
    and coalesce(item->>'catalog_slug',item->>'catalogSlug','')=''
    and coalesce(item->>'is_custom_item','false')='false'
    and coalesce(item#>>'{customization,manual_custom_item}','false')='false'
    and (coalesce(item->'customization','{}'::jsonb) ?| array[
      'layers','dimensions','requested_diameter','requested_dimension','manual_custom_item'
    ]) is false
    and coalesce(item->>'qty','') ~ '^[1-9][0-9]{0,3}$',false
  ) then raise exception 'edible_variant_edit_unavailable'; end if;
  if p_size is null and p_shape is null then
    select jsonb_agg(jsonb_build_object('size',s.value,'shape',c.value) order by s.ordinality,c.ordinality)
    into choices
    from unnest(sizes) with ordinality s(value,ordinality)
    cross join lateral unnest(case when s.value in ('A6','A5','A4') then full_shapes else regular_shapes end)
      with ordinality c(value,ordinality);
    return jsonb_build_object('choices',choices,'current_size',item->>'size',
      'current_shape',item->>'style','pending_correction',legacy,'version',d.version);
  end if;
  if p_size is null or p_shape is null or not p_size=any(sizes)
     or not p_shape=any(case when p_size in ('A6','A5','A4') then full_shapes else regular_shapes end)
     or (p_size=item->>'size' and p_shape=item->>'style') then raise exception 'edible_variant_edit_invalid'; end if;
  shape_changed := p_shape is distinct from item->>'style';
  item := item||jsonb_build_object('size',p_size,'style',p_shape);
  if jsonb_typeof(item->'customization')='object' and item->'customization' ? 'shape' then
    item := jsonb_set(item,'{customization,shape}',to_jsonb(p_shape),false);
  end if;
  -- A changed geometry cannot inherit an old no-review or artwork approval.
  if shape_changed then
    item := item||jsonb_build_object('review','Need Review','review_required',true);
  end if;
  unit_price := public.icetak_smart_product_unit_price(item,item->>'process');
  item := item||jsonb_build_object('price',unit_price,'catalog_price',unit_price);
  work := jsonb_set(work,'{items,0}',item,false);
  work := public.icetak_apply_draft_price_overrides_v15(work);
  totals := public.icetak_qrpay_draft_totals(work);
  work := work||jsonb_build_object('total',(totals->>'draft_total')::numeric,
    'draft_total',(totals->>'draft_total')::numeric,'pricing_totals',totals);
  update public.qrpay_order_drafts set working_draft=work,
    status='ready_customer',customer_status='ready',customer_change_requested_at=null,
    version=d.version+1,item_subtotal=(totals->>'item_subtotal')::numeric,
    shipping_fee=(totals->>'shipping_fee')::numeric,draft_total=(totals->>'draft_total')::numeric,
    updated_at=now() where id=d.id;
  insert into public.qrpay_order_draft_events(draft_id,event_type,actor,metadata)
    values(d.id,'customer_edited_edible_variant','customer-link',jsonb_build_object(
      'previous_size',d.working_draft->'items'->0->>'size','new_size',p_size,
      'previous_shape',d.working_draft->'items'->0->>'style','new_shape',p_shape,'review_required',item->>'review_required','resolved_legacy_request',legacy,'previous_version',d.version,'version',d.version+1));
  return jsonb_build_object('success',true,'version',d.version+1,'size',p_size,'shape',p_shape,'review_required',item->'review_required',
    'draft_total',(totals->>'draft_total')::numeric);
end
$$;
revoke all on function public.icetak_customer_edit_edible_variant(text,integer,text,text) from public,anon,authenticated;
grant execute on function public.icetak_customer_edit_edible_variant(text,integer,text,text) to service_role;

