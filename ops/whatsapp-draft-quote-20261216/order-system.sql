-- Scope: new Inbox chat and pickup proposals. No order, customer or payment backfill.
set local lock_timeout = '4s';
do $$
begin
  if md5(pg_get_functiondef('public.icetak_enrich_draft_quick_order_v13(jsonb)'::regprocedure))
      <> '0093729d67de372bde1da06fa4db260b' then
    raise exception 'Review current Quick Order wrapper before deployment';
  end if;
end $$;

create function public.icetak_seller_quote_check_v1(q jsonb, w jsonb)
returns text language plpgsql immutable security invoker set search_path=pg_catalog,pg_temp as $$
declare
  f jsonb:=q->'finished';
  i jsonb:=w#>'{items,0}';
  sums jsonb;
begin
  if q->>'version' is distinct from 'seller-quote-v1' then return null; end if;
  sums:=public.icetak_qrpay_draft_totals(w);
  if f is not null and (
       jsonb_array_length(w->'items') is distinct from 1
       or coalesce(i->>'k',i->>'product_type') is distinct from 'edible'
       or i->>'size' is distinct from f->>'size' or i->>'style' is distinct from f->>'style'
       or i->>'qty' is distinct from f->>'qty'
       or (sums->>'item_subtotal')::numeric*100 is distinct from (f->>'product_sen')::numeric)
    then return 'Semak saiz siap, bentuk, bilangan keping dan subtotal edible dalam quotation.'; end if;
  if q ? 'cutting_sen' and (sums->>'custom_addon')::numeric*100 is distinct from (q->>'cutting_sen')::numeric
    then return 'Caj potong perlu sama dengan jumlah caj dalam quotation, sekali sahaja.'; end if;
  if q->>'free_shipping'='true' and (w->>'delivery'<>'pickup' and w->>'free_shipping' is distinct from 'true'
       or (sums->>'shipping_fee')::numeric<>0)
    then return 'Semak postage percuma dalam quotation.'; end if;
  if q->>'expected_sen' is not null and (sums->>'draft_total')::numeric*100 is distinct from (q->>'expected_sen')::numeric
    then return 'Jumlah draf RM'||(sums->>'draft_total')||' berbeza daripada quotation RM'||round((q->>'expected_sen')::numeric/100,2)||'.'; end if;
  return null;
end $$;
revoke execute on function public.icetak_seller_quote_check_v1(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.icetak_seller_quote_check_v1(jsonb,jsonb) to service_role;

create or replace function public.icetak_enrich_draft_quick_order_v13(p_payload jsonb)
returns jsonb language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare
  v jsonb:=public.icetak_clean_draft_address_v14(public.icetak_enrich_draft_quick_order_v14_core(p_payload));
  q jsonb:=p_payload#>'{evidence,seller_quote}';
  f jsonb:=q->'finished';
  i jsonb:=v#>'{items,0}';
  problem text;
begin
  if q->>'version' is distinct from 'seller-quote-v1' or coalesce(p_payload->>'source_type','') not in ('chat_trigger','pickup_trigger')
    then return public.icetak_apply_draft_price_overrides_v15(v); end if;
  -- v14 can interpret sheet counts as finished units. Only rebind a single supported item.
  if f is not null and jsonb_array_length(v->'items')=1 and i->>'k'='edible'
      and f->>'size' ~ '^([3-7](\.5)?) inch$' and f->>'style' in ('Round / Bulat','Square / Petak','Love Shape / Hati')
      and f->>'qty' ~ '^[1-9][0-9]{0,3}$' and f->>'sheets' ~ '^[1-9][0-9]{0,3}$'
      and (p_payload#>>'{items,0,size}',p_payload#>>'{items,0,style}',p_payload#>>'{items,0,qty}') =
          (f->>'size',f->>'style',f->>'qty') then
    i:=(i-'seller_deal_price')||jsonb_build_object('size',f->>'size','style',f->>'style','qty',(f->>'qty')::int,
       'price',public.icetak_quick_order_price('edible',i->>'process',f->>'size',f->>'style',i->>'review'));
    v:=jsonb_set(v,'{items,0}',i);
  end if;
  if q->>'free_shipping'='true' and p_payload->>'free_shipping'='true'
    and v->>'delivery' in ('spx','jnt','ninja') then
    v:=v||jsonb_build_object('free_shipping',true,'delivery_fee',0);
  end if;
  v:=public.icetak_apply_draft_price_overrides_v15(v);
  problem:=public.icetak_seller_quote_check_v1(q,v);
  if problem is not null then
    v:=v||jsonb_build_object('admin_remark',concat_ws(' ','SEMAK QUOTATION.',problem,v->>'admin_remark'));
  end if;
  q:=q||jsonb_build_object('check_error',problem,'computed_sen',round((public.icetak_qrpay_draft_totals(v)->>'draft_total')::numeric*100),
      'review_required',problem is not null or coalesce(jsonb_array_length(q->'issues'),0)>0);
  return jsonb_set(v,'{evidence}',(v->'evidence')||jsonb_build_object(
    'seller_quote',q,'worker_version','quick-order-seller-quote-v1'));
end $$;

-- Use the server's frozen evidence even when an old browser tab omits it.
create function public.icetak_guard_seller_quote_v1() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  q jsonb:=old.evidence->'seller_quote';
  issue text;
begin
  if old.source_type not in ('chat_trigger','pickup_trigger') or old.status<>'pending_admin'
     or old.order_id is not null or old.payment_session_id is not null
     or q->>'version' is distinct from 'seller-quote-v1' then return new; end if;
  issue:=public.icetak_seller_quote_check_v1(q,new.working_draft);
  if issue is not null then
    raise exception 'Semak quotation sebelum lulus. % Betulkan butiran atau jana semula selepas sebut harga baharu.',issue;
  end if;
  if coalesce(jsonb_array_length(q->'issues'),0)>0 and not exists (
    select 1 from public.qrpay_order_draft_events e where e.draft_id=old.id and e.event_type='admin_saved'
    and e.after_data=old.working_draft
  ) then raise exception 'Semak butiran quotation yang kurang jelas dan simpan draf dahulu. %',q->'issues'; end if;
  return new;
end $$;
revoke execute on function public.icetak_guard_seller_quote_v1() from public,anon,authenticated;
create trigger icetak_check_seller_quote_v1 before update of status,admin_approved_at on public.qrpay_order_drafts
for each row when (old.status='pending_admin' and (new.status in ('ready_customer','confirmed','awaiting_payment')
  or (old.admin_approved_at is null and new.admin_approved_at is not null)))
execute function public.icetak_guard_seller_quote_v1();
