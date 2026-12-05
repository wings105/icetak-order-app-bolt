begin;
do $$ declare ctx jsonb:='{"schemaVersion":2,"delivery":"jnt","region":"west","holidays":[],"transitDays":[1,2],"acrylicLoad":"normal"}'; i jsonb:='{"k":"printed","size":"1 pc","qty":1,"style":"Happy Birthday","review":"No Review"}'; t timestamptz:='2026-12-05 23:00:00+08'; q jsonb; a jsonb; b jsonb; d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; w jsonb; begin
q:=public.icetak_smart_product_plan(i,ctx,'2026-12-10',t,'Pre-order');if q#>>'{selected,dispatchStart}'<>'2026-12-06' or q#>>'{selected,dispatchEnd}'<>'2026-12-07' then raise exception 'normal ready %',q;end if;
q:=public.icetak_smart_product_plan(i||'{"review":"Need Review"}',ctx,'2026-12-10',t,'Pre-order');if q#>>'{selected,dispatchStart}'<>'2026-12-07' or q#>>'{selected,dispatchEnd}'<>'2026-12-08' or q->>'waitingReview'<>'true' then raise exception 'review %',q;end if;
q:=public.icetak_smart_retime_schedule(q,t,true,'2026-12-06 09:00:00+08');if q#>>'{selected,dispatchStart}'<>'2026-12-06' or q#>>'{selected,dispatchEnd}'<>'2026-12-07' or q->>'waitingReview'<>'false' then raise exception 'approval %',q;end if;
q:=public.icetak_smart_product_plan(i,ctx||'{"acrylicLoad":"busy"}','2026-12-10',t,'Urgent');if q#>>'{selected,dispatchStart}'<>'2026-12-06' or q#>>'{selected,dispatchEnd}'<>'2026-12-07' or q->>'process'<>'Urgent' then raise exception 'busy urgent %',q;end if;
if public.icetak_smart_product_unit_price(i,'Urgent')<>10 then raise exception 'price';end if;
w:=jsonb_build_object('smart_scheduling_mode','auto','items',jsonb_build_array(i||'{"review":"Need Review"}','{"k":"edible","size":"3 inch","qty":1,"style":"Custom","review":"No Review"}'::jsonb));
q:=public.icetak_smart_all_draft_plan(w,'jnt','Pulau Pinang','14100',d+5);if (q#>>'{selected,totalSen}')::numeric<>2190 then raise exception 'mixed price %',q;end if;
a:=public.icetak_direct_checkout_quote_v2(jsonb_build_array(i||'{"review":"Need Review"}'),'jnt','Pulau Pinang','14100',d+14,false);b:=public.icetak_direct_checkout_quote_v2(jsonb_build_array(i||'{"review":"Need Review"}'),'jnt','Pulau Pinang','14100',d+14,true);if a->>'totalSen'<>b->>'totalSen' or b->>'urgentUpgradeApplied'<>'true' then raise exception 'printed upgrade %',b;end if;
end $$;select 'PASS printed ready, review, approval, busy urgent, canonical price, mixed order, no surcharge' result;
rollback;
