-- Smoke tests in this transaction. The guard runs against temporary rows only.
do $test$
declare
  inp jsonb:=$data$
  {
    "source_type":"chat_trigger","delivery":"spx","delivery_fee":0,"free_shipping":true,
    "customer":{},"items":[{"k":"edible","qty":20,"size":"4 inch","style":"Round / Bulat","price":6,"customization":{"cutting":true}}],
    "price_adjustments":{"custom_addon":25,"custom_addon_reason":"Caj potong"},
    "evidence":{"messages":[{"id":"sample","at":"2026-12-16T11:54:43Z","direction":"outbound","text":"Saiz: 4 inci (bulat)\nKuantiti: 20 pcs (5 helai A4)\nEdible Image: 5 helai × RM24 = RM120\nCaj potong: 5 helai × RM5 = RM25\nPostage: ~RM4.50~ FREE\nJumlah keseluruhan: RM145.00"}],"seller_quote":{"version":"seller-quote-v1","message_ids":["sample"],"expected_sen":14500,"cutting_sen":2500,"free_shipping":true,"finished":{"qty":20,"size":"4 inch","style":"Round / Bulat","sheets":5,"product_sen":12000},"issues":[]}}
  }$data$;
  w jsonb;
  q jsonb;
  old_input jsonb;
  rejected boolean:=false;
begin
  w:=public.icetak_enrich_draft_quick_order_v13(inp);
  q:=w#>'{evidence,seller_quote}';
  if q->>'review_required' is distinct from 'false' or q->>'computed_sen' is distinct from '14500'
     or (w#>>'{items,0,price}')::numeric is distinct from 6
     or w#>>'{items,0,size}' is distinct from '4 inch' or w#>>'{items,0,qty}' is distinct from '20'
     or (w->>'delivery_fee')::numeric is distinct from 0
     or w#>>'{items,0,seller_deal_price}' is not null
     then raise exception 'Quote arithmetic failed %',q; end if;
  if public.icetak_seller_quote_check_v1(q,jsonb_set(w,'{items,0,size}','"A4"')) is null
     or public.icetak_seller_quote_check_v1(q,jsonb_set(w,'{items,0,qty}','5')) is null
     or public.icetak_seller_quote_check_v1(q,jsonb_set(w,'{price_adjustments,custom_addon}','0')) is null
     or public.icetak_seller_quote_check_v1(q,jsonb_set(w,'{delivery_fee}','4.5')) is null
     or public.icetak_seller_quote_check_v1(q,jsonb_set(w,'{price_adjustments,discount_value}','1')) is null
     then raise exception 'Mismatch passed'; end if;
  old_input:=inp#-'{evidence,seller_quote}';
  if public.icetak_enrich_draft_quick_order_v13(old_input) is distinct from
    public.icetak_apply_draft_price_overrides_v15(public.icetak_clean_draft_address_v14(public.icetak_enrich_draft_quick_order_v14_core(old_input)))
    then raise exception 'Legacy drift'; end if;
  create temporary table quote_smoke(id uuid,status text,source_type text,order_id uuid,payment_session_id uuid,working_draft jsonb,evidence jsonb) on commit drop;
  create trigger test_quote before update of status on quote_smoke for each row execute function public.icetak_guard_seller_quote_v1();
  insert into quote_smoke values(gen_random_uuid(),'pending_admin','chat_trigger',null,null,w,w->'evidence');
  begin
    update quote_smoke set status='ready_customer',working_draft=jsonb_set(w,'{items,0,seller_deal_price}','25');
  exception when raise_exception then
    if SQLERRM not like 'Semak quotation%' then raise; end if;
    rejected:=true;
  end;
  if not rejected then raise exception 'Did not reject incorrect deal'; end if;
  update quote_smoke set status='ready_customer',working_draft=w-'evidence';
  if not exists(select 1 from quote_smoke where status='ready_customer') then raise exception 'Correct draft rejected'; end if;
end $test$;
