
-- Retain the purchased process/price. Operational ETA is a separate service-only record,
-- so review updates never modify the commercial order item or trigger stock recalculation.
create table if not exists public.smart_acrylic_order_schedules(
 item_id uuid primary key references public.order_items(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 locked_schedule jsonb not null,
 current_schedule jsonb not null,
 payment_at timestamptz not null,
 initial_due_date date not null,
 approval_at timestamptz,
 revision integer not null default 1,
 updated_at timestamptz not null default now()
);
alter table public.smart_acrylic_order_schedules enable row level security;
revoke all on public.smart_acrylic_order_schedules from public,anon,authenticated;
grant select,insert,update,delete on public.smart_acrylic_order_schedules to service_role;
create index if not exists smart_acrylic_schedule_order_idx on public.smart_acrylic_order_schedules(order_id);

create table if not exists public.smart_acrylic_due_updates(
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null references public.smart_acrylic_order_schedules(item_id) on delete cascade,
 component_id uuid not null references public.production_components(id) on delete cascade,
 task_id text not null,
 revision integer not null,
 expected_due_ms bigint not null,
 target_due_ms bigint not null,
 state text not null default 'queued' check(state in ('queued','processing','retry','done','conflict','superseded','failed')),
 attempts integer not null default 0,
 lease uuid,
 lease_until timestamptz,
 next_attempt_at timestamptz not null default now(),
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(component_id,revision)
);
alter table public.smart_acrylic_due_updates enable row level security;
revoke all on public.smart_acrylic_due_updates from public,anon,authenticated;
grant select,insert,update,delete on public.smart_acrylic_due_updates to service_role;
create index if not exists smart_acrylic_due_pending_idx on public.smart_acrylic_due_updates(state,next_attempt_at);

create or replace function public.icetak_smart_workday(p_day date,p_holidays jsonb,p_offset integer)
returns date language plpgsql immutable set search_path=public,pg_temp as $$
declare d date:=p_day; n int:=p_offset; attempts int:=0;
begin
 if n<0 or n>30 or d is null then raise exception 'smart_invalid_workday'; end if;
 loop
 if extract(isodow from d)<>5 and not (coalesce(p_holidays,'[]') ? d::text) then
   if n=0 then return d; end if; n:=n-1;
 end if;
 d:=d+1; attempts:=attempts+1; if attempts>370 then raise exception 'smart_no_workday';end if;
 end loop;
end $$;
revoke all on function public.icetak_smart_workday(date,jsonb,integer) from public,anon,authenticated;
grant execute on function public.icetak_smart_workday(date,jsonb,integer) to service_role;

create or replace function public.icetak_smart_retime_schedule(p_locked jsonb,p_paid timestamptz,p_review boolean,p_approved timestamptz default null)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare s jsonb:=p_locked->'selected'; v_local_time timestamp; day0 date; base date; a date; b date; e date; l date; need date; h jsonb; extra int; lo int; hi int; urgent boolean; waiting boolean; risk text;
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
 a:=public.icetak_smart_workday(base,h,extra+case when urgent then 0 else 2 end);
 b:=public.icetak_smart_workday(base,h,extra+case when urgent then 1 else 3 end+case when waiting then 1 else 0 end);
 e:=a+lo;l:=b+hi;need:=nullif(p_locked->>'requiredDate','')::date;
 risk:=case when need is null then 'no_deadline' when l<=need then 'safe' when e<=need then 'risk' else 'late' end;
 return p_locked||jsonb_build_object('actualPaymentAt',p_paid,'approvedAt',p_approved,'waitingReview',waiting,'selected',s||jsonb_build_object('dispatchStart',a,'dispatchEnd',b,'arrivalStart',e,'arrivalEnd',l,'productionDueDate',a,'risk',risk));
end $$;
revoke all on function public.icetak_smart_retime_schedule(jsonb,timestamptz,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.icetak_smart_retime_schedule(jsonb,timestamptz,boolean,timestamptz) to service_role;

create or replace function public.icetak_smart_schedule_on_item()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare o public.orders%rowtype;d public.qrpay_order_drafts%rowtype; locked jsonb; v_current jsonb; paid timestamptz;
begin
 locked:=new.customization->'smart_schedule';
 if locked is null or coalesce(new.k,new.product_type,'')<>'acrylic' then return new;end if;
 select * into o from public.orders where id=new.order_id;
 if o.source is distinct from 'draft_engine' or coalesce(o.external_order_id,'') !~ '^draft:[0-9a-f-]{36}$' or lower(coalesce(o.delivery_method,'')) not in ('spx','jnt','ninja') then return new;end if;
 select * into d from public.qrpay_order_drafts where id=substring(o.external_order_id from 7)::uuid;
 if not found or d.payment_mode<>'prepaid' or d.payment_status<>'paid' or d.working_draft->>'smart_scheduling_mode' is distinct from 'auto' or d.working_draft->'smart_schedule' is distinct from locked then return new;end if;
 select t.paid_at into paid from public.payment_transactions t where (d.transaction_id is not null and t.transaction_id=d.transaction_id) or (d.payment_session_id is not null and t.payment_session_id=d.payment_session_id) order by t.paid_at desc nulls last limit 1;
 if paid is null then select matched_at into paid from public.payment_sessions where id=d.payment_session_id;end if;
 paid:=coalesce(paid,now());
 v_current:=public.icetak_smart_retime_schedule(locked,paid,new.review_required,null);
 insert into public.smart_acrylic_order_schedules(item_id,order_id,locked_schedule,current_schedule,payment_at,initial_due_date) values(new.id,new.order_id,locked,v_current,paid,(v_current#>>'{selected,productionDueDate}')::date) on conflict(item_id) do nothing;
 return new;
end $$;
revoke all on function public.icetak_smart_schedule_on_item() from public,anon,authenticated;
grant execute on function public.icetak_smart_schedule_on_item() to service_role;
drop trigger if exists zz_smart_acrylic_schedule_on_item on public.order_items;
create trigger zz_smart_acrylic_schedule_on_item after insert on public.order_items for each row execute function public.icetak_smart_schedule_on_item();

create or replace function public.icetak_smart_schedule_on_approval()
returns trigger language plpgsql set search_path=public,pg_temp as $$
declare s public.smart_acrylic_order_schedules%rowtype; c public.production_components%rowtype; v_current jsonb; target bigint; expected bigint; approval timestamptz:=now(); o public.orders%rowtype;
begin
 if new.review_required is not true or lower(coalesce(new.review_status,''))<>'approved' or lower(coalesce(old.review_status,''))='approved' then return new;end if;
 select * into s from public.smart_acrylic_order_schedules where item_id=new.order_item_id for update;
 if not found then return new;end if;
 select * into o from public.orders where id=s.order_id;
 if o.payment_status<>'paid' or coalesce(o.fulfillment_stage,'') in ('shipped','delivered','completed','cancelled','collected') or lower(coalesce(o.status,''))~'cancel|delivered|shipped|completed' then return new;end if;
 if exists(select 1 from public.production_components p where p.order_item_id=s.item_id and p.review_required and lower(coalesce(p.review_status,''))<>'approved') then return new;end if;
 v_current:=public.icetak_smart_retime_schedule(s.locked_schedule,s.payment_at,true,greatest(approval,s.payment_at));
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
end $$;
revoke all on function public.icetak_smart_schedule_on_approval() from public,anon,authenticated;
grant execute on function public.icetak_smart_schedule_on_approval() to service_role;
drop trigger if exists zz_smart_acrylic_schedule_on_approval on public.production_components;
create trigger zz_smart_acrylic_schedule_on_approval after update of review_status on public.production_components for each row execute function public.icetak_smart_schedule_on_approval();

create or replace function public.icetak_smart_claim_due_update()
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare j public.smart_acrylic_due_updates%rowtype;
begin
 update public.smart_acrylic_due_updates q set state='superseded',updated_at=now() where state in ('queued','retry','processing') and not exists(select 1 from public.smart_acrylic_order_schedules s where s.item_id=q.item_id and s.revision=q.revision);
 update public.smart_acrylic_due_updates set state='failed',last_error='attempt_limit',updated_at=now() where state in ('retry','processing') and attempts>=5 and coalesce(lease_until,'-infinity')<=now();
 select q.* into j from public.smart_acrylic_due_updates q where q.attempts<5 and ((q.state in ('queued','retry') and q.next_attempt_at<=now()) or (q.state='processing' and q.lease_until<=now())) order by q.created_at for update skip locked limit 1;
 if not found then return null;end if;
 update public.smart_acrylic_due_updates set state='processing',lease=gen_random_uuid(),lease_until=now()+interval '2 minutes',attempts=attempts+1,updated_at=now() where id=j.id returning * into j;
 return to_jsonb(j);
end $$;
revoke all on function public.icetak_smart_claim_due_update() from public,anon,authenticated;
grant execute on function public.icetak_smart_claim_due_update() to service_role;

create or replace function public.icetak_smart_due_update_valid(p_id uuid,p_lease uuid)
returns boolean language sql stable set search_path=public,pg_temp as $$
select exists(select 1 from public.smart_acrylic_due_updates q join public.smart_acrylic_order_schedules s on s.item_id=q.item_id and s.revision=q.revision join public.production_components c on c.id=q.component_id and c.clickup_task_id=q.task_id join public.orders o on o.id=s.order_id where q.id=p_id and q.lease=p_lease and q.state='processing' and q.lease_until>now() and o.payment_status='paid' and lower(coalesce(o.status,'')) !~ 'cancel|delivered|shipped|completed' and lower(coalesce(c.clickup_status,'')) not in ('complete','completed','closed'));
$$;
revoke all on function public.icetak_smart_due_update_valid(uuid,uuid) from public,anon,authenticated;
grant execute on function public.icetak_smart_due_update_valid(uuid,uuid) to service_role;

create or replace function public.icetak_smart_ack_due_update(p_id uuid,p_lease uuid,p_state text,p_error text default null)
returns boolean language plpgsql set search_path=public,pg_temp as $$
begin
 if p_state not in ('done','conflict','retry','superseded','failed') then raise exception 'invalid_ack';end if;
 update public.smart_acrylic_due_updates set state=p_state,last_error=left(p_error,160),lease=null,lease_until=null,next_attempt_at=now()+interval '5 minutes',updated_at=now() where id=p_id and lease=p_lease and state='processing';
 return found;
end $$;
revoke all on function public.icetak_smart_ack_due_update(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.icetak_smart_ack_due_update(uuid,uuid,text,text) to service_role;

create or replace function public.icetak_smart_dispatch_due_updates()
returns void language plpgsql set search_path=public,pg_temp as $$
declare token text;
begin
 if not exists(select 1 from public.smart_acrylic_due_updates where state in ('queued','retry','processing') and next_attempt_at<=now()) then return;end if;
 select setting_value into token from public.private_runtime_settings where setting_key='order_brief_worker_token';
 if nullif(token,'') is null then return;end if;
 perform net.http_post(url:='https://buivecgahhmrhlmfujgt.supabase.co/functions/v1/smart-acrylic-due-update',headers:=jsonb_build_object('content-type','application/json','x-order-brief-token',token),body:='{"action":"run"}'::jsonb,timeout_milliseconds:=30000);
end $$;
revoke all on function public.icetak_smart_dispatch_due_updates() from public,anon,authenticated;
grant execute on function public.icetak_smart_dispatch_due_updates() to service_role;
-- Job is installed after the worker is deployed and checked.
