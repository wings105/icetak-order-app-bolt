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
 locked:=(p_context-'acrylicLoad')||jsonb_build_object('kind',k,'requiredDate',p_date,'load',coalesce(p_context->>'acrylicLoad','busy'),'productionOffsets',offsets,'printedFastPolicy',k='printed','readyPrintFastPolicy',k in ('printed','edible','wafer','burnaway'),'dispatchCutoffPolicy',true,'reviewRequired',review,'process',proc,'selected',jsonb_build_object('service',case when urgent then 'express' else 'standard' end));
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
 if p_locked->>'schemaVersion'='2' and p_locked->>'dispatchCutoffPolicy'='true' and (urgent or (p_locked->>'kind' in ('printed','edible','wafer','burnaway') and not waiting)) then
   -- Cutoff is the base. Peak adds one workday; pending urgent review is conditional and retimed on real approval.
   a:=public.icetak_smart_workday(base,h,case when p_locked->>'load'='peak' then 1 else 0 end);
   b:=public.icetak_smart_workday(base,h,case when p_locked->>'load'='peak' then 2 else 1 end);
 elsif p_locked->>'schemaVersion'='2' and p_locked->>'readyPrintFastPolicy'='true' and p_locked->>'kind' in ('printed','edible','wafer','burnaway') and not waiting and p_locked->>'load' in ('normal','busy') then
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

CREATE OR REPLACE FUNCTION public.icetak_smart_schedule_on_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s public.smart_acrylic_order_schedules%rowtype; c public.production_components%rowtype; v_current jsonb; target bigint; expected bigint; approval timestamptz:=now(); o public.orders%rowtype;
begin
 if new.review_required is not true or lower(coalesce(new.review_status,''))<>'approved' or lower(coalesce(old.review_status,''))='approved' then return new;end if;
 select * into s from public.smart_acrylic_order_schedules where item_id=new.order_item_id for update;
 if not found then return new;end if;
 select * into o from public.orders where id=s.order_id;
 if o.payment_status<>'paid' or coalesce(o.fulfillment_stage,'') in ('shipped','delivered','completed','cancelled','collected') or lower(coalesce(o.status,''))~'cancel|delivered|shipped|completed' then return new;end if;
 if exists(select 1 from public.production_components p where p.order_item_id=s.item_id and p.review_required and lower(coalesce(p.review_status,''))<>'approved') then return new;end if;
 v_current:=public.icetak_smart_retime_schedule(case when s.current_schedule->>'dispatchCutoffPolicy'='true' then s.locked_schedule||'{"dispatchCutoffPolicy":true}'::jsonb else s.locked_schedule end,s.payment_at,true,greatest(approval,s.payment_at));
 target:=round(extract(epoch from ((v_current#>>'{selected,productionDueDate}')::date+time '12:00') at time zone 'Asia/Kuala_Lumpur')*1000)::bigint;
 update public.smart_acrylic_order_schedules set current_schedule=v_current,approval_at=approval,revision=s.revision+1,updated_at=now() where item_id=s.item_id;
 for c in select * from public.production_components where order_item_id=s.item_id and nullif(clickup_task_id,'') is not null and lower(coalesce(clickup_status,'')) not in ('complete','completed','closed') loop
 select target_due_ms into expected from public.smart_acrylic_due_updates where component_id=c.id and state='done' order by revision desc limit 1;
 expected:=coalesce(expected,round(extract(epoch from (s.initial_due_date+time '12:00') at time zone 'Asia/Kuala_Lumpur')*1000)::bigint);
 if expected<>target then
 insert into public.smart_acrylic_due_updates(item_id,component_id,task_id,revision,expected_due_ms,target_due_ms) values(s.item_id,c.id,c.clickup_task_id,s.revision+1,expected,target) on conflict(component_id,revision) do nothing;
 end if;
 end loop;
 return new;
end $function$;

-- Only repair the known ClickBot creation-day regression. Do not override a human edit.
create or replace function public.icetak_smart_repair_clickbot_due()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare s record; before_ms bigint; after_ms bigint; target_ms bigint; paid_day date;
begin
 if new.changed_field is distinct from 'due_date' or jsonb_typeof(new.raw_payload->'history_items') is distinct from 'array'
 or coalesce(new.before_value#>>'{}','') !~ '^[0-9]{13}$' or coalesce(new.after_value#>>'{}','') !~ '^[0-9]{13}$' then return new;end if;
 if not exists(select 1 from jsonb_array_elements(new.raw_payload->'history_items') h where h->>'field'='due_date' and h#>>'{user,id}'='-1' and h#>>'{user,username}'='ClickBot') then return new;end if;
 before_ms:=(new.before_value#>>'{}')::bigint;after_ms:=(new.after_value#>>'{}')::bigint;
 select q.item_id,q.revision,q.current_schedule,q.payment_at,c.id component_id,c.clickup_task_id,o.created_at into s
 from public.production_components c join public.smart_acrylic_order_schedules q on q.item_id=c.order_item_id join public.orders o on o.id=q.order_id
 where c.clickup_task_id=new.task_id and c.clickup_link_source='auto' and o.source in ('customer','customer_portal','draft_engine') and o.payment_status='paid'
 and lower(coalesce(o.delivery_method,'')) in ('spx','jnt','ninja')
 and lower(coalesce(o.status,'')) !~ 'cancel|delivered|shipped|completed'
 and lower(coalesce(c.clickup_status,'')) not in ('complete','completed','closed')
 and new.received_at between o.created_at and o.created_at+interval '15 minutes'
 limit 1;
 if not found or coalesce(s.current_schedule#>>'{selected,productionDueDate}','') !~ '^\d{4}-\d{2}-\d{2}$' then return new;end if;
 target_ms:=round(extract(epoch from ((s.current_schedule#>>'{selected,productionDueDate}')::date+time '12:00') at time zone 'Asia/Kuala_Lumpur')*1000)::bigint;
 paid_day:=(s.payment_at at time zone 'Asia/Kuala_Lumpur')::date;
 if before_ms<>target_ms or after_ms>=target_ms or (to_timestamp(after_ms::numeric/1000) at time zone 'Asia/Kuala_Lumpur')::date<>paid_day then return new;end if;
 insert into public.smart_acrylic_due_updates(item_id,component_id,task_id,revision,expected_due_ms,target_due_ms)
 values(s.item_id,s.component_id,s.clickup_task_id,s.revision,after_ms,target_ms) on conflict(component_id,revision) do nothing;
 return new;
end $$;
revoke all on function public.icetak_smart_repair_clickbot_due() from public,anon,authenticated;
drop trigger if exists icetak_smart_repair_clickbot_due on public.clickup_webhook_events;
create trigger icetak_smart_repair_clickbot_due after insert on public.clickup_webhook_events for each row execute function public.icetak_smart_repair_clickbot_due();
