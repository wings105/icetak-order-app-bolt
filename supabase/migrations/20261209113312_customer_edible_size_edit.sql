-- Recover a published unpaid quote through a typed customer edit, never a stale payment.
create or replace function public.icetak_customer_edit_edible_size(
  p_customer_token text, p_expected_version integer, p_size text
) returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  d public.qrpay_order_drafts%rowtype;
  work jsonb; item jsonb; totals jsonb; unit_price numeric; legacy boolean;
  sizes text[] := array['3 inch','3.5 inch','4 inch','4.5 inch','5 inch','5.5 inch','6 inch','6.5 inch','7 inch','7.5 inch'];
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
  ) then raise exception 'edible_size_edit_unavailable'; end if;
  if exists (select 1 from public.payment_sessions where draft_id=d.id)
     or coalesce(d.working_draft->>'combine_with_order_id','')<>'' then
    raise exception 'edible_size_edit_unavailable';
  end if;
  -- For older links, only a pending Size / Variation correction may be resolved
  -- here. Never interpret historical free text as a product selection.
  if legacy and (
    not exists (select 1 from public.qrpay_order_draft_events e where e.draft_id=d.id
      and e.event_type='customer_change_requested' and e.created_at>=d.admin_approved_at)
    or exists (select 1 from public.qrpay_order_draft_events e where e.draft_id=d.id
      and e.event_type='customer_change_requested' and e.created_at>=d.admin_approved_at
      and coalesce(e.metadata->>'note','') !~* '^Size / Variation:')
  ) then raise exception 'edible_size_edit_unavailable'; end if;
  work := d.working_draft;
  if jsonb_typeof(work->'items') is distinct from 'array' then raise exception 'edible_size_edit_unavailable'; end if;
  if jsonb_array_length(work->'items')<>1 then raise exception 'edible_size_edit_unavailable'; end if;
  item := work->'items'->0;
  if not coalesce(
    coalesce(item->>'k',item->>'product_type')='edible'
    and item->>'size'=any(sizes)
    and item->>'style' in ('Round / Bulat','Square / Petak','Love Shape / Hati')
    and item->>'process' in ('Pre-order','Urgent')
    and item->>'review' in ('No Review','Need Review')
    and work->>'delivery' in ('spx','jnt','ninja')
    and coalesce(item->>'seller_deal_price','')=''
    and coalesce(item->>'product_id','')='' and coalesce(item->>'product_variant_id','')=''
    and coalesce(item->>'catalog_slug',item->>'catalogSlug','')=''
    and coalesce(item->>'is_custom_item','false')='false'
    and coalesce(item#>>'{customization,manual_custom_item}','false')='false'
    and item#>'{customization,layers}' is null
    and coalesce(item->>'qty','') ~ '^[1-9][0-9]{0,3}$',false
  ) then raise exception 'edible_size_edit_unavailable'; end if;
  if p_size is null then return jsonb_build_object('sizes',sizes,'current_size',item->>'size',
      'style',item->>'style','pending_correction',legacy,'version',d.version); end if;
  if not p_size=any(sizes) or p_size=item->>'size' then raise exception 'edible_size_edit_invalid'; end if;
  item := item||jsonb_build_object('size',p_size);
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
    values(d.id,'customer_edited_edible_size','customer-link',jsonb_build_object(
      'previous_size',d.working_draft->'items'->0->>'size','new_size',p_size,
      'shape',item->>'style','resolved_legacy_request',legacy,'previous_version',d.version,'version',d.version+1));
  return jsonb_build_object('success',true,'version',d.version+1,'size',p_size,
    'draft_total',(totals->>'draft_total')::numeric);
end
$$;
revoke all on function public.icetak_customer_edit_edible_size(text,integer,text) from public,anon,authenticated;
grant execute on function public.icetak_customer_edit_edible_size(text,integer,text) to service_role;

-- Reopening QR checkout must never silently clear an unresolved correction.
CREATE OR REPLACE FUNCTION public.icetak_reopen_draft_checkout(p_customer_token text, p_actor text DEFAULT 'customer-link'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  d public.qrpay_order_drafts%rowtype;
begin
  select * into d
  from public.qrpay_order_drafts
  where customer_review_token=p_customer_token
  for update;

  if not found then raise exception 'draft_not_found'; end if;
  if d.status='rejected' or d.cancel_reason_code is not null then raise exception 'draft_not_ready'; end if;
  if d.status='change_requested' or d.customer_status='change_requested' then raise exception 'customer_edit_required'; end if;
  if d.order_id is not null or d.status='confirmed' then raise exception 'order_already_created'; end if;
  if d.payment_status='paid' then raise exception 'payment_already_received'; end if;
  if exists(
    select 1 from public.payment_sessions
    where draft_id=d.id and status in ('submitted','receipt_submitted','pending_review')
  ) then raise exception 'payment_receipt_already_submitted'; end if;

  update public.payment_sessions
  set status='superseded'
  where draft_id=d.id and status='pending';

  update public.qrpay_order_drafts
  set customer_status='ready',
      customer_confirmed_at=null,
      payment_status='unpaid',
      payment_session_id=null,
      status='ready_customer',
      version=version+1,
      updated_at=now()
  where id=d.id;

  update public.order_sessions
  set status='ready_customer',updated_at=now()
  where id=d.order_session_id;

  insert into public.qrpay_order_draft_events(
    draft_id,event_type,actor,before_data,after_data,metadata
  ) values(
    d.id,'customer_checkout_reopened',p_actor,d.working_draft,d.working_draft,
    jsonb_build_object('previous_payment_session_id',d.payment_session_id)
  );

  return jsonb_build_object('success',true,'draft_id',d.id,'status','ready');
end
$function$;
