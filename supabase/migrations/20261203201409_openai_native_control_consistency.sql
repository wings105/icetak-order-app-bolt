-- Read native acrylic configuration through its existing service-only RPC contract.
create or replace function openai_control.module_state(p_id text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('enabled',v.enabled,'control_version',m.control_version,'ready',v.ready,'effective_enabled',s.enabled and v.enabled and v.ready)
 from openai_control.modules m cross join openai_control.settings s
 cross join lateral(select case when m.id='acrylic-auto-image' then public.icetak_acrylic_auto_worker('config','{}'::jsonb) else null end native)n
 cross join lateral(select case when m.id='acrylic-auto-image' then coalesce((n.native->>'enabled')::boolean,false) else m.enabled end enabled,case when m.id='acrylic-auto-image' then coalesce((n.native->>'ready')::boolean,false) else true end ready)v
 where m.id=p_id and s.singleton;
$$;
-- Keep existing Settings authorization and route its explicit state changes into the same audit.
do $patch$
declare d text;old text:='update acrylic_auto.settings set enabled=p_enabled,updated_at=now(),updated_by=auth.uid() where singleton;';
begin
 d:=pg_get_functiondef('public.icetak_acrylic_auto_settings(boolean)'::regprocedure);
 if position(old in d)=0 then raise exception 'ACRYLIC_SETTINGS_BASELINE_CHANGED';end if;
 d:=replace(d,old,$replace$perform openai_control.toggle((select username from public.admin_users where auth_user_id=auth.uid() and is_active=true),jsonb_build_object('request_id',gen_random_uuid(),'module_id','acrylic-auto-image','enabled',p_enabled,'expected_version',(select control_version from openai_control.modules where id='acrylic-auto-image'),'expected_enabled',(select enabled from acrylic_auto.settings where singleton)));$replace$);
 execute d;
end $patch$;
