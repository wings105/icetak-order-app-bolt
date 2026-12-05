CREATE OR REPLACE FUNCTION public.icetak_smart_product_plan(p_item jsonb, p_context jsonb, p_date date, p_at timestamp with time zone, p_process text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k text:=public.icetak_smart_kind(coalesce(p_item->>'k',p_item->>'product_type'));review boolean;urgent boolean;offsets jsonb;locked jsonb;proc text;
begin
 if k not in ('acrylic','mirror','edible','wafer','burnaway','printed') or p_context is null then return null;end if;
 review:=coalesce(p_item->>'review','')='Need Review' or coalesce(p_item->>'review_required','')='true' or (k='printed' and coalesce(p_item->>'review','')='' and p_item->>'review_required' is null);
 urgent:=lower(coalesce(p_process,''))='urgent';
 proc:=case when urgent then 'Urgent' else 'Pre-order' end;
 offsets:=case when urgent then '[0,1]'::jsonb when k in ('acrylic','mirror') then '[2,3]'::jsonb when k='printed' and review then '[1,1]'::jsonb when k='printed' then '[0,1]'::jsonb when review then '[1,2]'::jsonb else '[0,1]'::jsonb end;
 locked:=(p_context-'acrylicLoad')||jsonb_build_object('kind',k,'requiredDate',p_date,'load',coalesce(p_context->>'acrylicLoad','busy'),'productionOffsets',offsets,'printedFastPolicy',k='printed','readyPrintFastPolicy',k in ('printed','edible','wafer','burnaway'),'reviewRequired',review,'process',proc,'selected',jsonb_build_object('service',case when urgent then 'express' else 'standard' end));
 return public.icetak_smart_retime_schedule(locked,p_at,review,null)-'actualPaymentAt';
end $function$;

CREATE OR REPLACE FUNCTION public.icetak_smart_retime_schedule(p_locked jsonb, p_paid timestamp with time zone, p_review boolean, p_approved timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s jsonb:=p_locked->'selected'; v_local_time timestamp; day0 date; base date; a date; b date; e date; l date; need date; h jsonb; extra int; start_extra int; lo int; hi int; urgent boolean; waiting boolean; risk text;
begin
 if p_paid is null or s->>'service' not in ('standard','express') or s->>'service' is null or p_locked->>'delivery' not in ('spx','jnt','ninja') or p_locked->>'region' not in ('west','east') then raise exception 'smart_invalid_locked_schedule';end if;
 if p_approved is not null and (not p_review or p_approved<p_paid) then raise exception 'smart_invalid_approval';end if;
 h:=coalesce(p_locked->'holidays','[]');
 lo:=(p_locked#>>'{transitDays,0}')::int;hi:=(p_locked#>>'{transitDays,1}')::int;
 if lo is null or hi is null or lo<1 or hi<lo or hi>60 then raise exception 'smart_invalid_transit';end if;
 v_local_time:=coalesce(p_approved,p_paid) at time zone 'Asia/Kuala_Lumpur';
 day0:=v_local_time::date; if v_local_time::time>=time '12:00' then day0:=day0+1;end if;
 base:=public.icetak_smart_workday(day0,h,0);
 extra:=case p_locked->>'load' when 'normal' then 0 when 'peak' then 2 else 1 end;
 urgent:=s->>'service'='express';waiting:=p_review and p_approved is null;
 -- Busy extends the upper estimate, not the earliest urgent target. Peak and waiting review retain their buffer.
 start_extra:=case when urgent and not waiting and p_locked->>'load'='busy' then 0 else extra end;
 if p_locked->>'schemaVersion'='2' and p_locked->>'readyPrintFastPolicy'='true' and p_locked->>'kind' in ('printed','edible','wafer','burnaway') and not waiting and p_locked->>'load' in ('normal','busy') then
   -- Ready to produce: payment/approval cutoff plus 0–1 working days; no Busy penalty.
   a:=base;
   b:=public.icetak_smart_workday(base,h,1);
 elsif p_locked->>'schemaVersion'='2' and p_locked->>'printedFastPolicy'='true' and p_locked->>'kind'='printed' then
   a:=public.icetak_smart_workday(base,h,case when p_locked->>'load'='peak' then 2 else 0 end+case when waiting and not urgent then 1 else 0 end);
   b:=public.icetak_smart_workday(base,h,1+case when p_locked->>'load'='peak' then 2 when p_locked->>'load'='busy' and not urgent then 1 else 0 end+case when waiting then 1 else 0 end);
 elsif p_locked->>'schemaVersion'='2' then
   if jsonb_typeof(p_locked->'productionOffsets') is distinct from 'array' or jsonb_array_length(p_locked->'productionOffsets')<>2 then raise exception 'smart_invalid_offsets';end if;
   a:=public.icetak_smart_workday(base,h,start_extra+(p_locked#>>'{productionOffsets,0}')::int);
   b:=public.icetak_smart_workday(base,h,extra+(p_locked#>>'{productionOffsets,1}')::int+case when waiting then 1 else 0 end);
 else
   a:=public.icetak_smart_workday(base,h,start_extra+case when urgent then 0 else 2 end);
   b:=public.icetak_smart_workday(base,h,extra+case when urgent then 1 else 3 end+case when waiting then 1 else 0 end);
 end if;
 e:=a+lo;l:=b+hi;need:=nullif(p_locked->>'requiredDate','')::date;
 risk:=case when need is null then 'no_deadline' when l<=need then 'safe' when e<=need then 'risk' else 'late' end;
 return p_locked||jsonb_build_object('actualPaymentAt',p_paid,'approvedAt',p_approved,'waitingReview',waiting,'selected',s||jsonb_build_object('dispatchStart',a,'dispatchEnd',b,'arrivalStart',e,'arrivalEnd',l,'productionDueDate',a,'risk',risk));
end $function$;
