-- Ephemeral PostgreSQL only. Never run against Supabase production.
-- Models the existing live roadmap_owner() ACL without actual users or secrets.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema icetak_private;
create table public.admin_users(auth_user_id uuid primary key, role text not null, is_active boolean not null);
insert into public.admin_users values
('11111111-1111-4111-8111-111111111111','owner',true),
('22222222-2222-4222-8222-222222222222','staff',true),
('33333333-3333-4333-8333-333333333333','owner',false);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create function icetak_private.roadmap_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.admin_users a where a.auth_user_id=(select auth.uid()) and a.role='owner' and a.is_active=true)
$$;
-- Simulate legacy Supabase default grants to catch missing revocations.
alter default privileges grant all on tables to anon,authenticated,service_role;
alter default privileges grant execute on functions to anon,authenticated,service_role;
