-- Restore only while the wrapper and guard still have the definitions from this release.
drop trigger icetak_check_seller_quote_v1 on public.qrpay_order_drafts;
drop function public.icetak_guard_seller_quote_v1();
CREATE OR REPLACE FUNCTION public.icetak_enrich_draft_quick_order_v13(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.icetak_apply_draft_price_overrides_v15(
    public.icetak_clean_draft_address_v14(
      public.icetak_enrich_draft_quick_order_v14_core(p_payload)
    )
  );
$function$
drop function public.icetak_seller_quote_check_v1(jsonb,jsonb);
