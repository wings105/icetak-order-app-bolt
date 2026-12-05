begin;
do $$ declare ctx jsonb:='{"schemaVersion":2,"delivery":"jnt","region":"west","holidays":[],"transitDays":[1,2],"acrylicLoad":"busy"}'; k text; l text; t timestamptz; q jsonb; expect date; i jsonb; begin
foreach k in array array['printed','edible','wafer','burnaway','acrylic','mirror'] loop
 foreach l in array array['normal','busy','peak'] loop
  foreach t in array array['2026-12-05 09:00:00+08'::timestamptz,'2026-12-05 23:11:00+08'::timestamptz] loop
   i:=jsonb_build_object('k',k,'review','Need Review');
   expect:=(t at time zone 'Asia/Kuala_Lumpur')::date+case when (t at time zone 'Asia/Kuala_Lumpur')::time>=time '12:00' then 1 else 0 end+case when l='peak' then 1 else 0 end;
   q:=public.icetak_smart_product_plan(i,ctx||jsonb_build_object('acrylicLoad',l),'2026-12-08',t,'Urgent');
   if q#>>'{selected,productionDueDate}' is distinct from expect::text or q#>>'{selected,dispatchEnd}' is distinct from (expect+1)::text or q->>'waitingReview'<>'true' then raise exception 'due mismatch % % % %',k,l,t,q;end if;
  end loop;
 end loop;
end loop;
q:=public.icetak_smart_product_plan('{"k":"printed","review":"No Review"}',ctx,'2026-12-08','2026-12-05 23:11:00+08','Pre-order');
if q#>>'{selected,dispatchStart}'<>'2026-12-06' or q#>>'{selected,dispatchEnd}'<>'2026-12-07' then raise exception 'ready';end if;
q:=public.icetak_smart_product_plan('{"k":"acrylic","review":"No Review"}',ctx,'2026-12-12','2026-12-05 23:11:00+08','Pre-order');if q#>>'{selected,dispatchStart}'<>'2026-12-09' then raise exception 'acrylic';end if;
q:=public.icetak_smart_product_plan('{"k":"printed","review":"Need Review"}',ctx,'2026-12-08','2026-12-05 23:11:00+08','Urgent');
q:=public.icetak_smart_retime_schedule(q,'2026-12-05 23:11:00+08',true,'2026-12-06 13:00:00+08');
if q#>>'{selected,dispatchStart}'<>'2026-12-07' or q#>>'{selected,dispatchEnd}'<>'2026-12-08' or q->>'waitingReview'<>'false' then raise exception 'approval';end if;
q:=public.icetak_smart_product_plan('{"k":"printed","review":"No Review"}',ctx,'2026-12-12','2026-12-10 13:00:00+08','Urgent');if q#>>'{selected,dispatchStart}'<>'2026-12-12' then raise exception 'friday';end if;
end $$;select 'PASS dispatch cutoff and Peak: 36 urgent matrix cases, ready, approval, acrylic, Friday' result;
rollback;
