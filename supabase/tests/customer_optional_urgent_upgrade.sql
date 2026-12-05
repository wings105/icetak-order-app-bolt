begin;
do $$ declare i jsonb:='[{"k":"acrylic","size":"A6 Standard","qty":1,"style":"Gold","review":"No Review"}]'; w jsonb; a jsonb; b jsonb; c jsonb; d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; begin
w:=jsonb_build_object('smart_scheduling_mode','auto','items',i);
a:=public.icetak_smart_all_draft_plan(w,'jnt','Selangor','47100',d+14);
b:=public.icetak_smart_all_draft_plan(w||'{"customer_force_urgent":true}','jnt','Selangor','47100',d+14);
if a->>'urgentUpgradeAvailable'<>'true' or a#>>'{selected,service}'<>'standard' or b->>'urgentUpgradeApplied'<>'true' or b#>>'{selected,service}'<>'express' or (b#>>'{selected,totalSen}')::numeric-(a#>>'{selected,totalSen}')::numeric<>500 or (b#>>'{selected,arrivalStart}')::date>=(a#>>'{selected,arrivalStart}')::date then raise exception 'draft upgrade %, %',a,b;end if;
c:=public.icetak_smart_all_priced_work(w,b);if c#>>'{items,0,process}'<>'Urgent' or (c#>>'{items,0,price}')::numeric<>25 then raise exception 'draft lock';end if;
a:=public.icetak_direct_checkout_quote_v2(i,'jnt','Selangor','47100',d+14,false);b:=public.icetak_direct_checkout_quote_v2(i,'jnt','Selangor','47100',d+14,true);
if a->>'urgentUpgradeAvailable'<>'true' or b->>'urgentUpgradeApplied'<>'true' or (b->>'totalSen')::numeric-(a->>'totalSen')::numeric<>500 or a->>'fingerprint'=b->>'fingerprint' or b#>>'{items,0,process}'<>'Urgent' then raise exception 'direct upgrade';end if;
if public.icetak_direct_checkout_quote(i,'jnt','Selangor','47100',d+14)->>'fingerprint'<>a->>'fingerprint' then raise exception 'legacy compatibility';end if;
c:=public.icetak_direct_checkout_quote_v2(i,'jnt','Selangor','47100',d,true);if c->>'urgentUpgradeAvailable'<>'false' or c->>'urgentUpgradeApplied'<>'false' or c#>>'{items,0,process}'<>'Urgent' then raise exception 'automatic urgent %',c;end if;
c:=public.icetak_direct_checkout_quote_v2(i,'jnt','Selangor','47100',null,true);if c->>'urgentUpgradeApplied'<>'true' then raise exception 'no deadline upgrade';end if;
c:=public.icetak_direct_checkout_quote_v2('[{"k":"printed","size":"1 pc","qty":1,"style":"","review":"No Review"}]','jnt','Selangor','47100',d+14,true);if c->>'urgentUpgradeAvailable'<>'false' or c->>'urgentUpgradeApplied'<>'false' then raise exception 'printed upgrade';end if;
end $$;select 'PASS: draft/direct upgrade, price and fingerprint, automatic urgent, no deadline, printed unsupported, legacy quote' result;
rollback;
