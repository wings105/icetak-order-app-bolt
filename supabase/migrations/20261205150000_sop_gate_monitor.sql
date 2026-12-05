-- MONITOR only. No trigger or change to the business transaction.
create table public.sop_gate_reviews (
 id uuid primary key default gen_random_uuid(),
 actor text not null, task_id text not null, action text not null,
 order_reference text not null, revision text not null, task_revision text not null,
 acknowledged_at timestamptz not null default clock_timestamp(), expires_at timestamptz not null
);
create table public.sop_gate_audit (
 request_id uuid primary key, actor text not null, task_id text not null,
 action text not null default 'print_alamat', checked_at timestamptz not null default clock_timestamp(),
 sop text not null default '03 • Cetakan, AWB, Packing & Penghantaran',
 version text not null default 'v1.0', rule_id text not null default 'KB-GOV-001',
 reason text not null check(reason in ('compliant','missing','invalid','wrong_scope','expired','stale'))
);
create index sop_gate_audit_time on public.sop_gate_audit(checked_at desc);
alter table public.sop_gate_reviews enable row level security;
alter table public.sop_gate_audit enable row level security;
revoke all on public.sop_gate_reviews, public.sop_gate_audit from public, anon, authenticated, service_role;

create function public.sop_gate_ack(p_task text,p_task_revision text,p_revision text)
returns uuid language plpgsql security definer set search_path='' as $$
declare who text; receipt uuid; expiry timestamptz; order_ref text;
begin
 select a.username into strict who from public.admin_users a left join public.admin_permissions p using(username)
 where a.auth_user_id=auth.uid() and a.is_active and (a.role='owner' or p.permissions && array['manage_admins','edit_order','approve_production']);
 if p_revision is distinct from 'v1.0' or p_task_revision !~ '^[0-9]{1,18}$' then raise exception 'Invalid review'; end if;
 select nullif(order_reference,'') into strict order_ref from public.ai_clickup_work_snapshots where task_id=p_task and list_id='18375902';
 expiry:=to_timestamp((auth.jwt()->>'exp')::double precision);
 if expiry is null or expiry<=now() then raise exception 'Session expired'; end if;
 insert into public.sop_gate_reviews(actor,task_id,action,order_reference,revision,task_revision,expires_at)
 values(who,p_task,'print_alamat',order_ref,p_revision,p_task_revision,expiry) returning id into receipt;
 return receipt;
end $$;
create function public.sop_gate_observe(p_request uuid,p_review text)
returns void language plpgsql security definer set search_path='' as $$
declare a public.task_clickup_actions; r public.sop_gate_reviews; reason text;
begin
 select * into strict a from public.task_clickup_actions where request_id=p_request and state='succeeded'
 and kind='status' and lower(result->>'status')='print alamat';
 if p_review ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
 select * into r from public.sop_gate_reviews where id=p_review::uuid; end if;
 reason:=case when p_review is null then 'missing' when r.id is null or r.actor<>a.actor or r.acknowledged_at>a.created_at then 'invalid'
 when r.task_id<>a.task_id or r.order_reference is distinct from (select order_reference from public.ai_clickup_work_snapshots where task_id=a.task_id) or r.action<>'print_alamat' then 'wrong_scope'
 when r.expires_at<=a.created_at then 'expired'
 when r.revision<>'v1.0' or r.task_revision is distinct from (a.payload->>'expected_updated_at') then 'stale' else 'compliant' end;
 insert into public.sop_gate_audit(request_id,actor,task_id,reason) values(a.request_id,a.actor,a.task_id,reason)
 on conflict(request_id) do nothing;
end $$;
create function public.sop_gate_report(p_days integer,p_reason text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.admin_users a left join public.admin_permissions p using(username)
 where a.auth_user_id=auth.uid() and a.is_active and (a.role='owner' or 'manage_admins'=any(p.permissions))) then raise exception 'Admin access required'; end if;
 if p_days not in (1,7,30) or p_days is null then raise exception 'Invalid range'; end if;
 return (with scoped as (select * from public.sop_gate_audit where checked_at>=now()-make_interval(days=>p_days)),
 counts as (select reason,count(*) n from scoped group by reason),
 recent as (select checked_at,reason,right(task_id,4) task_suffix,version,rule_id from scoped where p_reason is null or reason=p_reason order by checked_at desc limit 100)
 select jsonb_build_object('counts',coalesce((select jsonb_object_agg(reason,n) from counts),'{}'::jsonb),
 'rows',coalesce((select jsonb_agg(recent order by checked_at desc) from recent),'[]'::jsonb)));
end $$;
revoke all on function public.sop_gate_ack(text,text,text),public.sop_gate_report(integer,text),public.sop_gate_observe(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.sop_gate_ack(text,text,text),public.sop_gate_report(integer,text) to authenticated;
grant execute on function public.sop_gate_observe(uuid,text) to service_role;
