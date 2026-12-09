-- Standard edible size/shape compatibility on synthetic unpaid draft.
begin;
do $test$
declare
  t text:='qrc_'||replace(gen_random_uuid()::text,'-','');
  d public.qrpay_order_drafts%rowtype; test_draft_id uuid; opts jsonb; result jsonb;
  work jsonb:='{"delivery":"spx","delivery_fee":4.5,"smart_scheduling_mode":"auto","items":[{"k":"edible","qty":1,"size":"7.5 inch","style":"Square / Petak","process":"Urgent","review":"No Review","review_required":false,"price":24,"catalog_price":24,"wording":"Fixture","customization":{"shape":"Square / Petak","reference_url":"https://example.invalid/design.png"}}]}'::jsonb;
begin
  insert into public.qrpay_order_drafts(source_type,status,customer_status,customer_review_token,payment_mode,
    payment_required,payment_status,admin_approved_at,customer_link_sent_at,working_draft,version,draft_total,item_subtotal,shipping_fee)
  values('chat_trigger','ready_customer','ready',t,'prepaid',true,'unpaid',now(),now(),work,2,28.50,24,4.5)
  returning qrpay_order_drafts.id into test_draft_id;
  perform public.icetak_customer_request_draft_change(t,'Size / Variation: standard size or shape','customer-link');
  opts:=public.icetak_customer_edit_edible_variant(t,2,null,null);
  if not (opts->'choices' @> '[{"size":"A4","shape":"Full Landscape"}]'::jsonb)
    or not (opts->'choices' @> '[{"size":"7.5 inch","shape":"Square / Petak"}]'::jsonb)
    or (opts->'choices' @> '[{"size":"A4","shape":"Square / Petak"}]'::jsonb)
    or (opts->'choices' @> '[{"size":"7.5 inch","shape":"Full Portrait"}]'::jsonb)
  then raise exception 'incorrect_shape_matrix'; end if;
  begin
    perform public.icetak_customer_edit_edible_variant(t,2,'A4','Square / Petak');raise exception 'invalid_akedo_pair_accepted';
  exception when raise_exception then if sqlerrm<>'edible_variant_edit_invalid' then raise; end if;end;
  begin
    perform public.icetak_customer_edit_edible_variant(t,2,'7.5 inch','Full Portrait');raise exception 'square_full_portrait_accepted';
  exception when raise_exception then if sqlerrm<>'edible_variant_edit_invalid' then raise; end if;end;
  begin
    perform public.icetak_customer_edit_edible_variant(t,2,'A5','Custom');raise exception 'unmeasured_custom_accepted';
  exception when raise_exception then if sqlerrm<>'edible_variant_edit_invalid' then raise; end if;end;
  begin
    perform public.icetak_customer_edit_edible_variant(t,2,'A6','Love Shape / Hati');raise exception 'paper_size_heart_accepted';
  exception when raise_exception then if sqlerrm<>'edible_variant_edit_invalid' then raise; end if;end;
  result:=public.icetak_customer_edit_edible_variant(t,2,'A4','Full Landscape');
  select * into d from public.qrpay_order_drafts where customer_review_token=t;
  if d.version<>3 or d.status<>'ready_customer' or d.customer_status<>'ready'
    or (result->>'draft_total')::numeric<>32.50 or d.working_draft->'items'->0->>'size'<>'A4'
    or d.working_draft->'items'->0->>'style'<>'Full Landscape' or d.working_draft->'items'->0->>'review'<>'Need Review'
    or d.working_draft->'items'->0->>'review_required'<>'true' or d.working_draft->'items'->0->>'wording'<>'Fixture'
    or (d.working_draft->'items'->0)#>>'{customization,shape}' is distinct from 'Full Landscape'
    or (d.working_draft->'items'->0)#>>'{customization,reference_url}' is distinct from 'https://example.invalid/design.png'
  then raise exception 'shape_edit_not_safely_saved'; end if;
  if exists (select 1 from public.payment_sessions where draft_id=test_draft_id) then raise exception 'payment_created'; end if;
end
$test$;
rollback;
