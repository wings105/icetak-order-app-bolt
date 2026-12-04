
-- Shared advisory courier ETA for all storefront products. No prices, reservations,
-- customer identities, or internal workload counts are returned by the public RPC.
create or replace function public.icetak_checkout_product_eta(
 p_items jsonb,p_delivery text,p_state text,p_postcode text,p_required_date date default null
) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare i jsonb;k text;proc text;review boolean;today date;at_time timestamp;
 h jsonb;region text;state text;eta jsonb;transit jsonb;lo int;hi int;
 load text;extra int;off_lo int;off_hi int;a date;b date;d0 date;d1 date;
 items jsonb:='[]';waiting boolean:=false;risk text;count_items integer; local_at timestamptz:=now();
begin
 if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'invalid_items';end if;
 count_items:=jsonb_array_length(p_items);
 if count_items not between 1 and 50 or octet_length(p_items::text)>20000 then raise exception 'invalid_items';end if;
 if p_delivery is null or p_delivery not in ('spx','jnt','ninja') then raise exception 'invalid_courier';end if;
 at_time:=local_at at time zone 'Asia/Kuala_Lumpur';today:=at_time::date;
 if p_required_date is not null and p_required_date>today+365 then raise exception 'invalid_required_date';end if;
 state:=regexp_replace(lower(left(coalesce(p_state,''),100)),'[^a-z]','','g');
 if coalesce(p_postcode,'') !~ '^[0-9]{5}$' then return jsonb_build_object('status','unknown_address');end if;
 region:=case when state in ('sabah','sarawak','labuan','wplabuan','wilayahpersekutuanlabuan') then 'east'
 when state in ('kelantan','terengganu','pahang','johor','kedah','perlis','perak','selangor','melaka','malacca','negerisembilan','pulaupinang','penang','kualalumpur','wpkualalumpur','wilayahpersekutuankualalumpur','putrajaya','wpputrajaya','wilayahpersekutuanputrajaya') and p_postcode::int<87000 then 'west' end;
 if region is null then return jsonb_build_object('status','unknown_address');end if;
 select coalesce(jsonb_agg(work_date::text),'[]'::jsonb) into h from public.print_desk_holidays where work_date>=today and work_date<=today+400;
 load:=public.icetak_smart_load_status()->>'load';
 eta:=public.icetak_smart_transit_range(p_delivery,state,region);
 transit:=coalesce(eta->'days',case when region='east' then '[5,10]'::jsonb when p_delivery='jnt' then '[1,2]'::jsonb else '[1,3]'::jsonb end);
 lo:=(transit->>0)::int;hi:=(transit->>1)::int;
 d0:=public.icetak_smart_workday(today+case when at_time::time>=time '12:00' then 1 else 0 end,h,0);
 for i in select value from jsonb_array_elements(p_items) loop
   k:=lower(coalesce(i->>'k',i->>'product_type',''));
   if k in ('topper','cake_topper') then k:='printed';end if;
   if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') then return jsonb_build_object('status','unknown_product');end if;
   proc:=case when lower(coalesce(i->>'process',''))='urgent' and k<>'printed' then 'Urgent' else 'Pre-order' end;
   review:=coalesce(i->>'review','')='Need Review' or coalesce(i->>'review_required','')='true' or (k='printed' and coalesce(i->>'review','')='');
   -- Non-acrylic capacity not yet calibrated: use a conservative one-working-day buffer.
   extra:=case when k='acrylic' then case load when 'normal' then 0 when 'peak' then 2 else 1 end else 1 end;
   if proc='Urgent' then off_lo:=0;off_hi:=1;
   elsif k in ('acrylic','mirror','printed') then off_lo:=2;off_hi:=3;
   elsif review then off_lo:=1;off_hi:=2;
   else off_lo:=0;off_hi:=1;end if;
   off_lo:=off_lo+extra;off_hi:=off_hi+extra+case when review then 1 else 0 end;
   d1:=public.icetak_smart_workday(d0,h,off_lo);
   a:=greatest(a,d1);b:=greatest(b,public.icetak_smart_workday(d0,h,off_hi));
   waiting:=waiting or review;
   items:=items||jsonb_build_array(jsonb_build_object('kind',k,'process',proc,'dispatchStart',d1,'dispatchEnd',public.icetak_smart_workday(d0,h,off_hi)));
 end loop;
 risk:=case when p_required_date is null then 'no_deadline' when b+hi<=p_required_date then 'safe' when a+lo<=p_required_date then 'risk' else 'late' end;
 return jsonb_build_object('status','ok','paymentDate',today,'requiredDate',p_required_date,'dispatchStart',a,'dispatchEnd',b,'arrivalStart',a+lo,'arrivalEnd',b+hi,'risk',risk,'waitingReview',waiting,'transitDays',transit,'etaSource',coalesce(eta->>'source','fallback'),'items',items);
end $$;
revoke all on function public.icetak_checkout_product_eta(jsonb,text,text,text,date) from public;
grant execute on function public.icetak_checkout_product_eta(jsonb,text,text,text,date) to anon,authenticated,service_role;
