begin;

do $test$ declare k text;q jsonb; q2 jsonb; t date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; begin
 for k in select unnest(array['edible','wafer','burnaway','printed','mirror','acrylic']) loop
  q:=public.icetak_checkout_product_eta(jsonb_build_array(jsonb_build_object('k',k,'process','Pre-order','review','No Review')),'spx','Kelantan','15000',t+20);
  if q->>'status'<>'ok' or q->>'risk'<>'safe' or (q->>'arrivalEnd')::date<(q->>'dispatchEnd')::date then raise exception 'bad quote for %: %',k,q;end if;
 end loop;
 q:=public.icetak_checkout_product_eta('[{"k":"edible","process":"Urgent","review":"No Review"},{"k":"printed","process":"Pre-order","review":"Need Review"}]','jnt','Selangor','40000',t+20);
 if jsonb_array_length(q->'items')<>2 or q->>'waitingReview'<>'true' or q->>'dispatchEnd'<>q#>>'{items,1,dispatchEnd}' then raise exception 'mixed cart %',q;end if;
 q2:=public.icetak_checkout_product_eta('[{"k":"edible","process":"Pre-order"}]','spx','Sabah','88000',t+20);
 if q2->>'status'<>'ok' or q2#>>'{transitDays,1}' is null then raise exception 'east %',q2;end if;
 if public.icetak_checkout_product_eta('[{"k":"acrylic"}]','spx','Unknown','15000',t)->>'status'<>'unknown_address' then raise exception 'bad address';end if;
 if public.icetak_checkout_product_eta('[{"k":"unknown"}]','spx','Kelantan','15000',t)->>'status'<>'unknown_product' then raise exception 'bad product';end if;
 q:=public.icetak_checkout_product_eta('[{"k":"edible","process":"Urgent"}]','spx','Kelantan','15000',t);
 if q->>'risk'<>'late' then raise exception 'same-day delivery falsely safe %',q;end if;
end $test$;
select 'PASS: all six categories, mixed cart, east region, invalid address/product, late deadline' result;

rollback;
