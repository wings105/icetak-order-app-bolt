-- Synthetic published quotations only; no payment, order creation or notifications.
begin;
do $test$
declare
  token text := 'qrc_'||replace(gen_random_uuid()::text,'-','');
  test_draft_id uuid;
  work jsonb := '{"delivery":"spx","delivery_fee":4.5,"free_shipping":false,"smart_scheduling_mode":"auto","items":[{"k":"edible","product_type":"edible","title":"Edible Image","qty":1,"size":"7.5 inch","style":"Square / Petak","process":"Pre-order","review":"No Review","review_required":false,"price":24,"catalog_price":24,"customization":{"reference_url":"https://example.invalid/artwork.png"}}]}'::jsonb;
  opts jsonb; x jsonb; draft public.qrpay_order_drafts%rowtype;
begin
  insert into public.qrpay_order_drafts(source_type,status,customer_status,customer_review_token,
    payment_mode,payment_required,payment_status,admin_approved_at,customer_link_sent_at,working_draft,version,draft_total,item_subtotal,shipping_fee)
  values('chat_trigger','ready_customer','ready',token,'prepaid',true,'unpaid',now(),now(),work,2,28.50,24,4.50)
  returning qrpay_order_drafts.id into test_draft_id;

  opts := public.icetak_customer_edit_edible_size(token,2,null);
  if not (opts->'sizes' ? '6 inch') or opts->>'current_size'<>'7.5 inch' then raise exception 'wrong_edit_options'; end if;

  perform public.icetak_customer_request_draft_change(token,'Size / Variation: Please change to 6 inch','customer-link');
  begin
    perform public.icetak_reopen_draft_checkout(token,'customer-link');
    raise exception 'stale_checkout_reopened';
  exception when raise_exception then if sqlerrm<>'customer_edit_required' then raise; end if;
  end;
  begin
    perform public.icetak_customer_edit_edible_size(token,1,'6 inch');
    raise exception 'stale_quote_was_accepted';
  exception when raise_exception then if sqlerrm<>'quote_changed' then raise; end if;
  end;
  begin
    perform public.icetak_customer_edit_edible_size(token,2,'A4');
    raise exception 'invalid_size_was_accepted';
  exception when raise_exception then if sqlerrm<>'edible_size_edit_invalid' then raise; end if;
  end;
  x:=public.icetak_customer_edit_edible_size(token,2,'6 inch');
  select * into draft from public.qrpay_order_drafts where customer_review_token=token;
  if x->>'success'<>'true' or draft.version<>3 or draft.status<>'ready_customer' or draft.customer_status<>'ready'
      or draft.working_draft->'items'->0->>'size'<>'6 inch' or draft.working_draft->'items'->0->>'style'<>'Square / Petak'
      or (draft.working_draft->'items'->0)#>>'{customization,reference_url}' is distinct from 'https://example.invalid/artwork.png'
      or draft.draft_total<>28.50 or draft.order_id is not null or draft.payment_session_id is not null
  then raise exception 'size_six_not_saved_safely'; end if;
  x:=public.icetak_customer_edit_edible_size(token,3,'5 inch');
  if (x->>'draft_total')::numeric<>16.50 then raise exception 'canonical_price_not_applied'; end if;
  perform public.icetak_customer_request_draft_change(token,'Wording: customer text','customer-link');
  begin
    perform public.icetak_customer_edit_edible_size(token,4,'4 inch');
    raise exception 'unrelated_correction_was_dropped';
  exception when raise_exception then if sqlerrm<>'edible_size_edit_unavailable' then raise; end if;
  end;
  update public.qrpay_order_drafts set status='rejected' where customer_review_token=token;
  begin
    perform public.icetak_customer_edit_edible_size(token,4,'4 inch');
    raise exception 'cancelled_quote_changed';
  exception when raise_exception then if sqlerrm<>'edible_size_edit_unavailable' then raise; end if;
  end;
  if exists (select 1 from public.payment_sessions where draft_id=test_draft_id) then raise exception 'payment_created'; end if;
end
$test$;
rollback;
