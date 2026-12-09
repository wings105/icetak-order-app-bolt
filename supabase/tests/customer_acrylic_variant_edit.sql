-- Synthetic unpaid Acrylic quotations; no customer messages, order or payment.
begin;
do $test$
declare
 t text:='qrc_'||replace(gen_random_uuid()::text,'-','');
 d public.qrpay_order_drafts%rowtype; id_test uuid; opt jsonb; result jsonb;
 old_colour text:='Gold'; blocked_colour text:='Silver Glitter';
 work jsonb:='{"delivery":"spx","delivery_fee":4.5,"smart_scheduling_mode":"auto","items":[{"k":"acrylic","title":"Acrylic Cake Topper","qty":1,"size":"A7 Mini","style":"Gold","process":"Pre-order","review":"Need Review","review_required":true,"price":12,"catalog_price":12,"wording":"Fixture","customization":{"reference_url":"https://example.invalid/reference.png"}}]}'::jsonb;
begin
 if not public.icetak_acrylic_customer_pair_available('A6 Standard','Silver',1,false) then raise exception 'fixture_requires_one_silver_a6'; end if;
 if public.icetak_acrylic_customer_pair_available('A5 Large',blocked_colour,1,false) then raise exception 'fixture_requires_unavailable_glitter_a5'; end if;
 insert into public.qrpay_order_drafts(source_type,status,customer_status,customer_review_token,
  payment_mode,payment_required,payment_status,admin_approved_at,customer_link_sent_at,working_draft,version,draft_total,item_subtotal,shipping_fee)
 values('chat_trigger','ready_customer','ready',t,'prepaid',true,'unpaid',now(),now(),work,2,16.50,12,4.50)
 returning qrpay_order_drafts.id into id_test;
 perform public.icetak_customer_request_draft_change(t,'Size / Variation: update size and colour','customer-link');
 opt:=public.icetak_customer_edit_acrylic_variant(t,2,null,null);
 if not (opt->'choices' @> '[{"size":"A6 Standard","colour":"Silver"}]'::jsonb)
  or (opt->'choices' @> '[{"size":"A5 Large","colour":"Silver Glitter"}]'::jsonb) then raise exception 'incorrect_variant_options'; end if;
 begin
   perform public.icetak_customer_edit_acrylic_variant(t,1,'A6 Standard','Silver');raise exception 'stale_quote_changed';
 exception when raise_exception then if sqlerrm<>'quote_changed' then raise; end if;
 end;
 begin
   perform public.icetak_customer_edit_acrylic_variant(t,2,'A5 Large',blocked_colour);raise exception 'configured_pair_out_of_stock_accepted';
 exception when raise_exception then if sqlerrm<>'acrylic_variant_stock_unavailable' then raise; end if;
 end;
 begin
   perform public.icetak_customer_edit_acrylic_variant(t,2,'A6 Standard','Invisible');raise exception 'unlisted_pair_accepted';
 exception when raise_exception then if sqlerrm<>'acrylic_variant_edit_invalid' then raise; end if;
 end;
 result:=public.icetak_customer_edit_acrylic_variant(t,2,'A6 Standard','Silver');
 select * into d from public.qrpay_order_drafts where customer_review_token=t;
 if d.version<>3 or d.status<>'ready_customer' or d.customer_status<>'ready'
  or (result->>'draft_total')::numeric<>24.50 or d.working_draft->'items'->0->>'size'<>'A6 Standard'
  or d.working_draft->'items'->0->>'style'<>'Silver' or d.working_draft->'items'->0->>'wording'<>'Fixture'
  or d.working_draft->'items'->0->>'review_required'<>'true'
  or (d.working_draft->'items'->0)#>>'{customization,reference_url}' is distinct from 'https://example.invalid/reference.png'
  or d.working_draft->>'customer_edited_acrylic_variant'<>'true'
 then raise exception 'variant_update_wrong'; end if;
 -- Synthetic marker change simulates availability changing before checkout.
 update public.qrpay_order_drafts
 set working_draft=jsonb_set(jsonb_set(working_draft,'{items,0,size}','"A5 Large"'::jsonb),'{items,0,style}',to_jsonb(blocked_colour))
 where customer_review_token=t;
 begin
   perform public.icetak_customer_confirm_checkout(t,'{}'::jsonb,'spx',3,'customer-link');raise exception 'stock_changed_but_payment_started';
 exception when raise_exception then if sqlerrm<>'acrylic_variant_stock_unavailable' then raise; end if;
 end;
 update public.qrpay_order_drafts set status='rejected' where customer_review_token=t;
 begin
   perform public.icetak_customer_edit_acrylic_variant(t,3,'A6 Standard','Silver');raise exception 'cancelled_quote_changed';
 exception when raise_exception then if sqlerrm<>'acrylic_variant_edit_unavailable' then raise; end if;
 end;
 if exists (select 1 from public.payment_sessions where draft_id=id_test) then raise exception 'payment_created'; end if;
end
$test$;
rollback;
