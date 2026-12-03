begin;
select set_config('request.jwt.claim.sub',(select auth_user_id::text from public.admin_users where role='owner' and is_active limit 1),true);
set local role authenticated;
do $$ declare s jsonb; m jsonb; p jsonb; r jsonb; v int; begin
 s:=public.icetak_openai_admin('snapshot','{}');
 if s->'controls'->>'enabled' is null or jsonb_array_length(s->'modules')<>7 then raise exception 'CONTROL_SNAPSHOT_FAILED';end if;
 select value into m from jsonb_array_elements(s->'modules') where value->>'id'='ai-qc';
 p:=jsonb_build_object('request_id','205b6070-a847-4bcc-a228-a3c6fc667d5c','module_id','ai-qc','enabled',false,'expected_enabled',(m->>'enabled')::boolean,'expected_version',(m->>'control_version')::int);
 perform public.icetak_openai_admin('toggle',p);r:=public.icetak_openai_admin('toggle',p);
 if r->>'duplicate'<>'true' or (select count(*) from openai_control.control_events where id='205b6070-a847-4bcc-a228-a3c6fc667d5c')<>1 then raise exception 'TOGGLE_RETRY_FAILED';end if;
 s:=public.icetak_openai_admin('snapshot','{}');select value into m from jsonb_array_elements(s->'modules') where value->>'id'='ai-qc';
 r:=public.icetak_openai_admin('toggle',jsonb_build_object('request_id',gen_random_uuid(),'module_id','ai-qc','enabled',true,'expected_enabled',false,'expected_version',(m->>'control_version')::int));
 perform public.icetak_openai_admin('toggle',p);
 s:=public.icetak_openai_admin('snapshot','{}');select value into m from jsonb_array_elements(s->'modules') where value->>'id'='ai-qc';
 if m->>'enabled'<>'true' then raise exception 'OLD_RETRY_OVERWROTE_NEW_STATE';end if;
 begin perform public.icetak_openai_admin('toggle',p||jsonb_build_object('request_id',gen_random_uuid()));raise exception 'STALE_CONTROL_ACCEPTED';exception when serialization_failure then null;end;
 perform public.icetak_acrylic_auto_settings(false);
 s:=public.icetak_openai_admin('snapshot','{}');select value into m from jsonb_array_elements(s->'modules') where value->>'id'='acrylic-auto-image';
 if m->>'enabled'<>'false' then raise exception 'LEGACY_ACRYLIC_NOT_SHARED';end if;
 if not exists(select 1 from openai_control.control_events where target='acrylic-auto-image' and enabled=false) then raise exception 'LEGACY_CHANGE_NOT_AUDITED';end if;
 perform public.icetak_openai_admin('toggle',jsonb_build_object('request_id',gen_random_uuid(),'module_id','acrylic-auto-image','enabled',true,'expected_enabled',false,'expected_version',(m->>'control_version')::int));
 if public.icetak_acrylic_auto_settings()->>'enabled'<>'true' then raise exception 'PORTAL_ACRYLIC_NOT_SHARED';end if;
 s:=public.icetak_openai_admin('snapshot','{}');
 perform public.icetak_openai_admin('toggle',jsonb_build_object('request_id',gen_random_uuid(),'module_id','__global__','enabled',false,'expected_enabled',(s->'controls'->>'enabled')::boolean,'expected_version',(s->'controls'->>'version')::int));
 s:=public.icetak_openai_admin('snapshot','{}');
 if exists(select 1 from jsonb_array_elements(s->'modules') x where x->>'effective_enabled'='true') then raise exception 'MASTER_OFF_FAILED';end if;
end $$;
set local role service_role;
do $$ declare m record; begin
 for m in select id from openai_control.modules loop if public.icetak_openai_access(m.id)->>'allowed'<>'false' then raise exception 'SERVICE_MASTER_GATE_FAILED';end if;end loop;
end $$;
set local role authenticated;
do $$ declare s jsonb; m jsonb; begin
 s:=public.icetak_openai_admin('snapshot','{}');
 perform public.icetak_openai_admin('toggle',jsonb_build_object('request_id',gen_random_uuid(),'module_id','__global__','enabled',true,'expected_enabled',false,'expected_version',(s->'controls'->>'version')::int));
 s:=public.icetak_openai_admin('snapshot','{}');select value into m from jsonb_array_elements(s->'modules') where value->>'id'='ai-qc';
 perform public.icetak_openai_admin('toggle',jsonb_build_object('request_id',gen_random_uuid(),'module_id','ai-qc','enabled',false,'expected_enabled',true,'expected_version',(m->>'control_version')::int));
end $$;
set local role service_role;
do $$ begin
 if public.icetak_openai_access('ai-qc')->>'allowed'<>'false' or public.icetak_openai_access('clickup-order-brief')->>'allowed'<>'true' then raise exception 'PER_MODULE_ISOLATION_FAILED';end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
set local role authenticated;
do $$ begin
 begin perform public.icetak_openai_admin('toggle','{}');raise exception 'NONADMIN_ACCEPTED';exception when insufficient_privilege then null;end;
 if has_function_privilege('authenticated','public.icetak_openai_access(text)','execute') then raise exception 'CONTROL_SERVICE_ACL_FAILED';end if;
end $$;
rollback;
select 'Master/module gates, acrylic shared state/audit, retries, stale writes, ACLs passed; all changes rolled back' as verified;
