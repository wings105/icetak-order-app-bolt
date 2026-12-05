begin;
do $$ declare ctx jsonb:='{"schemaVersion":2,"delivery":"jnt","region":"west","holidays":[],"transitDays":[1,2],"acrylicLoad":"busy"}'; k text; proc text; l text; q jsonb; i jsonb; t timestamptz:='2026-12-06 09:00:00+08'; begin
foreach k in array array['printed','edible','wafer','burnaway'] loop
 i:=jsonb_build_object('k',k,'review','No Review');
 foreach proc in array array['Pre-order','Urgent'] loop
 foreach l in array array['normal','busy'] loop
 q:=public.icetak_smart_product_plan(i,ctx||jsonb_build_object('acrylicLoad',l),'2026-12-10',t,proc);
 if q#>>'{selected,dispatchStart}' is distinct from '2026-12-06' or q#>>'{selected,dispatchEnd}' is distinct from '2026-12-07' or q#>>'{selected,arrivalStart}' is distinct from '2026-12-07' or q#>>'{selected,arrivalEnd}' is distinct from '2026-12-09' then raise exception 'ready % % % %',k,proc,l,q;end if;
 end loop;end loop;
 q:=public.icetak_smart_product_plan(i,ctx,'2026-12-10','2026-12-06 12:01:00+08','Pre-order');
 if q#>>'{selected,dispatchStart}'<>'2026-12-07' or q#>>'{selected,dispatchEnd}'<>'2026-12-08' then raise exception 'cutoff';end if;
 q:=public.icetak_smart_product_plan(i,ctx,'2026-12-10','2026-12-10 09:00:00+08','Pre-order');
 if q#>>'{selected,dispatchStart}'<>'2026-12-10' or q#>>'{selected,dispatchEnd}'<>'2026-12-12' then raise exception 'friday';end if;
 q:=public.icetak_smart_product_plan(i,ctx||'{"holidays":["2026-12-06"]}','2026-12-10',t,'Pre-order');
 if q#>>'{selected,dispatchStart}'<>'2026-12-07' then raise exception 'holiday';end if;
 q:=public.icetak_smart_product_plan(i,ctx||'{"acrylicLoad":"peak"}','2026-12-10',t,'Pre-order');
 if q#>>'{selected,dispatchStart}'<>'2026-12-08' then raise exception 'peak';end if;
 q:=public.icetak_smart_product_plan(i||'{"review":"Need Review"}',ctx,'2026-12-10',t,'Pre-order');
 if q->>'waitingReview'<>'true' then raise exception 'review';end if;
 q:=public.icetak_smart_retime_schedule(q,t,true,'2026-12-06 10:00:00+08');
 if q->>'waitingReview'<>'false' or q#>>'{selected,dispatchStart}'<>'2026-12-06' or q#>>'{selected,dispatchEnd}'<>'2026-12-07' then raise exception 'approval';end if;
 end loop;
 q:=public.icetak_smart_product_plan('{"k":"acrylic","review":"No Review"}',ctx,'2026-12-10',t,'Pre-order');
 if q#>>'{selected,dispatchStart}'<>'2026-12-09' then raise exception 'acrylic changed';end if;
 q:=public.icetak_smart_product_plan('{"k":"printed","review":"No Review"}',ctx,'2026-12-10',t,'Pre-order');
 q:=public.icetak_smart_retime_schedule(q-'readyPrintFastPolicy',t,false,null);
 if q#>>'{selected,dispatchEnd}'<>'2026-12-08' then raise exception 'old lock changed';end if;
end $$;select 'PASS: ready print 0–1 days, cutoff, Friday, holiday, Peak, review/approval, acrylic and legacy locks' result;
rollback;
